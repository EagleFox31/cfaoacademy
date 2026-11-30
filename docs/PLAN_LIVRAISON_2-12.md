# Comptes rendus formateur (04-5) : ce qui reste pour la livraison du 2 décembre 2026

Établi le 30/11/2026. Depuis aujourd'hui, **tout est livré le 2/12**, y compris ce qui était prévu
pour le lot B (~14/12) et les écrans d'administration. Les choix faits pour tenir cette date sont
appliqués par défaut et listés dans `docs/DECISIONS.md` (section « À confirmer en équipe », D1 à D14).

## Où on en est

- Lot A (L0 à L5) et groupe 1 des améliorations : faits, audités, testés (312 tests du site,
  618 de l'API, 483 des règles d'accès), déployés sur l'essai.
- La branche de travail contient toute la branche principale (`main`) : rien à rattraper.
- Le cahier de recette n'est pas rempli : 31 cas sur 33 sans résultat, clôture vide.

## Ce qui reste, dans l'ordre de réalisation

| # | Chantier | Contenu | Charge | Décision |
|---|---|---|---|---|
| 1 | Sessions copiées du planning | Reprendre le travail de Jennifer (`feature/04-5-cr-sessions-copie`, 6 commits du 20/11) : 1 conflit, 1 migration à renuméroter | 1 h | D2 |
| 2 | Écrans d'administration | Menu « Administration » : import du référentiel (essai à blanc, rapport, application) ; sessions (recherche, correction, stagiaires, formateurs) ; comptes (création, rôles, nouveau mot de passe) ; déverrouillage et historique d'un compte rendu ; journal des erreurs | 1 j | D3, D4 |
| 3 | Une étape = un écran | Parcours dans l'ordre administration → objectifs → journées → évaluations, un écran par étape | 3 h | D5 |
| 4 | Thématiques | 4 à 5 par jour : compteur orange avec message en dehors, sans blocage | 1 h | D6 |
| 5 | Note manquante et progression | Pas de verdict sans les deux épreuves de sortie ; progression en points rapportés au barème | 2 h | D7, D8 |
| 6 | Rapports en lot | Une fiche par stagiaire, toutes réunies dans un .zip | 4 h | D9 |
| 7 | Reprise des anciens comptes rendus | Essai à blanc et rapport, puis reprise et rattachement aux sessions | 3 h | D10 |
| 8 | Petites corrections | N° de session sur la fiche, arrondi du % sur la fiche, double-clic sur le tableau du PowerPoint, nettoyage de l'écran de chargement | 2 h | D11 |
| 9 | Interface alignée sur le portail | Couleurs, polices, en-tête et navigation du portail de Jennifer ; revue de chaque page | 1 j | D12 |
| 10 | Recette, audit, livraison | Tous les cas passés et consignés (R1 à R9), audit, version, demande de fusion, mise en ligne | 4 h | D13 |

## Point d'attention : la charge

Le total fait environ **4 jours de travail pour un jour et demi**. La date tient seulement si l'ordre
ci-dessus est respecté et si la recette se fait au fil de l'eau, chantier par chantier.
Si un chantier dérape le 1/12 au soir, on livre le 2/12 avec les chantiers 1, 2, 3, 4, 5 et 10 terminés,
et on annonce une date ferme pour les autres (D14). Rien n'est livré à moitié.

## Ce qui reste en dehors du 2/12

- ESLint sur le module (qualité du code, sans effet visible).
- Placement libre des photos (exclu le 06/11, sauf nouvelle demande).
- Ancienne piste `feature/04-5-conformite` (septembre, remplacée par le module autonome) : abandonnée.
