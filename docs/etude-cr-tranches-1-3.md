# Étude : implémentation du module /cr — tranches 1 à 3

Suite de [etude-refonte-ux-comptes-rendus.md](./etude-refonte-ux-comptes-rendus.md) (§ 7, étapes 4 à 6).
Référence de rendu : maquette haute fidélité **v115**, validée définitivement le 04/12/2026 (DECISIONS).
Basse fidélité v6 : décisions D1–D18 et points ouverts.

## 1. Besoin et contraintes

Passer des maquettes validées au module réel, sans casser l'outil en production
(serveur interne, formateurs qui rédigent en ce moment).

- Livrer **par tranches verticales**, chacune déployable seule et testable.
- La maquette v115 fait foi : jetons, gabarit 1200 px, barre fil d'Ariane + ✕ collante, cibles 44 px
  (sauf sommaire du rapport 38 px), « En cours » orange partout.
- Les écarts d'audit restants (survols E13, en-têtes de tableau E16, rayons/marges/avatars E35–E38, E18–E46)
  sont corrigés **pendant** l'implémentation, sur les pages touchées.
- Tests jamais sur la vraie base ni sur le compte u10 : instance d'essai, données fictives.
- Aucune donnée personnelle réelle dans le dépôt ; pas de classement des stagiaires dans les textes.

## 2. Existant (branche `feature/04-5-refonte-ux`, dossier `cfao-comptes-rendus/`)

| Élément | État | Réutilisable |
|---|---|---|
| `web/src/App.jsx` | routes `/portail/compte-rendu/{nouveau,en-cours,a-documenter,mes-rapports}`, `/portail/appel/:session[/:jour]`, accueil `/` | à remplacer par les nouvelles routes (+ redirections) |
| `pages/TrainerReportNew.jsx` (764 l.) | assistant 5 étapes (`utils/etapesCompteRendu.js`, `parcours: 5`), onglets + Précédent/Suivant | sert de **pont** tant qu'une étape n'est pas refaite |
| `pages/TrainerReportsEnCours.jsx`, `TrainerReportsTermines.jsx`, `Accueil.jsx` | 3 pages + accueil | logique de tri/filtres (`planningFormateur.aDocumenter`) réutilisée ; pages remplacées |
| `components/compte-rendu/PhaseSession.jsx` (659 l.) | étape 1 | logique de choix de session et participants |
| `EditeurObjectifs.jsx` (394 l.) | étape 2 | réutilisé dans la nouvelle page |
| `EditeurJournee.jsx` (396 l.), `AppelDuJour.jsx` (432 l.) | étape 3, appel (API `appels`) | réutilisés dans la page Jour |
| `PhaseResultats.jsx` (842 l.), `PhaseVerification.jsx` (1884 l.) | étapes 4 et 5 | hors tranches 1–3 (découpage de `PhaseVerification` en tranche 5) |
| `utils/brouillonsCompteRendu.js` | brouillon local + serveur, verrou, historique, `estTermine` | inchangé |
| API Django `api/comptes_rendus` | brouillons, sessions, appels, photos, rapports | **aucune route nouvelle** prévue pour les tranches 1–3 |

## 3. Options d'intégration

| Option | Pour | Contre |
|---|---|---|
| A. Retoucher l'assistant actuel en place | peu de nouvelles routes | l'assistant à onglets ne correspond pas à la maquette (page de tâches, pages d'étape, page Jour) ; gros fichiers encore plus gros |
| **B. Nouvelles pages par étape, l'assistant sert de pont jusqu'à ce que chaque étape soit refaite** | chaque tranche est déployable ; les éditeurs et utilitaires existants sont réutilisés ; le retour arrière reste possible | deux chemins coexistent pendant 2–3 tranches |
| C. Tout réécrire puis basculer d'un coup | pas de coexistence | big bang sur un outil en production, longue période sans livraison |

**Choix : B.** L'assistant reçoit un paramètre `?etape=N` pour ouvrir directement l'étape non encore refaite,
puis disparaît quand les 5 étapes ont leur page (fin de la tranche 5).

## 4. Choix techniques (décidés, sauf § 8)

- **Adresses** (sous le préfixe `/cr/` de la passerelle) :
  `/` liste ; `/compte-rendu/:id` page du compte rendu ; `/compte-rendu/:id/formation`, `/objectifs`,
  `/jour/:n`, plus tard `/evaluations/notes`, `/evaluations/avis`, `/rapport`.
  `:id` = identifiant du brouillon. « Commencer » sur une session « À rédiger » crée le brouillon puis y mène.
- **Redirections** : `/portail/compte-rendu/en-cours` → `/?onglet=en-cours` ; `/a-documenter` → `/?onglet=a-rediger` ;
  `/mes-rapports` → `/?onglet=termines` ; `/nouveau?session=X` → compte rendu de la session X ;
  `/portail/appel/:session[/:jour]` → page du jour correspondant (D16 : l'appel n'a plus d'entrée séparée).
- **Statuts** : fonctions pures, testées, seule source pour la liste, la page du compte rendu et la page Jour :
  `statutCompteRendu(session, brouillon, jour)` (À rédiger / En cours / Terminé), `statutEtapes(brouillon)` (5 étapes),
  `statutJour(brouillon, appel, n)` (À faire / En cours / Terminé ; textes « À rédiger » / « Rédigé »).
- **Composants communs** (nouveaux, dans `components/cr/`) : `CadreModule` (1200 px, barre collante),
  `FilAriane` (capsule 40 px), `BoutonFermer`, `BadgeStatut`, `CarteContexte` (collante 360 px, h1 en premier dans l'ordre de lecture),
  `Onglets`, `EtatVide`, `EtatErreur`, `Dialogue` (remplace `window.confirm`). CSS repris du générateur des maquettes (`build.py`), sur les jetons du design system.
- **Responsive** : chaque page livrée à 1200, 900 et 390 px (Mobile.dc.html = page du compte rendu à 390 px).

## 5. Les tranches

### Tranche 1 — Cadre commun et liste « Tous les comptes rendus »

Maquettes : **Liste**, **Etats** (partie « La liste »).

- Cadre : barre fil d'Ariane + ✕ collante sous la barre du portail, colonne 1200 px.
- Liste : 3 onglets repères à compteur (À rédiger · En cours · Terminés) collés au défilement ;
  recherche + filtres Mois, Formateur, Pays, Marque (172 px, « … » + `title`), « Annuler filtres et tri » ;
  colonne « Modifié le » triée par défaut ▼ ; tri « Avancement » ; pied « Afficher plus » ;
  actions selon l'onglet (Commencer / Continuer / Consulter + Télécharger le PowerPoint), ligne entière cliquable.
- États : chargement (squelette), erreur + « Réessayer », vide, aucun résultat après filtre.
- Accueil du module supprimé (`/` = la liste) ; redirections des anciennes adresses.
- Ouvrir un compte rendu mène, pour l'instant, à l'assistant actuel (pont).

Critères d'acceptation :
1. Les 3 onglets comptent exactement ce que `statutCompteRendu` renvoie (tests unitaires sur les 3 statuts et la session non commencée, absente).
2. Filtres et tri conservés dans l'URL et d'un onglet à l'autre ; « Annuler filtres et tri » remet l'état par défaut.
3. Les anciennes adresses redirigent au bon endroit (tests de routes) : 4 en tranche 1 (voir « Choix faits »), les autres avec leurs pages.
4. Téléchargement du PowerPoint depuis la liste identique à l'actuel (même nom de fichier).
5. Rendu conforme à Liste v115 à 1200 / 900 / 390 px (captures Playwright comparées), cibles ≥ 44 px, clavier complet.

### Tranche 2 — Page du compte rendu, étapes 1 et 2

Maquettes : **CompteRendu**, **Formation**, **Objectifs**, **Mobile**.

- Page du compte rendu : carte de contexte collante (repère, h1 code + intitulé, statut, « N étapes terminées sur 5 »,
  dates, lieu, formateurs, stagiaires, « Enregistré automatiquement par vous, le … à … » en `role="status"`,
  « Supprimer le brouillon » réservé à l'auteur avec `Dialogue` qui nomme le compte rendu) ;
  les 5 étapes à statuts, journées en sous-groupe de l'étape 3, un seul bouton « Continuer ».
- Étape 1 · La formation : type (Formation / Certification), session, stagiaires **repliés d'office**
  (Afficher / Replier), photo de groupe sur le modèle des photos de la journée (« Facultatif · 1 au plus », sans légende).
- Étape 2 · Les objectifs : liste éditable, marquage Tirets / Numéros / Les deux, niveaux, « Rétablir », photos.
- Étapes 3 à 5 : la page du compte rendu y mène par l'assistant (`?etape=N`).

Critères d'acceptation :
1. `statutEtapes` testé : chaque étape vide / partielle / complète, brouillons anciens (`parcours` 4) compris.
2. Une saisie aux étapes 1–2 est enregistrée comme aujourd'hui (même brouillon, relu par l'assistant et inversement).
3. Suppression : seul l'auteur voit le bouton ; le serveur refuse (403) pour un autre compte (test existant à garder vert).
4. Ordre de lecture : la carte et son h1 d'abord ; sous 900 px la carte passe au-dessus des étapes.
5. Rendu conforme à CompteRendu, Formation, Objectifs, Mobile v115.

### Tranche 3 — Les journées (page Jour et appel)

Maquettes : **Jour**, **Etats** (partie « Un compte rendu »).

- Page Jour : en-tête collé « Jour N sur M · date », statut du jour, « Enregistré à » ;
  carte de contexte avec « Étape 3 sur 5 · Les journées » et sommaire « Les journées » (gabarit du sommaire du rapport).
- Appel repliable, résumé toujours visible (« N présents · N retard · N absent · N à renseigner »),
  replié d'office quand il est complet ; s'ouvre vide avec « Tous présents » ; choix segmentés Présent / Retard / Absent.
- Thématiques (compteur orange hors 4–5, D6, rien n'est bloqué), points forts, points à améliorer, photos ; « Jour suivant › ».
- États : enregistrement échoué + « Réessayer l'enregistrement », version plus récente + « Actualiser », compte rendu non accessible.
- L'appel n'a plus d'entrée séparée : `/portail/appel/...` redirige ici.

Critères d'acceptation :
1. `statutJour` testé (appel vide / partiel / complet ; textes vides / rédigés).
2. Appel enregistré par l'API `appels` existante ; validation et correction inchangées (tests API verts).
3. Les jours affichés suivent les dates de la session ; le N-ième jour d'appel correspond à `jour-N` (D16).
4. Les 3 états d'erreur s'affichent et se rétablissent (tests de composant).
5. Rendu conforme à Jour v115 (page 1311 px de haut avec appel complet replié).

### Après les tranches 1–3 (pour mémoire)

Tranche 4 : Les évaluations (Notes, Avis, formulaires des participants e5). Tranche 5 : Le rapport (Rapport, RapportEdition,
découpage de `PhaseVerification`, débordement à 620 px), retrait de l'assistant. Puis audit a11y, auditeur, recette.

## 6. Impacts

- **Données / migrations** : aucune ; le brouillon garde son format (`parcours: 5`).
- **API / Cerbos** : aucune route ni règle nouvelle ; le serveur reste l'autorité (suppression, lecture seule `lecteur_cr`).
- **Sécurité** : inchangée ; les boutons masqués selon le rôle restent une commodité.
- **Performance** : liste en lignes, plus légère que les cartes à image.
- **i18n** : textes en français dans les composants, comme l'existant (écart connu, story 04-5.3).
- **Déploiement** : front seul par tranche (`dist` vers la passerelle) ; annonce courte aux formateurs à la tranche 1.
- **Tests** : vitest existants à garder verts ; nouveaux tests unitaires (statuts, redirections) ; Playwright sur l'instance d'essai.

## 7. Risques

| Risque | Parade |
|---|---|
| Deux chemins (nouvelles pages + assistant) écrivent le même brouillon | même module `brouillonsCompteRendu`, test aller-retour (critère 2 de la tranche 2) |
| Liens du portail vers les anciennes adresses | redirections testées (tranche 1) |
| Écart visuel avec la maquette | CSS repris du générateur, captures comparées à chaque tranche |
| Brouillons anciens (`parcours` 4) | `normaliser()` existant, couvert par les tests de `statutEtapes` |

## 8. Décisions

04/12/2026 : découpage T1 / T2 / T3 et pont par l'assistant (option B) **validés** ; chaque tranche est déployée.

À reprendre de la basse fidélité v6 au début de la tranche concernée (serveur d'artefacts indisponible le 04/12) :
points ouverts 28, 30, 31, 35 (22 optionnel), E29 et E30.

### Choix faits pendant la tranche 1 (04/12/2026)

- **Statut** : `utils/listeComptesRendus.js` (`statutCompteRendu`, D17) : « À rédiger » dès la date de début
  (l'ancienne règle partait de la date de fin, écart E4), côté écran comme côté serveur (`referentiel.statut`).
  Sans brouillon ici, le statut du serveur fait foi pour le compte rendu d'un co-formateur (« en cours » ou
  « terminé », lecteur compris) ; une session pas encore commencée n'apparaît pas.
- **Hors connexion** : les comptes rendus de ce navigateur restent affichés sous un bandeau d'erreur avec « Réessayer » ;
  l'erreur pleine page ne sert que s'il n'y a rien à montrer.
- **Lecteur** : pas d'onglet « À rédiger » (il ne commence pas de compte rendu) ; « Consulter » partout.
- **Téléchargement depuis la liste** : pont `/compte-rendu/:id?etape=5&telecharger=1` → l'assistant ouvre l'étape 5
  et lance le PowerPoint une seule fois, quand la version du serveur, la session et toutes les photos sont prêtes
  (même production, même nom de fichier). La demande quitte aussitôt l'adresse, et ce téléchargement ne modifie pas
  le compte rendu (sa date de fin reste celle d'origine).
  Le téléchargement direct, sans quitter la liste, viendra avec le découpage de `PhaseVerification` (tranche 5).
- **Redirections** : en-cours, a-documenter, mes-rapports et `/portail/compte-rendu` en tranche 1 ;
  `/nouveau?session=X` et `/portail/appel/...` restent tant que leurs pages n'existent pas (tranches 2 et 3).
- **Barre du portail** : les pastilles vers les sections de l'ancien accueil sont retirées (liens morts sinon) ;
  Administration et Journal restent dans le menu du compte.
- **Filtres** : un filtre sans aucun choix n'est pas affiché ; « Formateur » suit la règle existante
  (`filtreFormateurVisible`). Les compteurs des onglets ignorent les filtres.
- Vérification : vitest, build, Playwright 1200/900/390 sur une API simulée (données fictives). Audit et corrections :
  `docs/revues/t1-liste.md`.

### Choix pour la tranche 2 (04/12/2026, avant le code)

- **Référence** : maquettes v115 régénérées en local (`build.py`) ; la basse fidélité v6 n'est pas lisible depuis ce
  poste : les points ouverts 22, 28, 30, 31, 35, E29 et E30 restent **à confirmer** et ne bloquent pas la tranche.
- **Une seule logique de brouillon** : la gestion du brouillon de l'assistant (lecture serveur puis locale,
  enregistrement différé, conflit, verrou, adoption, refus, connexion, session, synthèse) sort de
  `TrainerReportNew.jsx` dans un crochet `hooks/useCompteRendu.js`, et ses bandeaux dans
  `components/cr/AlertesCompteRendu.jsx`. L'assistant et les nouvelles pages les partagent : une saisie faite d'un
  côté se relit de l'autre (critère 2) sans code recopié.
- **Statut des étapes** : `utils/statutEtapes.js`, fonction pure à partir de `etapeRemplie` (déjà utilisée par
  l'assistant) et de l'étape atteinte : Terminé / En cours / Pas commencé / Pas encore disponible.
- **Saisie manuelle** (brouillon sans session du référentiel) : l'étape 1 reste dans l'assistant (pont `?etape=1`) ;
  la page du compte rendu et l'étape 2 sont communes.
- **Objectifs** : un éditeur en lignes (survol/focus : décaler, monter, descendre, retirer). Le format du brouillon ne
  change pas : un objectif ouvre un groupe, ses sous-points le suivent (groupes séparés par une ligne vide, règle
  actuelle du rendu « Les deux »). Le décalage en sous-point n'est proposé qu'en « Les deux », seul marquage où le
  PowerPoint distingue les sous-points : l'éditeur montre exactement ce qui sortira.
- **« Repris de la fiche catalogue » / « Rétablir »** : aucune source d'objectifs catalogue dans l'API aujourd'hui ;
  la mention et le bouton ne s'affichent que si le brouillon porte des objectifs d'origine (`objectifsOrigine`),
  sinon rien (pas de faux texte). L'alimentation viendra avec le catalogue (hors tranche).
- **Journées sur la page du compte rendu** : listées d'après les dates de la session ; elles mènent à l'assistant
  (`?etape=3`) jusqu'à la tranche 3, qui apporte `statutJour`.

### Choix pour la tranche 3 (07/12/2026, avant le code)

**Existant relevé.** Appel : `AppelDuJour.jsx` (432 l., logique dans le composant : lecture, saisie gardée sur l'appareil,
`revision` et conflit 409, validation, correction avec motif, justificatifs, historique) sur `utils/appelQuotidien.js`
(API `/cr-donnees/sessions/:id/appels`, `lireJours` → `[{ jour, etat, aVenir, inscrits, renseignes }]`, `jourDAppel(jours, n)`).
Journée : `EditeurJournee.jsx` (textes en lignes `b.jours[n].{thematiques,forts,ameliorations}`, compteur D6
`horsAttendu`, « Reprendre le jour N-1 », photos `b.photos['jour-N']`, `MAX_PHOTOS_JOUR` = 4), monté par `PhaseVerification`
(`appelJours`, `onAppel` → `apresAppel` du crochet). Statut : `journeesDe` (page du compte rendu) compte 4 blocs dont les photos
(`blocsDuJour`, aussi exigé par la vérification du rapport). Page `AppelQuotidien` (`/portail/appel/:session[/:jour]`, jour ISO).

**Décisions de l'utilisateur (07/12, DECISIONS.md)** : page du jour ouverte dès que le jour a commencé (session du référentiel),
sans changer l'étape atteinte ; 3 choix d'appel (« Absent excusé » ancien : affiché, non saisi) ; appel enregistré automatiquement,
« Valider l'appel » volontaire ; jour « Terminé » = appel complet (chaque stagiaire a un statut enregistré) + 3 textes, photos non bloquantes
pour le jour mais exigées par la vérification du rapport.

**Choix techniques (décidés ici).**
- `statutJour(b, appel, n)` pur (`utils/journees.js`) : `appel` = entrée de `lireJours` ou `null` (saisie manuelle : pas d'appel exigé) ;
  appel `Pas commencé` / `n sur N` / `Terminé` ; textes `À rédiger` / `Rédigé` ; jour `Terminé` / `En cours` / `Pas commencé`.
  `journeesDe(b, session, joursAppel)` s'appuie dessus ; `blocsDuJour` reste la règle du rapport (photos comprises).
- La page du compte rendu lit aussi `lireJours` (un GET) pour ses journées ; échec ou attente : statut calculé sans l'appel.
- Logique de l'appel extraite dans `hooks/useAppelDuJour.js` (comme `useCompteRendu` en T2), partagée par `AppelDuJour` (assistant)
  et le bloc `components/cr/BlocAppel.jsx` (maquette : repliable, résumé `aria-live`, « Tous présents », segments 44 px).
  Envoi automatique : choix gardés sur l'appareil puis envoyés après ~1 s sans nouveau choix (même `enregistrerAppel`, même `revision`).
- Page `pages/EtapeJour.jsx`, route `/compte-rendu/:id/jour/:n` (modèle `EtapeObjectifs`) ; `PAGES_ETAPE[3]` → jour courant
  (`journeesDe`, premier non terminé) ; carte de contexte avec le sommaire « Les journées » ; « Jour suivant › », le dernier jour mène à l'étape 4.
  Textes en zones libres (une ligne par puce, format inchangé), compteur D6 en orange ; « Reprendre le jour N-1 » gardé ; photos : 4 au plus
  (cadre de la diapositive, `MAX_PHOTOS_JOUR`), la maquette dit 5.
- `/portail/appel/:session[/:jour]` → `RedirectionAppel` : lit les jours d'appel, `jour` ISO → rang N, sans jour → `jourParDefaut` ;
  échec → page du compte rendu. `AppelQuotidien` retiré.
- Consultation : l'appel s'affiche en lecture (le serveur dit `peutFaire`) ; textes en lecture seule.

**Risques.** Envoi automatique et conflit 409 avec un co-formateur : message existant (« enregistré par quelqu'un d'autre »), choix reportés.
Page du jour hors étape atteinte : `Navigate` de T2 à assouplir pour l'étape 3 seulement (jour commencé, session du référentiel).
