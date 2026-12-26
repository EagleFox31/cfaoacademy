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


## Projection automatique et consultation

`python manage.py configurer_traceabilite --depot ID --activer --catalogue-academy`
active explicitement le catalogue Academy d'un dépôt entier. À chaque collecte,
le backlog est lu via GitHub à un SHA de la branche par défaut découverte ;
aucun code distant n'est exécuté. Le moteur Python partagé `traceability_v1`
est inclus dans l'image API existante, les commandes du contrat sont des
points d'entrée compatibles. La dernière projection valide est conservée,
avec le digest de l'observation et le SHA du catalogue ; aucun recalcul à la
lecture HTTP. Une erreur de lecture du catalogue ne détruit pas le snapshot.
Une projection âgée de plus de deux heures, en erreur ou différente du
dernier digest est affichée comme à revalider. L'onglet Suivi des fonctionnalités
utilise le droit Cerbos projet:read et ne reçoit pas les corps des issues,
PR ou messages des commits. Les états démontrés restent limités à En cours de
réalisation et État à confirmer ; la qualification et la livraison ne sont
pas déduites. L'activation reste une opération d'exploitation explicite.


## Historique et qualification partielle

Les transitions de maturité observées sont stockées avec le SHA du catalogue,
dans la transaction de projection. Pas de doublon à la relecture, pas de
date historique reconstruite : la première collecte réussie établit la
référence. Désactiver la collecte purge aussi les transitions du dépôt.
L'onglet permet de lire l'historique par fonctionnalité, paginé et protégé
par Cerbos projet:read.

La CI produit qualification.json dans traceability-inventory, à partir
des sous-critères explicites de qualification-map.json et des tests JUnit
du rapport exact. La première cartographie concerne quatre sous-critères (15-2 observation automatique,
15-4 lecture GitHub, 15-5 signature du webhook, 15-6 rattachement des auteurs).
Les autres ne sont pas supposés couverts.
Le collecteur lit uniquement l'artefact du run push de CI à la révision
du catalogue, sur la branche par défaut, et vérifie dépôt/SHA/run/tentative.
Une preuve absente ou expirée n'est pas un succès.
Le consommateur lit également `qualification-map.json` au SHA exact du catalogue :
le rapport doit contenir exactement les couples fonctionnalité/sous-critère
cartographiés (y compris ceux en attente). En cas de cartographie manquante,
invalide ou de rapport incomplet/surnuméraire, la qualification reste indisponible ;
la projection métier indépendante n'est pas bloquée. Aucun résultat de PR
n'est utilisé comme preuve de qualification sur main. Il n'y a aucune
promotion de maturité sur la seule base de ce rapport partiel.

Supervision fournit désormais une observation de révision par conteneur
via GET /api/v1/supervision/modules/{project}/revision-observation sous
le droit existant supervision_board:read. Le SHA complet est issu du label
OCI et n'est pas une attestation ; un SHA court, absent ou invalide reste
inconnu. La réponse n'expose pas d'identifiants Docker, de connexions ou
de secrets. Disponibilité fonctionnelle toujours unverified. Le raccord
interservice authentifié et la configuration des environnements restent
à qualifier avant consommation dans Projets.


## Raccordement Supervision → Projets

Contrat enregistré supervision-revision-observation v2 (JSON Schema). Le
worker Projets lit uniquement le document de révision via une clé
X-Traceability-Key dédiée (32 caractères minimum) et une liste blanche de
projets compose côté Supervision. Le PEP distingue cette authentification de
l'authentification Keycloak, utilise supervision_revision_observation:read
pour le service et conserve supervision_board:read pour les personnes.
Aucun accès aux connexions ni au tableau complet. Les deux services doivent
avoir la même clé, générée hors dépôt. L'activation est facultative :
configurer SUPERVISION_TRACEABILITY_URL, SUPERVISION_TRACEABILITY_KEY,
SUPERVISION_TRACEABILITY_ENVIRONMENT et SUPERVISION_TRACEABILITY_TARGETS
dans le fichier dédié .env.traceabilite de Projets (modèle env.traceabilite.example,
injecté uniquement dans synchro par l'override), et SUPERVISION_TRACEABILITY_KEY, SUPERVISION_TRACEABILITY_MODULES et
SUPERVISION_TRACEABILITY_ENVIRONMENT dans Supervision. En réseau Docker, superposer docker-compose.traceabilite.yml
au compose Projets de l'environnement, sur le maillage déjà existant. Le
worker seul rejoint le réseau partagé ; URL http://supervision-api:8000
sur le réseau de confiance ou HTTPS. Aucun suivi de redirection.

Les cibles sont explicitement associées au dépôt entier, au module compose
et aux services applicatifs attendus ; ne jamais comparer les images des
bases ou de tiers au SHA du dépôt. Toutes les répliques sélectionnées doivent
être observées récemment et avoir un SHA complet. Comparaison à la révision
du catalogue : correspond, autre révision (y compris rollback), mixte,
inconnu, périmé, indisponible. La collecte ne modifie pas la maturité métier :
un label OCI n'est pas une attestation et une révision en cours d'exécution
ne prouve pas la disponibilité des fonctionnalités. Le champ
availability reste unverified. La validation fonctionnelle et la preuve
d'environnement restent un chantier distinct. Le mapping des sous-critères
a été étendu de quatre à neuf. Les deux derniers sous-critères couvrent la
persistance et le rejeu webhook/synchronisation, ainsi que le filtrage des refs
Git (nom de branche complet, tags exclus). Ils ne démontrent pas la couverture
exhaustive de tous les événements GitHub.

Les contrôles d'architecture recensent exclusivement le couple fichier
`cfao-projets/docker-compose.traceabilite.yml` / service `synchro` parmi les
appelants optionnels du maillage. Le rôle synthétique
`service_projets_traceability` n'est jamais délivré par Keycloak : il est
limité à la politique de lecture de révision, après authentification du PEP.
La CI refuse ce rôle hors de cette politique et refuse un worker homonyme
sur le maillage dans un autre fichier. Aucun droit métier n'est ajouté au realm.

L'environnement est désormais déclaré par le fournisseur dans le document v2.
Le champ obligatoire et le numéro de réponse constituent une rupture du v1 :
déployer les deux images ensemble avant activation ; ne pas activer un couple
v1/v2. Le garde JSON Schema exige une hausse de MAJOR pour toute modification
structurelle dont la compatibilité n'est pas démontrée.
Le client rejette une réponse dont l'environnement est absent ou différent
de celui configuré. Une valeur vide côté Supervision interdit l'accès machine;
les utilisateurs humains autorisés continuent à consulter l'observation.
Ce contrôle identifie la configuration du fournisseur, pas une attestation
cryptographique de la machine. Ne pas partager les clés entre environnements.

Le smoke automatisé `Project traceability integration` démarre deux images
API et le PDP Cerbos réel dans un réseau Compose isolé, avec une base Postgres
jetable. Les observations OCI sont synthétiques : le test qualifie le transport,
l'autorisation et l'interprétation, pas l'état réel du serveur.

## Recette opérateur : préflight en lecture seule

Avant d'activer le dépôt, suivre le [runbook de recette](recette-supervision.md).
La commande `verifier_traceabilite_supervision` réutilise le lecteur de production,
compare le périmètre à celui fourni indépendamment par l'opérateur, refuse les
écarts et ne touche ni l'observation stockée ni les transitions de maturité.


## C05 — Journal des décisions métier (pilote)

API interne `/pj-donnees/projets/{projet}/traceabilite/{depot}/decisions` :
GET par fonctionnalite et revision (pagination avant), POST avec fonctionnalite,
revision (SHA complet), decision (approuvee/revoquee), motif, request_id UUID
unique par dépôt et precedent (id du dernier événement de cette cible ou null).
Le principal authentifié et l'instant serveur sont inscrits, jamais fournis par
le client. Cerbos exige projet:read et projet:decide_traceability ; le pilote est
limité au rôle superadmin, en attendant ratification des rôles métier habilités.
L'approbation vise une fonctionnalité du catalogue observé récemment au SHA
exact ; elle ne prouve ni qualification complète, ni disponibilité. Une
révocation est possible même après changement de révision ou désactivation.
Le journal append-only survit à la purge du cache ; après suppression du dépôt,
les événements détachés sont conservés en base (pas de consultation par cette
route). Rejeu identique sans effet, conflit si request_id réutilisé autrement
ou si le prédécesseur a changé. Aucune modification de la maturité automatique.
Dans l'onglet Suivi des fonctionnalités, le droit Cerbos calculé par le
détail du projet conditionne l'accès au panneau Décisions métier ; l'API
réévalue les droits à chaque appel. Le panneau distingue les SHA, permet de
consulter une révision antérieure d'une fonctionnalité toujours au catalogue
et de révoquer son approbation. En cas d'envoi incertain, il conserve le
même corps de requête tant que le panneau est monté. Après fermeture,
relire les décisions avant toute nouvelle action. Les fonctionnalités
retirées et dépôts désactivés restent traitables par l'API autorisée.
Circuit métier final et recette sur environnement réel restent à qualifier.
