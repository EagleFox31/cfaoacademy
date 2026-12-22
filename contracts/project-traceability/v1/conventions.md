# Conventions de réalisation — mode observation

- Utiliser l'identifiant canonique du backlog, sans inventer de numéro.
- Une issue peut couvrir plusieurs critères ; une fonctionnalité peut couvrir plusieurs issues.
- Branche recommandée : feat/<issue>-<slug>. Les commits héritent du lien de branche lorsqu'il est vérifiable.
- PR : lien GitHub natif à l'issue, ou Refs #N ; Closes #N seulement si tout le périmètre de l'issue est satisfait.
- Les travaux transverses et correctifs sans story existante restent identifiables par leur issue ; ne pas inventer de rattachement.
- Les agents génèrent les références à partir de leur contexte de travail. Aucun statut métier à saisir.
- Les preuves de qualification sont liées au SHA effectivement testé ; les preuves de livraison au SHA réellement livré.
- Aucun passage à Disponible sans preuve de disponibilité fonctionnelle pour l'environnement cible.
- Les événements historiques non corrélés restent à confirmer. Aucun blocage CI avant qualification du mode observation.

Exemple réel du backlog : ACADEMY-16-17 = préparation des relances sous validation ; ACADEMY-16-18 = templates et journal d'envoi.
