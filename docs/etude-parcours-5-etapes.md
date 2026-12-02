# Étude — parcours du compte rendu en 5 étapes (D5, point 4)

## Besoin
Une étape = un écran. Accord du 01/12 : 1 La formation, 2 Les objectifs, 3 Les journées,
4 Les évaluations, 5 Le rapport (choix des pages, photos, aperçu, PowerPoint). Précédent / Suivant sur chaque écran.

## Existant
- `TrainerReportNew.jsx` : 4 phases (formation, notes, choix des pages, compléter). Le brouillon garde
  `phase` (étape courante) et `atteinte` (étape la plus avancée), lus aussi par la carte et la liste « en cours ».
- `PhaseVerification.jsx` : une page à la fois, sommaire, éditeurs par page (objectifs, journées, bilan…), production du PowerPoint.
- `PhaseStructure.jsx` : cases à cocher des parties du rapport.

## Options
| Option | Pour | Contre |
|---|---|---|
| A. Nouveaux écrans dédiés aux objectifs et aux journées | Écrans sur mesure | Double les éditeurs, risque de divergence |
| B. Réutiliser `PhaseVerification` en mode « sous-ensemble » (filtre sur les pages) | Mêmes éditeurs, même aperçu, peu de code | Ajout de props dans un gros composant |

**Choix : B.** Étapes 2 et 3 = `PhaseVerification` limité aux pages objectifs / jour-N, sans sommaire superflu ni
production ; les parties correspondantes sont forcées pour la saisie. Étape 4 = `PhaseResultats` (notes, satisfaction).
Étape 5 = choix des pages (repliable) + revue complète + PowerPoint. La page « bilan » (appréciation, photos) reste
à l'étape 5, car elle se rédige à partir de tout le reste.

## Impacts
- Données : les anciens brouillons portent des numéros d'étape sur 4. Correspondance 0→0, 1→3, 2→4, 3→4,
  marquée par `parcours: 5` à l'enregistrement suivant (fonction pure testée). Aucune migration serveur.
- Sécurité, performance, déploiement : sans effet (front seul).

## Risques
- Brouillon ouvert pendant le déploiement : corrigé par la correspondance ci-dessus.
- Textes « étape 2 » dans les éditeurs : renvoyés vers « étape 4 ».
