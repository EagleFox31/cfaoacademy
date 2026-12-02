# Étude — fiches individuelles en lot (point 7, D9)

## Besoin
Une fois le compte rendu terminé, télécharger un PowerPoint par stagiaire, nommé `CODE_NOM_Prénom.pptx`, tous réunis dans un .zip. Le lecteur des comptes rendus y a accès.

## Existant
- Le rapport est produit en tâche de fond (`POST /apercu/rapports`, suivi, puis `/fichier?nom=`).
- `rendu/service.py` remplit le modèle, met à jour les graphiques avec un seul passage LibreOffice, puis compose les diapositives.
- La politique Cerbos `compte_rendu_rendu` donne déjà `render` au rôle `lecteur_cr`.

## Options
| Option | Pour | Contre |
|---|---|---|
| Un rapport par stagiaire, lancé depuis le navigateur | Aucun code serveur | Un passage LibreOffice par stagiaire (≈ 25 × 40 s) ; plusieurs téléchargements |
| **Une seule tâche : remplir une fois, composer chaque fiche, zipper** | Un seul passage LibreOffice ; un seul fichier | Une branche `lots` de plus dans la vue |

## Choix
La deuxième option.
- Front : `{lots: [{nom, pages}]}` envoyé au même point d'entrée.
- Serveur : `fiches_en_lot`, qui renvoie un .zip.
- Chaque fiche est numérotée à partir de 1.
- Les noms sans caractère interdit, et les homonymes reçoivent « (2) ».
- Les photos restent filtrées par `_pages` : jamais celles d'un autre formateur.

## Impacts
- Pas de migration, le format `zip` tient dans `TacheRapport.format`.
- Aucun changement de droit.
- Le bouton apparaît sur l'écran de fin quand toutes les pages sont remplies.
