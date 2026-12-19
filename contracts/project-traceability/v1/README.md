# Contrat de traçabilité projet v1 — proposition

Objectif : zéro double saisie des statuts. Le backlog définit le périmètre, GitHub enregistre le travail, CFAO Projets calcule les états métier.

## Sources et responsabilités
- C01 : identifiants fonctionnels stables, critères identifiés, catalogue versionné. Aucun statut calculé dans le catalogue.
- C02 : issues rapprochées par identifiant stable, GitHub Projects comme projection technique ; réconciliation sans doublons.
- C03 : branche/PR reliée à une issue ; les commits héritent du rattachement vérifiable. Les chemins seuls ne prouvent pas une fonctionnalité.
- C04 : qualification par critère, SHA exact, workflow et résultat. Une CI verte générique ne prouve pas tous les critères.
- C05 : décision métier authentifiée, version approuvée, révocation possible.
- C06 : déploiement et disponibilité sont deux preuves distinctes, pour le même environnement et la même version. Rollback invalide la projection courante.
- C07 : journal durable, déduplication par source et id, reprise et réconciliation API ; événements tardifs rejoués sans écraser un état plus récent.

## Enveloppe
Voir evidence.schema.json. Les événements natifs GitHub (issues, push, pull_request, check_run, workflow_run, deployment_status) sont normalisés par le consommateur ; ne pas les réémettre manuellement. Les preuves spécifiques sont produites par les workflows. Le consommateur vérifie provenance, autorisation, SHA, appartenance des critères aux fonctionnalités et cohérence des résultats ; le schéma seul ne garantit pas la confiance.

## Projection métier
À réaliser ; En cours de réalisation ; Partiellement disponible ; En cours de vérification ; En attente de validation ; Prêt à être mis en service ; Disponible. État à confirmer si preuves insuffisantes. Bloqué, Suspendu, Abandonné sont des situations séparées. Ne jamais inférer une disponibilité d'un commit, d'une fusion ou d'un healthcheck générique. Conserver l'état historique et distinguer version disponible et évolution en cours.

## Adoption
Mode observation d'abord, puis contrôle obligatoire après qualification. Aucun secret ni donnée personnelle superflue dans les preuves. Accès lecture seule par défaut. Ne pas publier les preuves internes dans des artefacts publics. Ne pas modifier le registre OpenAPI existant avant d'avoir qualifié son extension aux contrats événementiels.

## RAIDER
Réutiliser le collecteur CFAO Projets, les conventions Project Registry et les événements GitHub natifs. Étudier CloudEvents pour l'interopérabilité sans imposer de dépendance. Tests fournisseur/consommateur, replay, non-régression et convergence exigés avant activation.
