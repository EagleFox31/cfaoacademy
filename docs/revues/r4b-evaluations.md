# Revue R4b — étape 4 · Évaluations (pages Notes et Avis)

Passe 1 (2026-12-10) : aucun bloquant. Chemins relatifs à `cfao-comptes-rendus/web/src/`.
Statuts : `à faire`, `corrigé`, `différé (raison)`, `rejeté (raison)`.

## À corriger

| n° | Fichier:ligne | Classe | Correction | Statut |
|---|---|---|---|---|
| 1 | pages/EtapeNotes.jsx:333-364 | focus perdu après démontage | Après « Effacer », focus sur « Annuler » du bandeau ; après « Annuler », sur le bouton Effacer ou `h2#crn-bloc` | corrigé |
| 2 | pages/EtapeAvis.jsx:136-139, 264-269 | focus perdu après démontage | « Stagiaire suivant » : focus sur le h3 du questionnaire (`tabIndex={-1}`) ou le bouton du rail choisi | corrigé |
| 3 | pages/EtapeNotes.jsx:289-313 | régression (export) | Télécharger / modèle vide disponibles hors saisie et en lecture seule ; Importer seulement en saisie (cf. PhaseResultats.jsx:240,252) | corrigé |
| 4 | styles/cr.css:904-1081 | valeurs brutes (DESIGN_SYSTEM.md:34) | ~27 hex → jetons existants (`--red-deep`, `--crm-ok`…) + `--crm-mention-0..4` et fonds | corrigé |
| 5 | pages/EtapeAvis.jsx:199-258 | structure ≠ étude § Décision | Rail + fieldset dans `section#crv-bloc`, `aria-controls` couvrant le tout, pied `.cra-pied` | corrigé |
| 6 | pages/EtapeEvaluations.rendu.test.js:95-101 | test sans assertion | `type: CERTIFICATION`, ôter le `if` ; tester bascule points/%, effacer→annuler, `useModeBloc`, phase ≥4 (fonctions pures ou DOM) | corrigé |
| 7 | components/compte-rendu/SaisieCertification.jsx:115-118 | action d'édition visible en lecture | `useLectureSeule()` : ne pas rendre ajouter/retirer/effacer | corrigé |

## Mineurs

| n° | Fichier:ligne | Correction | Statut |
|---|---|---|---|
| 8 | pages/EtapeNotes.jsx:366 | Pluriel (« 1 stagiaire ») ; « candidats » en certification | corrigé |
| 9 | pages/EtapeNotes.jsx:99-113 | Vider `annulable` à la saisie suivante | corrigé |
| 10 | hooks/useClasseursEvaluation.js:100,119 ; SaisieCertification.jsx:42 | `window.confirm` → `Confirmer` | corrigé (page Notes : `Confirmer` ; l'assistant garde la boîte du navigateur par défaut, `confirmerNatif`) |
| 11 | components/cr/BlocEvaluation.jsx:40 | « Modifier » : `aria-expanded={false}` + `aria-controls` | corrigé |
| 12 | pages/EtapeAvis.jsx:45, 222 | Hiérarchie des titres : questionnaires en h4 | corrigé |
| 13 | pages/EtapeAvis.jsx:133-135 | `rail.scrollTo({ left })` au lieu de `scrollIntoView` | corrigé |
| 14 | pages/EtapeAvis.jsx:143-145 | Dépendances de l'effet (`naviguer`, `id`, `depuis`) | corrigé |
| 15 | pages/EtapeNotes.jsx:116 ; EtapeAvis.jsx:154 | `Navigate` : garder `state={lieu.state}` (cf. EtapeJour:126) | corrigé |
| 16 | App.jsx:56-58, 66 | `?etape=` via `parseInt` ; commentaire `PontCompteRendu` à jour | corrigé (`parseInt` ; l'étape 3 reste sur l'assistant, testé dans App.routes.test.js) |
| 17 | pages/EtapeNotes.jsx:139-143 | Réutiliser `notesEntamees` / `chiffresNotes` | corrigé |
| 18 | pages/EtapeAvis.jsx:13 | `Coche` dans un composant partagé (dupliquée dans 5 pages) | corrigé |
| 19 | styles/cr.css:1029-1033 | `!important` → spécificité `.crv-tb thead th.crv-h--N` | corrigé |
| 20 | styles/cr.css:1082-1086 | `+ 64px` → variable `--crv-qh-h` | corrigé |
| 21 | docs/etude-recette-r4b-evaluations.md:5 (+ DECISIONS.md:19,23) | Retirer les URL d'artefact externes | corrigé (liens retirés ; v115 notée en mémoire locale) |

## Vérification passe 1 (2026-12-10)
639 tests verts, build OK. Playwright headed (CR 2) : focus Effacer → « Annuler » du bandeau → « Effacer toutes les notes » ; Échap → Effacer ; « Stagiaire suivant » → bouton du rail ; aucun débordement à 720 et 390 px. Captures : `C:/tmp/r4b/n3-*.png`, `C:/tmp/r4b/a3-*.png`.

## Contre-revue (passe 2, 2026-12-10)
Verdict : conforme avec réserves, aucun bloquant. Écarts relevés et traités :

| N° | Fichier:ligne | Classe | Correction | Statut |
|---|---|---|---|---|
| C1 | pages/EtapeAvis.jsx:133-145 | Focus déplacé sans demande (n° 2) | Drapeau `useRef` à usage unique, levé par « Stagiaire suivant » seulement | corrigé |
| C2 | pages/EtapeNotes.jsx:104-112 | Focus perdu après une confirmation (classe n° 1) | Sans `retour`, le focus revient au bouton Excel (annulé comme confirmé) | corrigé |
| C3 | utils/etapeEvaluations.js | Règle sans test (n° 6) | `effacement` (effacer puis annuler) et `phaseApresAvis` / `allerALEtape5` extraits et testés | corrigé |
| C4 | components/cr/BlocEvaluation.jsx:39 | ARIA contradictoire (n° 11) | En mode « voir », « Modifier » ne porte plus `aria-expanded` / `aria-controls` | corrigé |
| C5 | hooks/useClasseursEvaluation.js:23 | Question perdue | `confirmerNatif` affiche le titre puis le texte | corrigé |
| C6 | styles/cr.css:989 | Valeur brute (n° 4) | Jeton `--crm-voile-leger` ; balayage : plus aucune couleur brute hors jetons et ombres | corrigé |
| C7 | styles/cr.css:1127 | `!important` (n° 19) | Remplacé par la spécificité ; balayage : 0 `!important` dans cr.css | corrigé |
| C8 | DESIGN_SYSTEM.md | Jetons non documentés | Mentions, manques, `--crm-voile-leger`, `--crm-champ`, `--crm-total` ajoutés avec contraste | corrigé |
| C9 | styles/cr.css:925, 940 | Jeton détourné | Jetons dédiés `--crm-champ` (champ de note) et `--crm-total` (ligne de total) | corrigé |
| C10 | docs/revues/r4b-evaluations.md:38 | Chemin corrompu (caractères de contrôle) | Section réécrite | corrigé |
| C11 | pages/EtapeNotes.jsx:308 | Excel caché si le bloc est replié | rejeté : le menu reste dans la barre d'outils du corps, comme la maquette v115 ; « Voir » l'ouvre en un clic | rejeté |
| C12 | components/cr/Coche.jsx, BlocAppel.jsx:450 | Deux sources pour un pictogramme | `TRACE_COCHE` exporté par `Coche`, repris par `Icone` | corrigé |
| C13 | docs/DECISIONS.md | Décision hors DECISIONS | Ligne du 10/12/2026 (étape 4, R4/R4b) | corrigé |
