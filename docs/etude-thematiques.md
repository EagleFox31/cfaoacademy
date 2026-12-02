# Étude — nombre de thématiques par jour (point 6, D6)

## Besoin
Chaque journée de formation compte 4 à 5 thématiques. Le formateur doit le voir quand il en saisit moins ou plus. Rien n'est bloqué.

## Existant
`EditeurJournee.jsx` affiche chaque rubrique du jour avec un compteur de lignes (`cr-jour-compte`). Aucune règle de quantité.

## Options
| Option | Pour | Contre |
|---|---|---|
| Blocage à l'enregistrement | Règle garantie | Contraire à D6 ; certaines journées sont atypiques |
| **Compteur « n / 4–5 » orange et message sous la zone** | Visible au moment de la saisie, n'empêche rien | Un simple rappel |

## Choix
La deuxième option. La plage est fixée dans `THEMATIQUES_ATTENDUES`, et `horsAttendu(n, plage)` produit le message (fonction pure, testée). Le message est lié à la zone de saisie par `aria-describedby` et annoncé avec `role="status"`.

## Impacts
- Front seul.
- Aucune donnée ni migration.
- Le PowerPoint ne change pas.
