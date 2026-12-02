# Décisions

Une décision écrite ici est définitive ; elle ne se rouvre que sur demande explicite.
Les décisions d'architecture restent dans `docs/adr/`.

| Date | Décision | Raison |
|---|---|---|
| 30/11/2026 | Comptes rendus (04-5) : une session est « Terminé » dès que l'écran a produit le compte rendu complet (`termineLe`, posé quand plus aucune page n'est à remplir). Le % d'avancement du serveur reste indicatif et ne conditionne plus le statut. `termineLe` est retiré dès qu'une page redevient à remplir : le compte rendu revient « En cours ». | L'écran et le serveur ne mesuraient pas la même chose : un compte rendu archivé à l'écran pouvait rester « En cours » côté planning. L'écran, qui applique la règle stricte des pages, fait foi. |
| 30/11/2026 | Le % d'avancement du serveur ne compte que les parties retenues à l'étape « structure » (`parties`, comme `partieRetenue` à l'écran) ; les notes comptent tant que les résultats ou les fiches sont retenus. | Une partie écartée n'est pas dans le document : l'exiger bloquait le % sous 100. |
| 30/11/2026 | Le % ne compte pas « l'information de session absente de l'import » (1 min prévue par l'étude § 7). | L'import fournit toutes les informations de session et le serveur les réimpose ; rien ne reste à saisir. |
| 30/11/2026 | Les temps du § 7 de `etude-referentiel-formations.md` sont appliqués tels quels, à titre provisoire. | À valider avec la responsable formation puis à ajuster sur des durées mesurées après la recette. |
| 30/11/2026 | Comptes rendus (04-5) : un formateur qui a aussi le rôle `lecteur_cr` voit tous les comptes rendus. Il écrit les siens et ceux des sessions qu'il anime (co-formateur), et ne fait que consulter ceux des autres : le serveur refuse (403) la modification et la suppression, la liste les marque « consultation ». La copie de l'équipe technique n'est jamais servie au lecteur à la place de l'original. | Le rôle lecteur sert au suivi ; il ne doit pas permettre de modifier le travail d'un collègue. |

## À confirmer en équipe (30/11/2026)

Appliquées par défaut dès le 30/11 pour tenir la livraison du 2/12 (plan : `docs/PLAN_LIVRAISON_2-12.md`).
Une fois confirmée, une décision passe dans le tableau ci-dessus ; une décision corrigée est reprise dans le code avant la livraison.

| N° | Décision appliquée | Raison |
|---|---|---|
| D1 | Comptes rendus (04-5) : tout le lot B est livré le 2/12 avec le lot A, écrans d'administration compris. Le lot B du 14/12 disparaît. | Demande de la direction du projet le 30/11. |
| D2 | Les sessions sont copiées du module planning (travail de Jennifer, `feature/04-5-cr-sessions-copie`, contrat `cr-sessions`). L'import du fichier « Liste des participants » reste disponible pour l'administrateur, en complément et en secours. | Une seule source des sessions dans l'organisation ; les modules sont appelés à fusionner. |
| D3 | Un menu « Administration » dans le module : import du référentiel (essai à blanc, rapport, puis application), sessions (recherche, correction du libellé, des dates, des formateurs et des stagiaires ; le code ne se modifie jamais), déverrouillage et historique d'un compte rendu, journal des erreurs. Réservé à `admin_referentiel` et `superadmin`, contrôlé par le serveur (Cerbos, tests de refus). | L'administrateur doit tenir la base sans l'équipe technique (étude du 05/11). |
| D4 | Écran « Comptes » réservé au `superadmin` : créer un compte formateur ou lecteur, changer ses rôles, le désactiver, lui donner un nouveau mot de passe. Le mot de passe est tiré au hasard, affiché une seule fois, jamais envoyé par l'outil. Aucun compte n'est supprimé (l'historique garde les auteurs). | Plus de manipulation de fichiers sur le serveur pour un nouveau formateur ; aucun mot de passe ne circule dans l'outil. |
| D5 | Le compte rendu se remplit en quatre écrans, dans l'ordre administration → objectifs → journées → évaluations, un écran par étape avec « Précédent / Suivant ». | Appliqué le 02/12 en cinq écrans (accord du 01/12) : formation, objectifs, journées, évaluations, rapport. Étude : etude-parcours-5-etapes.md. |
| D6 | Thématiques : 4 à 5 par jour attendues. En dehors, le compteur passe en orange avec un message ; rien n'est bloqué. | Tranché le 06/11, pas encore appliqué. |
| D7 | Note manquante : sans les deux épreuves de sortie, la note finale n'est pas calculée et le stagiaire est « Évaluation incomplète », jamais « Non validé ». La case vide reste signalée dans le compte rendu. | Un stagiaire qui n'a pas passé une épreuve n'a pas échoué. Question posée aux formateurs : à confirmer par eux. |
| D8 | Progression : écart en points rapporté au barème (10/30 → 20/30 = +10 points, soit +33 %), affichée aussi quand la note d'entrée vaut 0. | Le calcul actuel (+100 % dans le même exemple, rien pour une entrée à 0) trompe la lecture. Question posée aux formateurs : à confirmer par eux. |
| D9 | Rapports en lot : une fiche PowerPoint par stagiaire, nommée `CODE_NOM_Prénom.pptx`, toutes réunies dans un .zip téléchargé depuis un compte rendu terminé ; le lecteur y a accès. | Tranché le 06/11 (25 fichiers dans un .zip) ; format et nom identiques aux fiches déjà produites. |
| D10 | Reprise des anciens comptes rendus : essai à blanc et rapport d'abord, puis reprise. Un compte rendu repris est rattaché à la session de même code et mêmes dates, sinon marqué « hors référentiel ». Il garde son auteur, son statut et son contenu. | Étude du 05/11 ; rien ne se perd et rien n'est rattaché au hasard. |
| D11 | Inclus le 2/12 : n° de session sur la fiche individuelle, % de la fiche sans arrondi trompeur, tableau du PowerPoint modifiable au double-clic, nettoyage de l'écran de chargement. ESLint reporté après la livraison. | Corrections visibles et courtes ; ESLint n'a pas d'effet pour l'utilisateur. |
| D12 | Le module des comptes rendus reprend les couleurs, les polices, l'en-tête et la navigation du portail (travail de Jennifer sur `main`, `DESIGN_SYSTEM.md`). Il garde son adresse `/cr`. | Une seule organisation, des applications appelées à fusionner. |
| D13 | Recette : l'équipe technique passe tous les cas (R1 à R9) sur l'essai avec les données fictives et les consigne ; les testeurs métier en revérifient un échantillon le 2/12 au matin. Les 11 choix de la recette (L1 à L5) sont confirmés tels qu'appliqués. | Le cahier doit être complet avant la livraison ; les choix appliqués depuis le 16/11 n'ont soulevé aucune objection. |
| D14 | Si un chantier n'est pas terminé le 1/12 au soir, la livraison du 2/12 comprend au moins les chantiers 1 à 5 et la recette ; les autres reçoivent une date ferme. Aucun chantier n'est livré à moitié. | La charge restante (~4 jours) dépasse le temps disponible (1,5 jour). |
