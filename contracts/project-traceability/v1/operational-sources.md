# Operational sources

Planning and Supervision are present on feature/15-1-cerbos-pdp-unique, not assumed merged or deployed. Projects is on feature/module-cfao-projets. Application associations in module-map.json are provisional.

## Planning

Source: cfao-planning/CHANGELOG.md (0.2.5, 2026-11-24). Scope: annual calendar, trainer workload, forecast grid imports, subsidiary quotations, assigned needs, undated sessions. Reconcile these capabilities against existing stories before assigning new stable IDs. Do not treat changelog publication as production evidence.

## Supervision

Source: cfao-supervision/README.md. Reuse its read-only inventory, observed container state, installed versions and update events. Do not duplicate Docker socket access in Projects. Proposed consumer interface: authorized module-level observations with environment, module ID, observed timestamp, installed version, revision when available, runtime state and provenance. Missing revision remains unknown. Runtime state is not functional availability. Exclude individual access records and personal data.

Before integration: inspect actual API and contract registry, qualify revision provenance, freshness, authorization and reconciliation. Register the consumer contract only after producer/consumer tests. Add Planning and Supervision test pipelines after their source branches are integrated, avoiding references to absent directories.


## Observation persistante (CFAO Projets)

Après migration, la collecte périodique reste désactivée par défaut.
L'opérateur active uniquement un dépôt entier avec
`python manage.py configurer_traceabilite --depot ID --activer`.
Le service existant `synchroniser_github --boucle` effectue au plus une
nouvelle tentative de collecte par heure et par dépôt activé.
`python manage.py observer_traceabilite --depot ID --stockee` exporte la
dernière observation valide, avec sa date de succès ; une erreur de lecture
ne remplace jamais celle-ci. Le digest SHA-256 ignore l'horodatage.
La désactivation explicite (`--desactiver`) purge la ligne de cache.

La copie interne contient les champs nécessaires à la corrélation (dont
titres, corps des issues/PR et messages de commit) : ne pas la publier ni
la joindre aux artefacts de CI. Pas de jetons, profils ou emails d'auteur
collectés en tant que champs. Aucun accès HTTP ajouté. La couverture des
commits reste partielle et celle des issues/PR est refusée si la pagination
dépasse la limite. Une observation stockée ne prouve ni qualification ni
mise en production. Vérifier la fraîcheur et l'état de la dernière tentative
avant toute utilisation opérationnelle.
