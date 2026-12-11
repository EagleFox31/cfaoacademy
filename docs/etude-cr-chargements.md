# Étude : chargements du module /cr

Demande du 10/12/2026 : les pages du module se chargent lentement. Objectif : affichage perçu
instantané (< 100 ms ressenti) dès qu'une donnée a déjà été vue, et pas d'attente inutile ailleurs.

Déjà corrigé (`16811fb`) : l'API appelait Cerbos par `localhost` (résolu en `::1`, +2 s par appel).

## Mesures (11/12, build de production servi par `vite preview`, API de recette, 23 sessions, 2 comptes rendus)

En développement chaque appel part deux fois (`StrictMode`, `web/src/main.jsx:17`) : les chiffres
ci-dessous sont ceux du build. « Contenu » = plus aucun indicateur de chargement à l'écran.

| Parcours | Contenu | Réseau calme | Appels API (ms) |
|---|---|---|---|
| Connexion, à froid | — | 1,6 s | 12 requêtes ; JS 663 Ko (202 Ko gzip), CSS 587 Ko (97 Ko gzip) |
| Accueil, rechargement | 0,26 s | 1,1 s | session 12, état 54, brouillons 83, sessions 144 |
| Liste, rechargement | **0,90 s** | 0,94 s | session 14, brouillons 69, état 53, sessions 170 |
| Liste, en revenant de l'accueil | **0,54 s** | 1,0 s | état ×2, session, brouillons 112, sessions 213 |
| Page du compte rendu, rechargement | 0,58 s | 0,89 s | brouillon **×2**, session 103, appels 152 |
| Page d'étape, rechargement | 0,2–0,3 s | 0,8–1,0 s | brouillon, verrou (GET + POST), session, appels |
| Étape → étape (navigation interne) | 0,15–0,28 s | idem | 4 à 8 appels, brouillon et session **en double** |

API seule (profil de `GET /cr-donnees/sessions`, 150 ms) : 3 appels Cerbos = 80 ms (`_exiger` + deux
`_permis_lot`, « read » puis « rediger »), assiduité 24 ms, base 7 ms, mise en forme 6 ms.
Un appel Cerbos coûte 15 ms avec `requests.post` (nouvelle connexion à chaque fois), 7,7 ms avec une
connexion gardée (`requests.Session`).

## Causes
1. **La liste attend toujours la synchronisation des brouillons** (`ListeComptesRendus.jsx:114,137` :
   `synchro` part à « chargement », `enAttente` vrai) alors que les brouillons de ce navigateur et la
   dernière liste de sessions (`useSessionsFormateur`, `memoire`) sont déjà là. C'est la seule attente
   visible de 0,5 à 0,9 s.
2. **Appels en série** : `chargerSessions` attend `referentiel/etat` (50 ms) avant de demander la liste,
   à chaque fois ; l'état ne change pas pendant une visite.
3. **Aucun cache entre les pages d'un compte rendu** : chaque étape relit brouillon, session, appels et
   verrou ; plusieurs sont lus deux fois dans la même page (`App.jsx:85` et `useJoursAppel`,
   `useCompteRendu.js:65` et `:225/240`, `chargerSession` sans mémoire).
4. **Rien ne survit à un rechargement** : la liste des sessions repart de zéro (roue) après F5.
5. **API** : une connexion Cerbos par appel, et deux demandes au PDP là où une suffit (« read » et
   « rediger » peuvent partir ensemble, `actions: [...]`).
6. **Un seul paquet JS** pour toutes les pages (663 Ko) : la première visite charge aussi les étapes,
   l'administration et le journal.

## Options
| Option | Pour | Contre |
|---|---|---|
| **A. Corrections ciblées dans le code existant** (mémoire par donnée, affichage immédiat puis mise à jour discrète, appels en parallèle, Cerbos gardé ouvert, routes chargées à la demande) | Aucune dépendance ; suit les modules existants (`unSeulAppel`, `memoire`) ; lots courts et testables | Petit cache maison à tenir |
| B. Bibliothèque de cache (TanStack Query) | Cache, doublons, préchargement tout faits | Nouvelle dépendance ; tous les hooks à réécrire ; gros diff pendant la tranche 5 |
| C. Service worker (cache HTTP hors ligne) | Rechargement instantané | Complexe, risques de données périmées et de vie privée sur postes partagés ; disproportionné |

**Choix : A.** Les causes sont localisées ; un cache « afficher le connu, revalider derrière » de
quelques dizaines de lignes, sur le modèle de `memoire` et `unSeulAppel`, suffit.

## Lots
- **C1. Liste et accueil instantanés.** La liste n'attend plus la synchronisation quand elle a déjà
  quelque chose à montrer (brouillons de ce navigateur ou sessions en mémoire) : elle affiche, puis
  met à jour les seules lignes changées. La roue ne reste que pour un tout premier affichage sans
  rien de connu. `referentiel/etat` retenu 5 minutes (une erreur n'est jamais retenue) ; il n'est
  pas demandé en parallèle de la liste, qui ne doit pas partir quand le référentiel est vide ou refusé
  (règle couverte par `sessionsReferentiel.test.js`). Dernière liste de sessions copiée en `sessionStorage` par compte (même
  niveau de confiance que les brouillons déjà en `localStorage` ; effacée à la déconnexion et à la
  fermeture de l'onglet) pour l'afficher dès le rechargement.
- **C2. Compte rendu : une lecture par donnée.** Mémoire courte (session, appels d'une session,
  brouillon serveur) partagée par les pages d'étape, appels identiques regroupés (`unSeulAppel`),
  revalidation en arrière-plan ; une écriture locale met à jour la mémoire. Le verrou n'est pas mis
  en cache (il doit refléter le serveur).
- **C3. API.** `core/authz/cerbos.py` : connexion gardée (`requests.Session`, même délai, même
  refus par défaut) ; `SessionsListe` demande « read » et « rediger » en une fois. Revue auditeur
  (autorisation).
- **C4. Pages à la demande.** `React.lazy` pour les étapes, l'administration et le journal ;
  préchargement au survol / au focus des liens et dès l'accueil affiché, pour que le clic ne voie
  jamais le chargement.

Chaque lot : tests (vitest, pytest pour C3), build, mesure avant/après avec le même script.

## Impacts
- Données : aucune migration ; rien de nouveau n'est envoyé au serveur.
- Sécurité : le cache est en mémoire ou en `sessionStorage`, par compte, vidé à la déconnexion ;
  le serveur reste juge (Cerbos inchangé, refus par défaut conservé).
- Fraîcheur : une donnée affichée depuis le cache est toujours revalidée ; un autre poste qui modifie
  un compte rendu est vu à la revalidation suivante, comme aujourd'hui.
- Déploiement : aucun changement de configuration. À vérifier sur le serveur de production : compression
  gzip des fichiers statiques (le CSS passe de 587 à 97 Ko).

## Risques
- Afficher une liste périmée une fraction de seconde : accepté, c'est le principe ; les compteurs se
  corrigent à la revalidation sans saut de mise en page.
- Mémoire non vidée au changement de compte : `oublierSessions` existe déjà ; la déconnexion vide tout.
- Tests qui supposent un état « chargement » initial : à adapter, pas à contourner.

## Résultats
| Lot | Avant | Après |
|---|---|---|
| C1 | Liste, rechargement : contenu 0,90 s ; en revenant de l'accueil 0,54 s | 0,21 s ; 0,14 s (lignes visibles dès le titre, sans roue) |
| C2 | Pages d'un compte rendu : session et journées relues à chaque étape | contenu 0,15–0,21 s d'une étape à l'autre, rechargement 0,12–0,15 s |
| C3 | Contrôles Cerbos de la liste : 35 ms (une demande par action, connexion refaite à chaque appel) | 18 ms (une demande, connexion gardée) |
| C4 | JS principal 665 Ko (toutes les pages) | 552 Ko (175 Ko compressé) ; étapes, administration et journal en fichiers séparés (4 à 36 Ko), préchargés : navigation entre étapes toujours 0,2 s |

## Points à trancher
Aucun point produit : tout ce qui précède est technique et décidé ici. Seul effet visible : la roue
disparaît quand des données sont déjà connues.
