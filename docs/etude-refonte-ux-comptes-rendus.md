# Étude : refonte UX/UI du module des comptes rendus

Date : 02/12/2026 · Décision de cadrage : D17 (`docs/DECISIONS.md`) · Branche : `feature/04-5-refonte-ux`

## 1. Besoin

La première version des écrans du module `/cr` a été faite vite, pour être fonctionnelle. On la repense
entièrement pour qu'elle soit **simple, professionnelle et cohérente avec CFAO Academy**, avec une navigation
où **l'on ne se perd jamais** : on sait toujours où l'on est, d'où l'on vient et ce qu'il reste à faire.

Démarche : conception centrée utilisateur (ISO 9241-210) : audit, architecture de l'information,
maquettes basse fidélité, maquettes haute fidélité cliquables, développement par tranches, tests.
Aucun code avant validation des maquettes.

### Critères d'acceptation

1. Depuis n'importe quel écran, on voit en permanence **où l'on est** (titre, fil d'Ariane ; bouton ✕ de retour au portail, décision du 02/12)
   et on revient au niveau supérieur **en un clic, avec le même libellé partout**.
2. La liste des comptes rendus classe chaque élément dans **un seul** statut : À rédiger / En cours / Terminé (règles §4.2).
3. Dans un compte rendu, on voit **l'avancement de chaque étape** et on peut y aller directement (sauf étape non atteinte).
4. Accueil du module : une section vide est masquée et sa tuile est désactivée avec un message
   « Aucun … à afficher » lisible au survol, au toucher, au clavier et par lecteur d'écran.
5. Accessibilité WCAG 2.2 AA (contraste, focus visible, cibles ≥ 24 px, navigation clavier complète).
6. Aucun changement des données ni des droits (Cerbos, API inchangés) : la refonte est purement front.

### Contraintes

- Design system : `DESIGN_SYSTEM.md` (jetons, Space Grotesk / DM Sans / JetBrains Mono, rouge `--red`, marine `--navy`,
  `PvCard`, motif zebra). Le module en garde une copie (`web/src/styles/tokens.css`).
- **Référence visuelle la plus récente** : `origin/release/edge-v0.4.2` (24/11, travail de Jennifer), et non `main`
  (29/10, déjà intégré à notre branche). Elle apporte : navbar en verre (flou 40 px) uniforme, menu du compte,
  « fabrique de portails » (`RolePortal`, sections déclarées en configuration, navbar dérivée des sections),
  titres de carte limités à 3 lignes avec infobulle. Le portail formateur y renvoie vers `/cr` par trois cartes
  (nouveau, brouillons, archives) : nos adresses `/portail/compte-rendu/*` doivent rester valides.
- Le portail de `frontend/` n'est pas modifié (D17).
- Langue française, pas de classement des stagiaires dans les textes.

## 2. Existant : audit

Inventaire des écrans (routes `web/src/App.jsx:44-62`) : Accueil, Nouveau/rédaction (assistant 5 étapes),
En cours, À documenter (même écran que En cours), Terminés, Appel, Administration, Journal des erreurs, Connexion.

Écarts relevés, rapportés aux 10 heuristiques de Nielsen (H1–H10) :

| # | Constat (fichier) | Heuristique | Gravité |
|---|---|---|---|
| E1 | Aucun fil d'Ariane ; retour par boutons locaux aux libellés variables : « ← Accueil formateur », « ← Mes comptes rendus », « ← Accueil », « ← Administration » (`TrainerReportsTermines.jsx:51`, `TrainerReportsEnCours.jsx:101`, `AppelQuotidien.jsx:50`, `JournalErreurs.jsx:93`) | H1 visibilité de l'état, H4 cohérence | Forte |
| E2 | Le menu principal ne contient que des ancres de l'accueil (Priorités, Comptes rendus, Sessions, `Nav.jsx:22-26`) ; Administration et Journal sont cachés dans le menu du compte | H6 reconnaître plutôt que se souvenir | Forte |
| E3 | Trois listes séparées (`/en-cours`, `/a-documenter`, `/mes-rapports`), dont deux partagent le même écran et mélangent brouillons et sessions sans brouillon | H4, H8 minimalisme | Forte |
| E4 | Statut « À rédiger » fondé sur la **date de fin** de session (`utils/planningFormateur.js:13-51`), alors que D17 retient la **date de début** | H2 correspondance avec le réel | Forte |
| E5 | Badges hétérogènes : « En cours · étape i/5 », « Terminé le … », « À rédiger », « Session en cours » (`CarteCompteRendu.jsx:42-59`) | H4 | Moyenne |
| E6 | État vide unique « Aucun élément à traiter ici » pour tous les contextes (`ListeVide.jsx:5-10`) ; cartes d'accueil à 0 non cliquables sans explication | H1, H10 aide | Moyenne |
| E7 | Pas de tri au choix ; filtres sans pays ni marque (alors que `FiltresSessions` les a) | H7 flexibilité | Moyenne |
| E8 | Rédaction : onglets d'étapes corrects mais sans état par étape (seulement « ✓ ») ; le jour N des journées et l'appel ne sont pas visibles depuis la vue d'ensemble | H1 | Moyenne |
| E9 | « Terminer le compte rendu » déclenche en fait un téléchargement (`PhaseVerification.jsx:166`) | H2 | Moyenne |
| E10 | Confirmation de suppression par `window.confirm` (`TrainerReportsEnCours.jsx:86`) | H4, H5 prévention des erreurs | Faible |
| E11 | Jauge de la barre collante figée à 0 % (`PortalStickyBar.jsx:34`) | H1 | Faible |
| E12 | `PhaseVerification.jsx` : ~1 800 lignes mêlant étape 5, sous-ensembles des étapes 2–3 et téléchargements : frein à toute évolution d'écran | maintenabilité | Moyenne |

Points forts à garder : enregistrement automatique (1,5 s, changement d'étape, fermeture) avec « ✓ Enregistré à … » ;
gestion du verrou et des conflits de version ; menu Excel accessible (Échap, clic extérieur) ; filtres texte sans accents.

## 3. Bonnes pratiques retenues (sources)

- **Liste de tâches à statuts** (GOV.UK Design System, « Complete multiple tasks » et composant *task list*) :
  chaque tâche porte un statut libellé, un résumé « n sur N terminées » en tête ; le statut n'est **pas** cliquable
  (des usagers le prennent pour un bouton). https://design-system.service.gov.uk/patterns/complete-multiple-tasks
- **Parcours en étapes** (NN/g « Wizards », W3C WAI « Multi-page forms », Visa Design System) : libellé de chaque
  étape, étape courante visible, nombre d'étapes annoncé, étapes terminées toujours modifiables.
  https://www.nngroup.com/articles/wizards/ · https://w3.org/WAI/tutorials/forms/multi-page/
- **Entrée désactivée expliquée** (MDN `aria-disabled`, CSS-Tricks) : `aria-disabled="true"` plutôt que `disabled`
  pour rester focalisable, raison reliée par `aria-describedby`, style par sélecteur d'attribut.
  https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-disabled
- **États vides** : message propre au contexte + action utile quand il y en a une (« Aucun compte rendu terminé.
  Ceux que vous terminez apparaîtront ici. »).
- WCAG 2.2 AA (2.4.8 « Localisation », 2.4.11 focus non masqué, 2.5.8 taille des cibles).

## 4. Proposition

### 4.1 Architecture de l'information

```
Comptes rendus  (accueil du module, tableau de bord : « à faire maintenant », compteurs, sessions)
├── Tous les comptes rendus  (une seule liste, 3 onglets : À rédiger · En cours · Terminés)
│   └── Compte rendu <CODE>  (page du compte rendu = liste des 5 étapes à statuts)
│       ├── 1 La formation   2 Les objectifs   3 Les journées (jour 1…N, appel du jour)
│       ├── 4 Les évaluations   5 Le rapport (aperçu, téléchargements)
├── Appel  (sessions en cours ; jour par jour)
└── Administration  (selon rôle : Référentiel, Sessions, Comptes, Journal des erreurs)
```

- *Amendé le 02/12 (DECISIONS.md)* : pas de menu propre au module ; un seul niveau de navigation et un bouton ✕ en haut à droite qui ramène au portail. Appel et Administration (selon le rôle) sont des tuiles de l'accueil du module.
- *Précisé le 02/12 (DECISIONS.md)* : la barre du portail ne change jamais ; le ✕ est posé juste dessous, en haut à droite, fixe (modèle `PageHeaderClose` du portail), ≥ 24 px, nom « Fermer les comptes rendus et revenir au portail », premier dans l'ordre de tabulation, sans masquer le focus ; il ramène toujours au portail.
- Fil d'Ariane sur toutes les pages sauf l'accueil du module ; il démarre à la racine du module et ne contient que des niveaux réels : `Comptes rendus › Tous les comptes rendus › FOR-A12 › Jour 2` (pas de niveau « Les journées »).
- Retour : remonter par le fil d'Ariane ; sortir du module par le ✕ ; jamais de lien « ← retour » à côté du fil.
- Les anciennes adresses (`/portail/compte-rendu/en-cours`, `/a-documenter`, `/mes-rapports`, `/nouveau?session=`)
  redirigent vers le bon onglet ou le bon compte rendu (liens du portail de Jennifer).

### 4.2 Statuts (D17)

| Statut | Règle | Badge |
|---|---|---|
| À rédiger | date de début de session ≤ aujourd'hui, aucune étape enregistrée | neutre (marine) |
| En cours | au moins une étape enregistrée, pas toutes | orange, « Étape 3 sur 5 » |
| Terminé | les 5 étapes terminées | vert, « Terminé le JJ/MM/AAAA » |
| (absent) | session pas encore commencée : n'apparaît pas, ne se démarre pas | — |

Une « étape enregistrée » = une étape dont le formateur a validé le passage (Suivant) ou dont le contenu a changé
au-delà de la simple ouverture. Fonction pure unique `statutCompteRendu()`, testée, utilisée partout (liste, accueil).

### 4.3 Liste des comptes rendus : options

| Option | Pour | Contre |
|---|---|---|
| A. Garder 3 pages séparées | aucun travail de route | E1/E3 persistent, on change de page pour changer de statut |
| **B. Une page, 3 onglets à compteur + filtres communs + tri** | un seul endroit, statut lisible, filtres conservés d'un onglet à l'autre (dans l'URL) | refonte des 3 écrans |
| C. Tableau type Kanban (3 colonnes) | vue d'ensemble | illisible sur tablette, le glisser-déposer n'a pas de sens (statut calculé) |

**Recommandé : B.** Ligne de liste plutôt que grande carte image : code, intitulé, dates, lieu, formateur(s),
statut, avancement, action principale (« Rédiger » / « Reprendre » / « Consulter »), menu « … » (supprimer le
brouillon, télécharger). Filtres : recherche, mois, formateur, pays, marque ; tri : date de session, dernière modification.

### 4.4 Rédaction d'un compte rendu : options

| Option | Pour | Contre |
|---|---|---|
| A. Onglets actuels + Précédent/Suivant | connu des formateurs | pas de vue d'ensemble, journées et appel invisibles |
| **B. Vue d'ensemble « liste de tâches » + étapes en pages, avec indicateur d'étapes collant** | on voit tout ce qui reste, accès direct, conforme GOV.UK/NN/g | une page de plus (vue d'ensemble) |
| C. Une seule longue page à sections | pas de navigation | 5 étapes lourdes (photos, notes) : page interminable, enregistrement et verrou plus délicats |

**Recommandé : B.** En-tête collant du compte rendu : code + intitulé, statut, « ✓ Enregistré à … », indicateur
1–5 cliquable (étapes atteintes). *Amendé le 02/12 (v4, voir DECISIONS)* : une seule ligne collante (code, intitulé, « Enregistré à »), plus d'indicateur d'étapes ; repère non cliquable « Étape 3 sur 5 · Les journées » sur les pages d'étape ; plus de titre « Vue d'ensemble », colonne de 760 px ; fil « Comptes rendus › Tous les comptes rendus › <CODE> ». *Précisé le 02/12* : la page du compte rendu est une page de tâches (motif GOV.UK « task list ») sans bouton « Continuer » ; une étape à sous-groupes (journées ; vérification des évaluations) se déplie **au clic** (`aria-expanded`, jamais au survol, WCAG 1.4.13), l'étape en cours dépliée par défaut, chaque jour est un lien direct avec son statut. Page d'un jour : bouton principal « Enregistrer et revenir à <CODE> » (la carte de la formation confirme « Jour 2 enregistré »), « Jour suivant › » en secondaire. Pas de flèches ‹ › ni de pastilles de jours : le titre « Jour 2 sur 5 · date » indique seulement le jour en cours ; on change de jour depuis la page du compte rendu. Étape 3 : journée en une colonne, blocs repliables (appel résumé en une ligne, thématiques, points forts, points d'amélioration, photos) — amendé le 02/12. *Amendé de nouveau le 02/12 (v5, voir DECISIONS, décision « page du compte rendu en deux conteneurs »)* : colonne de 1040 px, carte collante de la formation à gauche (confirmation « ✓ Jour N enregistré » en `role="status"`, focus sur son titre au retour) et carte des étapes à droite ; plus de bandeau ni de ligne collante sur cette page ; sous 900 px de large, la carte passe au-dessus ; chaque jour est une carte (date, ce qui reste à faire, pastille de statut).
Étape 5 : « Télécharger le PowerPoint » et « Marquer comme terminé » deviennent deux actions distinctes (E9).

### 4.5 Accueil : sections vides (D17)

Chaque section (Priorités, Comptes rendus, Sessions, Appel…) déclare une fonction « vide ? » et un libellé
d'absence. Vide → section non rendue ; tuile `aria-disabled="true"` (amendé le 02/12 : plus de menu), focalisable, non activable, infobulle
au survol et au focus, et au toucher (premier appui) ; texte relié par `aria-describedby` :
« Aucun compte rendu à rédiger », « Aucune session à venir », etc. Pendant le chargement, l'entrée n'est pas
désactivée (squelette), pour ne pas annoncer « aucun » à tort ; en cas d'erreur, message d'erreur, pas « aucun ».

### 4.6 Visuel

Raffinement, pas nouvelle identité : jetons et composants du design system, navbar alignée sur edge-v0.4.2 (verre),
mode **Operate** (densité d'outil de travail : plus de lignes utiles à l'écran, moins de grandes images),
composants communs : `FilAriane`, `EnTetePage`, `BadgeStatut`, `EtatVide`, `Onglets`, `ListeEtapes` (liste de tâches à statuts), `Dialogue`
(remplace `window.confirm`).

## 5. Impacts

- **Données / API / Cerbos** : aucun (calcul de statut côté front sur les champs existants ; à vérifier qu'un
  indicateur « étape enregistrée » existe dans le brouillon, sinon dérivé de `etape`/`modifieLe`).
- **Sécurité** : inchangée ; les tuiles selon rôle restent une commodité, le serveur reste l'autorité.
- **Performance** : liste en lignes plus légère que les cartes à image.
- **Déploiement** : front seul (`dist` vers la passerelle) ; anciennes URL redirigées.
- **Formation des utilisateurs** : changement visible ; annonce courte au déploiement.
- **Tests** : vitest existants (385) à adapter ; nouveaux tests sur `statutCompteRendu`, tuile désactivée, redirections ;
  Playwright sur l'essai (données fictives seulement).

## 6. Risques

- Refonte large d'un outil en production : livrer **par tranches** (navigation → liste → rédaction → accueil),
  chacune déployable seule.
- `PhaseVerification.jsx` (E12) : découpage nécessaire avant de toucher l'étape 5 ; risque de régression sur les
  téléchargements → tests avant découpage.
- Divergence avec le portail de Jennifer : on s'aligne sur edge-v0.4.2 et on signale tout écart de jeton.

## 7. Plan

1. [x] Cadrage, D17, étude (ce document)
2. [ ] Maquettes basse fidélité (structure, sans style) : accueil, liste, page du compte rendu, page d'un jour → **validation**
3. [ ] Maquettes haute fidélité cliquables aux couleurs CFAO Academy → **validation**
4. [ ] Tranche 1 : navigation (✕, fil d'Ariane, en-tête de page, redirections)
5. [ ] Tranche 2 : liste unique à onglets + `statutCompteRendu`
6. [ ] Tranche 3 : page du compte rendu (liste de tâches), journées/appel, étape 5 (avec découpage de `PhaseVerification`)
7. [ ] Tranche 4 : accueil (sections vides, tuile désactivée)
8. [ ] Audit accessibilité + auditeur + convergence, recette sur l'essai, test utilisateur final

## 8. À trancher par l'utilisateur

Rien de bloquant à ce stade : les options recommandées (4.3 B, 4.4 B) seront montrées dans les maquettes,
qui servent de validation.
