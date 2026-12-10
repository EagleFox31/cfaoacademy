# Revue R4b — étape 4 · Évaluations (pages Notes et Avis)

Passe 1 (2026-12-10) : aucun bloquant. Chemins relatifs à `cfao-comptes-rendus/web/src/`.
Statuts : `à faire`, `corrigé`, `différé (raison)`, `rejeté (raison)`.

## À corriger

| n° | Fichier:ligne | Classe | Correction | Statut |
|---|---|---|---|---|
| 1 | pages/EtapeNotes.jsx:333-364 | focus perdu après démontage | Après « Effacer », focus sur « Annuler » du bandeau ; après « Annuler », sur le bouton Effacer ou `h2#crn-bloc` | à faire |
| 2 | pages/EtapeAvis.jsx:136-139, 264-269 | focus perdu après démontage | « Stagiaire suivant » : focus sur le h3 du questionnaire (`tabIndex={-1}`) ou le bouton du rail choisi | à faire |
| 3 | pages/EtapeNotes.jsx:289-313 | régression (export) | Télécharger / modèle vide disponibles hors saisie et en lecture seule ; Importer seulement en saisie (cf. PhaseResultats.jsx:240,252) | à faire |
| 4 | styles/cr.css:904-1081 | valeurs brutes (DESIGN_SYSTEM.md:34) | ~27 hex → jetons existants (`--red-deep`, `--crm-ok`…) + `--crm-mention-0..4` et fonds | à faire |
| 5 | pages/EtapeAvis.jsx:199-258 | structure ≠ étude § Décision | Rail + fieldset dans `section#crv-bloc`, `aria-controls` couvrant le tout, pied `.cra-pied` | à faire |
| 6 | pages/EtapeEvaluations.rendu.test.js:95-101 | test sans assertion | `type: CERTIFICATION`, ôter le `if` ; tester bascule points/%, effacer→annuler, `useModeBloc`, phase ≥4 (fonctions pures ou DOM) | à faire |
| 7 | components/compte-rendu/SaisieCertification.jsx:115-118 | action d'édition visible en lecture | `useLectureSeule()` : ne pas rendre ajouter/retirer/effacer | à faire |

## Mineurs

| n° | Fichier:ligne | Correction | Statut |
|---|---|---|---|
| 8 | pages/EtapeNotes.jsx:366 | Pluriel (« 1 stagiaire ») ; « candidats » en certification | à faire |
| 9 | pages/EtapeNotes.jsx:99-113 | Vider `annulable` à la saisie suivante | à faire |
| 10 | hooks/useClasseursEvaluation.js:100,119 ; SaisieCertification.jsx:42 | `window.confirm` → `Confirmer` | à faire |
| 11 | components/cr/BlocEvaluation.jsx:40 | « Modifier » : `aria-expanded={false}` + `aria-controls` | à faire |
| 12 | pages/EtapeAvis.jsx:45, 222 | Hiérarchie des titres : questionnaires en h4 | à faire |
| 13 | pages/EtapeAvis.jsx:133-135 | `rail.scrollTo({ left })` au lieu de `scrollIntoView` | à faire |
| 14 | pages/EtapeAvis.jsx:143-145 | Dépendances de l'effet (`naviguer`, `id`, `depuis`) | à faire |
| 15 | pages/EtapeNotes.jsx:116 ; EtapeAvis.jsx:154 | `Navigate` : garder `state={lieu.state}` (cf. EtapeJour:126) | à faire |
| 16 | App.jsx:56-58, 66 | `?etape=` via `parseInt` ; commentaire `PontCompteRendu` à jour | à faire |
| 17 | pages/EtapeNotes.jsx:139-143 | Réutiliser `notesEntamees` / `chiffresNotes` | à faire |
| 18 | pages/EtapeAvis.jsx:13 | `Coche` dans un composant partagé (dupliquée dans 5 pages) | à faire |
| 19 | styles/cr.css:1029-1033 | `!important` → spécificité `.crv-tb thead th.crv-h--N` | à faire |
| 20 | styles/cr.css:1082-1086 | `+ 64px` → variable `--crv-qh-h` | à faire |
| 21 | docs/etude-recette-r4b-evaluations.md:5 (+ DECISIONS.md:19,23) | Retirer les URL d'artefact externes | à faire |

## Non vérifié
Rendu de la variante certification sur /notes ; menu Excel ouvert en 390 px.
