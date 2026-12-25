# Recette du raccordement Projets–Supervision

Objectif : confirmer, dans l'environnement de recette autorisé, que les
services prévus exposent une observation récente de la révision attendue.
Ce document n'est pas un procès-verbal de recette exécutée.

## 1. Préparer la release, sans modifier la production

- Relever le SHA complet de la release effectivement construite ; vérifier
  sa CI et les digests des images. Utiliser un SHA explicite, pas un tag mutable
  ni le HEAD actuel s'il diffère de la release.
- Confirmer les images Projets et Supervision compatibles avec le contrat
  `supervision-revision-observation@2.0.0`. La commande
  `contracts/can_i_deploy.py` permet de contrôler les labels selon la procédure
  habituelle du dépôt. Un label n'est pas une attestation.
- Identifier le dépôt entier existant dans Projets (ID), les modules Compose,
  les services applicatifs de la release et leurs répliques attendues. Exclure
  les bases, proxies et images de tiers. Ne pas supposer que tous les modules
  du monorepo exécutent la même révision.
- Vérifier que le collecteur Supervision lit ces modules par son proxy Docker
  existant, que le PDP de recette charge la politique
  `supervision_revision_observation` et que les horloges sont synchronisées.
- Déployer les deux images compatibles selon la procédure de recette existante,
  avec leurs migrations habituelles et avec la collecte Projets encore désactivée.
  Ne pas utiliser un tag de production existant ou changer son contenu.

## 2. Configurer le périmètre

Générer une clé dédiée aléatoire hors dépôt, distincte pour chaque environnement,
et la transmettre par le mécanisme de secrets autorisé. Ne pas la passer en
argument, l'afficher, joindre un `.env` à une issue ou utiliser une clé de prod
en recette. Dans Supervision : `SUPERVISION_TRACEABILITY_KEY`,
`SUPERVISION_TRACEABILITY_ENVIRONMENT` et `SUPERVISION_TRACEABILITY_MODULES`.
Seule l'API reçoit la clé. Vérifier le nom d'hôte autorisé et la liste blanche.

Dans Projets, copier le modèle `cfao-projets/env.traceabilite.example` vers
`.env.traceabilite` dans le dossier des composes, limiter les permissions du
fichier à l'opérateur du serveur, renseigner les quatre variables.
Retirer ces variables d'un éventuel `.env` commun : le fichier dédié n'est
injecté que dans le worker par `docker-compose.traceabilite.yml`.
Le maillage doit exister ; ne pas exposer de nouveau port ni de socket Docker.

## 3. Préflight, sans lancer la boucle de synchronisation

Depuis le dossier de la pile **de recette** (base et API déjà démarrées) :

```sh
docker compose -f docker-compose.yml -f docker-compose.traceabilite.yml \
  run --rm --no-deps synchro python manage.py verifier_traceabilite_supervision \
  --depot ID_DEPOT --revision SHA_COMPLET_RELEASE --environnement recette \
  --cible MODULE=SERVICE
```

Adapter le nom du compose de base au déploiement réel (ne pas utiliser un
compose de développement sur une instance de production). Remplacer tous
les paramètres par les valeurs du plan de release ; répéter `--cible` pour
chaque module attendu, séparer plusieurs services d'un module par des virgules.
L'inventaire attendu est indépendant des cibles configurées. La commande
échoue avant appel HTTP si la configuration ne correspond pas exactement.
Elle effectue des lectures uniquement, sans activer le dépôt, écrire le cache,
modifier la maturité ou lancer les synchronisations existantes.

Critère : code retour 0, `revision_confirmee: true`, chaque module
`correspond` et `runtime_ok: true`. Tout état inconnu, indisponible,
périmé, mixte, différent ou non sain bloque la recette. Le JSON contient des
SHA, dates et noms techniques, sans clé ; conserver dans l'espace interne
d'exploitation, avec le SHA/digest de release et la date.

Vérifier séparément le nombre réel de répliques attendu au regard du compose :
la comparaison évalue toutes les répliques observées, mais ne prouve pas
qu'une réplique jamais remontée existe. Le champ `availability: unverified`
reste inchangé : des tests fonctionnels sur les parcours métier sont nécessaires.

## 4. Adoption contrôlée et retour arrière

Seulement après validation par l'opérateur : activer la collecte pour un seul
dépôt entier avec la commande existante `configurer_traceabilite --depot ID
--activer --catalogue-academy`, puis relancer le worker avec le même override.
Vérifier la projection stockée, la fraîcheur et l'onglet Suivi des fonctionnalités
avec un compte autorisé. Ne pas publier les corps d'issues ou de commits.

Si l'observation devient incohérente : retirer le raccordement du worker
(recréer le worker sans override avec la clé absente du fichier commun), fermer
l'accès machine côté Supervision en retirant la clé/liste et confirmer que le
worker habituel continue à fonctionner. Ne pas supprimer les volumes ni purger
l'historique pour une panne du raccordement. La désactivation du dépôt par
`configurer_traceabilite --desactiver` purge volontairement son cache et ses
transitions : opération distincte, à décider explicitement.

## 5. PV de recette à renseigner après exécution

- Environnement et opérateur :
- SHA de release et digests des images reposées :
- Modules / services / répliques attendus :
- Date du préflight et résultat :
- Vérification des droits / parcours fonctionnels :
- Décision d'activation ou blocage :
