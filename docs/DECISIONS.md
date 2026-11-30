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
