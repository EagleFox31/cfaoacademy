# Livraison du 2/12 : liste de suivi

Mise à jour après chaque point terminé. Plan et charges : `docs/PLAN_LIVRAISON_2-12.md` ;
décisions : `docs/DECISIONS.md` (D1 à D14).

Pour chaque point : présentation (rappel du problème, solution proposée) → accord → réalisation
et tests → validation visuelle dans le navigateur → commit.

Légende : `[ ]` à faire · `[~]` en cours · `[x]` fait.

| # | Point | Décision | Présenté | Accord | Fait | Validé à l'écran | Commité |
|---|---|---|---|---|---|---|---|
| 1 | Sessions copiées du planning (fusion de la branche de Jennifer) | D2 | [x] | [x] | [x] | [x] | [x] |
| 2 | Thème et navigation du portail (socle de l'interface) | D12 | [x] | [x] | [x] | [x] | [x] |
| 3 | Écrans d'administration (référentiel, sessions, comptes, déverrouillage, journal) | D3, D4 | [x] | [x] | [x] | [x] | [x] |
| 4 | Une étape = un écran | D5 | [x] | [x] | [x] | [x] | [x] |
| 5 | Note manquante et progression | D7, D8 | [x] | [x] | [x] | [x] | [x] |
| 6 | Thématiques (4 à 5 par jour) | D6 | [x] | [x] | [x] | [x] | [x] |
| 7 | Rapports en lot (.zip) | D9 | [x] | [x] | [x] | [x] | [x] |
| 8 | Reprise des anciens comptes rendus | D10 | [x] | [x] | [x] | [x] | [x] |
| 9 | Petites corrections | D11 | [x] | [x] | [x] | [x] | [x] |
| 10 | Revue UI / UX / CX page par page | D12 | [x] | [x] | [x] | [x] | [x] |
| 11 | Recette R1 à R9, audit, livraison | D13 | [x] | [x] | [x] | [x] | [x] |
| 12bis | Appel dans l’étape « Journées » | D16 | [x] | [x] | [x] | [x] | [x] |

Tranches du point 3 (ordre décidé : 1, 2, 3, 5, puis 4) :

- [x] T1 menu « Administration » et import du référentiel (essai à blanc, rapport, Appliquer)
- [x] T2 journal des erreurs lisible par l'administrateur du référentiel
- [x] T3 comptes rendus verrouillés : liste, déverrouillage, historique
- [x] T5 comptes (superadmin) : créer, rôles, désactiver, nouveau mot de passe
- [x] T4 sessions : recherche et correction

Le thème du portail passe avant les écrans d'administration : ces écrans naissent directement
dans le bon style, sans reprise.

Minimum livrable si le temps manque (D14) : points 1, 3, 4, 5, 6 et 11.
