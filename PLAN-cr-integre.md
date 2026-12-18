# Plan : comptes rendus en mode intégré (levier 1, 20/11)

Chemins relatifs à `cfao-comptes-rendus/` (worktree `../cfaoacademy-crcopie`), sauf mention.

## Diagnostic

- L'API est prête. `KeycloakJWTAuthentication` (`api/config/settings/base.py:162-175`) attend un `Authorization: Bearer` injecté par oauth2-proxy (`api/core/auth/oidc.py:3`). `Connexion` renvoie 401 avec `redirection` (`api/comptes_rendus/views.py:150`).
- Ce qui manque : oauth2-proxy, son client Keycloak, les routes `/cr/oauth2/*` (`gateway/nginx.conf`) et les variables OIDC dans le compose de prod.
- Rôles : ils viennent de core `/api/v1/core/me` (`api/core/auth/identity.py:66-91`). Le jeton doit donc porter les audiences `cfao-cr-api` ET `cfao-core-api`. Si core ne répond pas, `roles=[]` et tout répond 403. Les politiques du CR connaissent `trainer`, `ki`, `pic` et `superadmin` ; `training_coordinator` n'y a aucun droit.
- Identités : `owner` = id du profil local (`api/comptes_rendus/models.py:12,31,44,57,73`). `keycloak/migration/migrer_comptes.py:80,131` garde `id` = id du profil, donc `sub` = ancien id, **à prouver** sur la prod (les comptes viennent-ils bien du `profils-locaux.json` de prod ?).
- Front : `web/src/lib/auth.jsx:9-46` remplit `cfao_mock_user` depuis `/cr-donnees/session`, ce qui marche une fois la session OIDC ouverte. Trois manques :
  - l'écran de connexion (`web/src/pages/Connexion.jsx:92`) ;
  - la déconnexion, qui ignore `redirection` (`auth.jsx:69`) ;
  - le 401 pendant la synchronisation, qui ne dit rien.
- Session : le realm est déjà à 900 s pour le jeton, 1800 s d'inactivité, 28800 s au maximum, `rememberMe: false` (`keycloak/config/cfao-realm.yaml:18-24`).
- Choix : oauth2-proxy (BFF, cookie httpOnly) dans la passerelle CR plutôt que PKCE dans le navigateur. Les photos s'affichent par `<img src>` (`web/src/utils/photosService.js:58`), qui ne peut pas porter de jeton Bearer, et le front fait une douzaine de `fetch` avec cookie.

## Lots

1. **API**
   - `GET connexion` renvoie `{mode, redirection}`.
   - Garde de démarrage : `PLATFORM_CORE_URL`, `OIDC_CONNEXION` et `OIDC_DECONNEXION` deviennent obligatoires en mode intégré.
   - Middleware : une écriture sans `Origin` mais avec le cookie `_cfao_cr*` est refusée (403).
   - Nouvelle commande `verifier_identites --ids`, en lecture seule. Elle compte les lignes par `owner` et `Animation.formateur_id`, puis les compare aux ids Keycloak. Code de sortie 1 en cas d'écart.
   - Tests pytest :
     - JWT de test avec core `/me` simulé : 200, filtré par `sub` ;
     - core en panne : 403 ;
     - cookie sans `Origin` : 403.
2. **Front**
   - Connexion intégrée : un seul bouton « Se connecter », sans case « se souvenir », avec `rd` = chemin courant.
   - `logout` suit `redirection`.
   - 401 pendant la synchronisation : la copie locale est gardée, bandeau « Session expirée, se reconnecter », puis nouvelle synchronisation.
   - Tests vitest.
3. **Keycloak**
   - Client confidentiel `cfao-cr-web` dans `cfao-realm.yaml` (après la ligne 338) :
     - PKCE S256 ;
     - `secret` et `redirectUris` lus dans l'environnement ;
     - scopes `aud-cfao-cr-api` et `aud-cfao-core-api`, plus `profile`, `email`, `roles`, `cfao-scope`.
   - Variables avec `:?` dans `keycloak/compose.prod.yml:90-95`.
   - Nouvelle image avec un nouveau tag.
4. **Passerelle et compose**
   - `DEPLOYMENT_MODE: ${CR_DEPLOYMENT_MODE:-local}`.
   - Variables OIDC (`OIDC_AUDIENCE=cfao-cr-api`, `OIDC_CONNEXION=/cr/oauth2/start?rd=/cr/`, etc.).
   - On garde `COMPTES_LOCAUX` et `PROFILS_LOCAUX` pour le retour arrière et pour `planning.py:106`.
   - Service `oauth2-proxy` épinglé par digest. Options :
     - `keycloak-oidc` ;
     - `proxy-prefix=/cr/oauth2`, `cookie-path=/cr`, `cookie-name=_cfao_cr`, `cookie-expire=0`, `cookie-refresh=5m` ;
     - `set-authorization-header`, `skip-provider-button`, S256.
   - `nginx.conf` inclut `auth-${CR_DEPLOYMENT_MODE}.conf`, qui contient `auth_request` et transmet `Authorization`. Exceptions : `connexion`, `deconnexion`, `sante`, `maintenance`.
   - Le `Authorization` envoyé par le navigateur est effacé ; `proxy_buffer_size` passe à 16k.
   - Preuves :
     - `nginx -t` dans les 2 modes ;
     - sans cookie : 401, même avec un faux Bearer.
5. **Recette 8088** (verrou plus message à l'exploitant), Playwright avec un formateur migré :
   - un ancien brouillon réapparaît ;
   - une photo s'affiche ;
   - la déconnexion ramène à Keycloak ;
   - session révoquée : bandeau, brouillon intact puis resynchronisé ;
   - l'équipe technique voit tous les comptes rendus.
6. **Prod** (go de l'exploitant)
   - Sauvegardes : `pg_dump`, archive de `/donnees`, `.env.bak`.
   - Avant : `verifier_identites` avec les ids de kcadm. Un écart bloque la bascule.
   - Bascule : nouveaux tags, puis `CR_DEPLOYMENT_MODE=integrated`.
   - Après : mêmes comptes ; `session` contient bien `trainer` ; un ancien brouillon s'ouvre.

## Risques

- **Ids différents** : réaffectation idempotente de `owner` dans le job `migrate`, uniquement en cas d'écart.
- **E-mail** : oauth2-proxy refuse un compte sans e-mail vérifié. Solutions : `oidc-email-claim=preferred_username` avec `insecure-oidc-allow-unverified-email`, ou corriger les attributs dans Keycloak.
- **Cookies** : au-delà d'environ 6 Ko, relever `large_client_header_buffers` dans edge et dans la passerelle.
- **Core** : `/me` doit être joignable depuis `cr-api` sur `cfao-maillage`.
- **Écoute LAN** : le callback de `edge/templates/lan/cr.conf.template` doit figurer dans les `redirectUris`.
- **Keycloak** : le rejeu de `config` applique le fichier entier. Vérifier d'abord que la prod tourne sur ce même fichier.
- **Retour arrière** : `CR_DEPLOYMENT_MODE=local` avec l'ancien `CR_VERSION`. Aucune perte, car `owner` ne change pas et `comptes.sqlite3` est gardé.
- **Gestes de l'utilisateur** : remettre les mots de passe temporaires (`/srv/apps/cfao-identity/comptes-formateurs/mots-de-passe.txt`) et prévenir les formateurs que l'ancien identifiant du CR ne sert plus.

## Décisions de l'utilisateur (20/11, prises)

1. **Parcours** :
   - tout passe par edge, avec une seule connexion sur le portail ;
   - le formateur arrive sur son portail formateur ;
   - la carte « Comptes rendus » l'emmène dans ses comptes rendus, sans second écran de connexion.

   Conséquence : oauth2-proxy sous `/cr/` derrière edge, avec `skip-provider-button`. La session Keycloak ouverte par le portail donne le jeton sans rien redemander. La carte du portail pointe vers `/cr/` (même origine). Preuve en recette : portail, puis carte, puis liste des comptes rendus, sans formulaire.
2. **Rôles** :
   - l'utilisateur reste `superadmin` partout ;
   - Ibrahim est superadmin du CR seulement, et simple admin du reste.

   Conséquence : un rôle propre au CR (par exemple `cr_superadmin`), qui vaut les droits de `superadmin` dans les politiques CR. Il est attribué au compte d'Ibrahim dans le realm `cfao` ; son adresse reste hors du dépôt.
3. **Coordinateur** (`training_coordinator`) : lecture de tous les comptes rendus, sans écriture. Conséquence : règles Cerbos CR et tests de politique (`make policy-test`).

## Décisions de l'utilisateur (énoncé d'origine)

1. Connexion par oauth2-proxy (cookie, les photos marchent sans changement), ou PKCE comme needs (réécriture des appels du front et des photos) ?
2. Équipe technique : garder `superadmin` (qui vaut pour toute la plateforme) ou créer un rôle propre au CR (`cr_support`) ?
3. Le coordinateur (`training_coordinator`) doit-il accéder au CR ?
