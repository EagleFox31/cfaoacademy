# Étude — note manquante et progression (point 5, D7 et D8)

Date : 02/12/2026. Décisions de référence : D7 et D8 (`docs/DECISIONS.md`).

## Besoin

- **D7.** Sans les deux épreuves de sortie (théorie et pratique), la note finale n'est pas calculée.
  Le stagiaire est « Évaluation incomplète », jamais « Non validé ». La case vide reste signalée.
- **D8.** La progression devient l'écart en points rapporté au barème :
  10/30 → 20/30 = +10 points sur 30, soit **+33 %** (aujourd'hui +100 %).
  Elle s'affiche aussi quand l'entrée vaut 0 (0/30 → 15/30 = +50 %, aujourd'hui « — »).

## Existant

Le calcul est fait une seule fois, côté écran, dans `web/src/utils/baremeCfao.js` (`calculer`, `syntheseGroupe`).
Tout le reste lit ce résultat : tableau de l'étape 4 (`PhaseResultats.jsx`), contrôles et aperçu de l'étape 5
(`PhaseVerification.jsx`), textes proposés (`remarquesSession.js`, `redaction.js`), PowerPoint (`diapositives.js`),
classeur Excel exporté (`exportEvaluation.js`), textes rédigés par l'API (`api/redaction/moteur_session.py`,
`moteur_fiche.py`).

| Constat | Où |
|---|---|
| Une seule épreuve de sortie saisie → la note finale vaut cette épreuve seule, et le stagiaire passe vert ou rouge | `calculer`, l. 205-209 |
| Ce score partiel entre dans la moyenne du groupe et le taux de réussite | `syntheseGroupe` |
| Progression = (sortie − entrée) / entrée ; entrée à 0 → rien | `calculer`, l. 193-196 |
| Le classeur Excel exporté recopie la formule relative | `exportEvaluation.js` l. 268 |
| Les paliers des textes (« forte », « nette »…) sont réglés sur des pourcentages relatifs (70 / 35 / 15 / 5 ; 20 / 50) | `lexique_session.py` l. 36, `moteur_fiche.py` l. 225-234 |

Les notes brutes sont enregistrées ; la progression et le score sont recalculés à chaque affichage.
Les anciens comptes rendus prendront donc le nouveau calcul sans migration.

## Options

| Option | Pour | Contre |
|---|---|---|
| **A. Corriger le calcul à la source (`calculer`) et suivre ses lecteurs** | Un seul endroit de vérité ; écran, PowerPoint, Excel et textes restent d'accord | Il faut recaler les paliers des textes |
| B. Ne corriger que l'affichage | Rapide | Le PowerPoint, l'Excel et les textes garderaient l'ancien calcul : chiffres contradictoires |

**Choix : A.**

## Ce qui change

1. `calculer` : note finale seulement si les deux épreuves de sortie sont saisies ; sinon `scoreFinal = null`
   et un état `incomplet`. Progression = sortie % − entrée %, entrée à 0 comprise.
2. `syntheseGroupe` : les incomplets sortent de la moyenne et du taux de réussite, et sont comptés à part
   (« 2 évaluations incomplètes »).
3. Étape 4 : la case « Note finale » affiche « Incomplète » en gris, au lieu d'un score rouge ou vert.
   Le sous-titre de la colonne « Progrès » devient « écart sur le barème ».
4. Étape 5 : la note manquante reste signalée comme aujourd'hui (avertissement, sans bloquer).
   La fiche individuelle d'un incomplet dit « Évaluation incomplète » et ne parle pas de seuil.
5. Classeur Excel exporté : formule `sortie − entrée`.
6. Textes rédigés : paliers recalés sur l'écart en points. Exceptionnelle ≥ 40, forte ≥ 25, nette ≥ 10,
   mesurée ≥ 3, stable ≥ 0, recul < 0. Fiche : modeste < 10, mesurée < 25.
   Ces seuils sont décidés ici et réglables ensuite.
7. Tests : cas du barème (10 → 20 sur 30 = +33,3 ; 0 → 15 = +50 ; une seule épreuve de sortie = incomplète,
   hors moyenne) côté vitest, et paliers côté pytest.

## Impacts et risques

- **Données** : aucune migration. Les chiffres des comptes rendus existants changent à l'écran
  (progressions plus basses). C'est l'effet voulu par D8.
- **Textes déjà rédigés** : ils ne sont pas réécrits (règle : jamais de réécriture d'office). Un texte ancien
  peut citer l'ancien pourcentage. Le formateur le régénère à la main s'il le souhaite.
- **PowerPoint déjà téléchargés** : ils ne changent pas.
- **Reprise des anciens CR (point 8)** : les classeurs anciens portent un « TAUX DE PROGRESSION » relatif.
  La reprise devra recalculer à partir des notes, pas recopier ce taux. Ce point est noté pour le point 8.
- **Sécurité, performance** : aucun effet.
- D7 et D8 restent à confirmer par les formateurs. Le calcul reste à un seul endroit pour pouvoir revenir en arrière.

## Point à trancher

Aucun : D7 et D8 sont écrites. Les seuils des textes (étape 6 ci-dessus) sont décidés ici.
