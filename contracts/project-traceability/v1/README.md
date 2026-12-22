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

## Synchronisation GitHub Projects (C02)

Adopt : [AppFactory Project Automation](https://github.com/EagleFox31/appfactory-project-automation), runtime immuable `0a855b140187fbfa1e22e5beb8f9b088e8bf413d` documenté dans son README. Le workflow consommateur utilise le broker OIDC existant, sans PAT ni nouveau service. Le tableau technique suit le cycle AppFactory ; Done n'est jamais une preuve de disponibilité métier (C04–C06). Les issues du backlog conservent leurs identifiants traceability.

La configuration propose le titre `CFAO Academy Development` sur le compte propriétaire. Vérifier le titre et l'existence du tableau avant activation (le bootstrap peut créer un tableau s'il manque). Aucune mutation Project tant que `CFAO_PROJECT_AUTOMATION_ENABLED` n'est pas exactement `true`. Après fusion et vérification du titre, activer cette variable, puis lancer manuellement CFAO Project automation sur la branche par défaut avec reconcile=true ; observer la présence des items, puis relancer et vérifier l'absence de doublons. Les événements du propriétaire uniquement sont couverts initialement, conformément au périmètre broker qualifié. La création d'issues via GITHUB_TOKEN ne déclenche pas les workflows issues ; le job sync-project appelle donc le runtime partagé une fois après chaque lot réussi. En cas d'échec partiel, relancer le plan et utiliser la réconciliation manuelle.

Ce raccordement ne ferme pas d'issues, n'active pas le writer de réconciliation après fusion et ne modifie pas CFAO Projets en production. Qualification live et extension aux événements contributeurs/bots restent à effectuer. Les workflows utilisent la branche par défaut de confiance et la permission d'écriture des issues reste confinée au job apply.

## Observation provenant de CFAO Projets (PR #34)

Après réunion des deux branches, exécuter localement ou via un canal d'exploitation protégé :

```bash
cd cfao-projets/api
python manage.py observer_traceabilite --depot 123 > /private/observation.json
cd ../..
python contracts/project-traceability/v1/observation.py --repository EagleFox31/cfaoacademy --snapshot /private/observation.json
```

Remplacer 123 par l'identifiant réel du dépôt entier suivi. Le collecteur réutilise le client GitHub du module, le consommateur réutilise le catalogue et `correlation.py`. Les données de pagination sont complètes au sens absence de troncature, pas un snapshot transactionnel GitHub. Les commits stockés sont partiels. Les observations issues/PR/commits sont conservées comme faits techniques ; seule une PR ouverte liée explicitement à une issue au marqueur canonique peut indiquer « En cours de réalisation » en mode observation. Une PR fusionnée ne démontre ni qualification, ni livraison, ni disponibilité. Les cas ambigus restent à confirmer. La sortie ne contient pas les corps des issues. Le journal durable et les preuves de qualification/livraison restent à finaliser. La projection d'observation est désormais stockée et accessible via une API authentifiée (voir operational-sources.md).
