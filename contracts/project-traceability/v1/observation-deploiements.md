# C06 — Observations de livraison GitHub (lecture seule)

`livraison_github` est un signal technique séparé de `deploiement`
(observation indépendante Supervision) et de la disponibilité fonctionnelle.

- Opt-in inactif par défaut : `GITHUB_TRACEABILITY_DEPLOYMENTS=true` dans
  `.env.traceabilite` du worker uniquement. Dépôt entier déclaré dans
  `SUPERVISION_TRACEABILITY_TARGETS` ; environnement explicite et exact
  `SUPERVISION_TRACEABILITY_ENVIRONMENT`. Le jeton de lecture GitHub existant
  doit disposer de l'accès en lecture aux deployments ; aucun nouveau secret.
- Pas de filtre de SHA : le dernier deployment **créé** de l'environnement,
  puis son dernier statut par date et id, sont sélectionnés après lecture
  bornée des pages (au plus dix pages de 100 objets par endpoint). Une liste
  tronquée, des données invalides, ambiguës, d'un autre environnement ou une
  erreur API ne laissent aucune ancienne réussite dans ce champ.
- Un nouveau deployment de SHA différent, notamment un rollback représenté
  par un nouveau deployment natif, produit `revision_correspond: false`.
  Le dernier statut `inactive/failure/error` ne se transforme jamais en succès.
  Pas de sélection opportuniste d'une ancienne réussite.
- Ce signal ne prouve pas une release intégrale du monorepo, ne permet pas de
  déduire le dernier état actif d'anciens deployments réactivés, ni de certifier
  quelles images tournent. Un statut `success` peut dater de plusieurs jours.
  `observed_at` est le début de la collecte, `signal.occurred_at` la date du statut.
  La fraîcheur et la révision observée par Supervision restent indépendantes.
- Un dépôt sans deployment natif (par exemple livraison manuelle) reste
  `aucun_deploiement` et une observation sans statut reste `aucun_statut`.
  Aucun statut natif n'est généré ni modifié par ce collecteur.

Le champ `availability` est **toujours** `unverified`, y compris pour un
deployment réussi et une révision concordante. L'observation ne modifie pas
la maturité des fonctionnalités. Il reste à produire des contrôles métier
réels, autorisés et liés au SHA/environnement, puis à authentifier leurs
preuves avant toute inférence de disponibilité. Aucune exécution sur la
production n'est incluse dans ce changement.
