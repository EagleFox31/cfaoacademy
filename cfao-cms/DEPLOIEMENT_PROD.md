# cfao-cms : plan de déploiement en production

À valider par manitou avant tout build. Rien n'est construit, poussé ni lancé sur le serveur avant ce go.

## 1. Ce qui part

| Élément | Valeur |
|---|---|
| Image | `antifragile237/cfao-cms-api:v0.1.0` (une seule image, tag neuf, verrou `build-cms` posé) |
| Projet compose | `cfao-cms` dans `/srv/apps/cfao-cms` (le compose et le `.env`, sans code source) |
| Base | Postgres 16 à part (`cms-db`, volume `cms-db-data`) : aucune base existante n'est touchée |
| Médias | Volume `cms-medias` sur le disque du serveur. Pas d'Azure : ce serait une dépense, l'utilisateur doit la confirmer |
| Entrée | `cms-web` (nginx:1.27-alpine) sur `127.0.0.1:8100`, la seule adresse ouverte, et elle passe par edge |

## 2. Services (`cfao-cms/docker-compose.prod.yml`)

- `cms-db` : postgres:16-alpine, 256m, healthcheck `pg_isready`, mot de passe `${CMS_DB_PASSWORD:?}`.
- `cms-migrate` : même image que l'API, `migrate --noinput` puis `collectstatic` ; ne fait rien si tout est à jour, n'écrase jamais (AGENTS.md §7). Si le job échoue, l'API ne démarre pas.
- `cms-api` : gunicorn, 2 workers, `--timeout 120` pour l'envoi des vidéos (≈ 95 Mo). 384m. Réseaux `default`, `cfao-maillage` (Cerbos) et `identite` (Keycloak interne). Aucun port publié.
- `cms-web` : nginx:alpine, 32m.
  - Sert `/cms-medias/` depuis le volume en lecture seule. Les requêtes Range marchent, donc on peut avancer dans les vidéos.
  - Renvoie le reste à `cms-api:8000`.
  - Accepte les envois jusqu'à 200 Mo, sur `/cms-admin/` seulement.

## 3. Réglages prod (`config/settings/prod.py`, à écrire)

- `DEBUG=False` et `SECURE_PROXY_SSL_HEADER`.
- Cookies `Secure`, `HttpOnly` et `SameSite=Lax`.
- `CSRF_TRUSTED_ORIGINS` et `ALLOWED_HOSTS` lus dans l'environnement.
- HSTS laissé à Caddy.
- Chemins préfixés pour ne rien heurter dans edge : `/cms-admin/`, `/cms-static/`, `/cms-medias/`, `/cms-documents/`, `/api/v1/cms/` (fait, testé).
- `WAGTAILDOCS_SERVE_METHOD="direct"` : les vidéos sortent par nginx, pas par Django.

## 4. `.env.prod.example` (noms seulement, aucune valeur de secret)

```
CMS_VERSION=v0.1.0
CMS_SECRET_KEY=            # openssl rand -base64 48, généré sur le serveur, .env en 600
CMS_DB_PASSWORD=           # openssl rand -hex 32 (entre tel quel dans DATABASE_URL)
CMS_ALLOWED_HOSTS=<hôtes publics>,cms-api
CMS_CSRF_TRUSTED_ORIGINS=https://<hôte public>
CMS_SITE_PUBLIC_URL=https://<hôte public>
CMS_APERCU_FRONT_URL=https://<hôte public>/actualites/apercu
CMS_OIDC_ISSUER=https://<hôte public>/auth/realms/cfao
CMS_OIDC_INTERNAL_BASE=http://keycloak:8080/auth/realms/cfao
CMS_OIDC_CLIENT_ID=cfao-cms
CERBOS_HTTP=http://cerbos:3592
CMS_STORAGE=filesystem
CMS_BIND=127.0.0.1
CMS_PORT=8100
```

## 5. Route edge (`edge/templates/portail/cms.conf.template`, edge 0.4.3)

- Branche `release/edge-v0.4.3-cms` (d64620d), partie du commit de prod d481d1b (edge 0.4.2), sans la vague `edge/lan-proxy-https`.
- Les `location` `/api/v1/cms/`, `/cms-admin/` et `~ ^/cms-(static|medias|documents)/` mènent à `http://${EDGE_CMS_UPSTREAM}`, incluses par l'écoute du portail seulement (`lan/portail.conf`) : jamais sur academy-server.
- Host transmis tel quel, port compris (Caddy `192.168.10.155:8446` → écoute portail 127.0.0.1:8087) : Django en tire l'URI de retour OIDC.
- `/tmp` d'edge est un tmpfs sous 64 Mo : `proxy_request_buffering off` sur l'admin (envoi de vidéos) et `proxy_max_temp_file_size 0` sur les fichiers (lecture des MP4).
- `25-modules-actifs.sh` retire la route quand `EDGE_CMS_UPSTREAM` est vide, comme pour les autres modules.
- `EDGE_CMS_UPSTREAM: ${EDGE_CMS_UPSTREAM:-}` est ajouté dans `edge/compose.prod.yml` et dans `.env.prod.example`.
- Tests : `edge/tests/test_edge_config.py` vérifie la route présente, la route absente quand la variable est vide, et `nginx -t`.
- Effet sur la prod : edge est recréé une fois, après un `nginx -t` vert. Les autres modules subissent quelques secondes de coupure.

## 6. Keycloak (ajout pur)

1. On sauvegarde d'abord le realm `cfao` par une export partielle, avec clients et rôles. Le fichier va en 600 sur le serveur, hors dépôt.
2. On ajoute par `kcadm`, sans réimporter le realm :
   - le rôle realm `content_publisher` s'il manque ;
   - le client public `cfao-cms` (PKCE S256, flux standard seul, `redirectUris=https://<hôte>/cms-admin/oidc/callback/`).
3. Rien d'autre n'est modifié.
4. Les rôles `content_editor` et `content_publisher` sont donnés à jakaa-ext@cfao.com par manitou. Le superadmin reste sans accès CMS : séparation des tâches.

## 7. Ordre d'exécution le jour J

1. Go de manitou. On pose le verrou.
2. Build et push de l'image. On relève son digest.
3. Sur le serveur : `docker compose pull`, puis `up -d`, puis `logs cms-migrate`. Ensuite `curl 127.0.0.1:8100/health`.
4. Keycloak : sauvegarde, puis ajout du client.
5. Edge : `EDGE_CMS_UPSTREAM=127.0.0.1:8100`, puis `nginx -t`, puis on recrée edge.
6. Lot 4 : import des 3 articles vidéo, EXIF retiré des images, publication.
7. Preuves d'après (§9). On lève le verrou.

## 8. Retour arrière

- Edge (moins de 30 s, image v0.4.2 gardée en local) : dans `/srv/apps/cfao-edge`, remettre `.env.bak.<date>` et `compose.prod.yml.bak.<date>` (copiés juste avant la bascule), puis `docker compose --env-file .env -f compose.prod.yml up -d edge`. Le script de l'étape 2 le fait seul si une preuve d'après diffère de l'avant (routes hors cms) ou si l'API cms ne rend pas `{"count"`.
- Route seule : on vide `EDGE_CMS_UPSTREAM` et on recrée edge. `/cms-admin/` et l'API ne répondent plus, et rien d'autre ne bouge.
- Module : `docker compose -p cfao-cms down`, sans `-v`. Base et médias sont gardés.
- Keycloak : `kc_cms_prod.py retour` supprime seulement ce que `appliquer` a créé (client `cfao-cms`, rôle `content_publisher`), noté dans `~/backups/keycloak/cfao-cms-ajouts.json`. État d'avant : `~/backups/keycloak/cfao-partiel-avant-cms-<date>.json` (600, sans secret).
- Image : on remet le tag précédent. Pour la v0.1.0, il n'y en a pas : le retour arrière consiste à couper.

## 9. Preuves

- Avant :
  - `docker ps` et `docker stats --no-stream` ;
  - `nginx -T | grep location` sur edge ;
  - les sondes de supervision vertes.
- Après :
  - `/health` répond 200 ;
  - `/api/v1/cms/articles` renvoie le JSON au contrat avec `count=3` ;
  - `/cms-admin/` redirige vers Keycloak, et le titre de la page de connexion est vérifié, pas seulement le code 200 ;
  - un brouillon donne 404 en public ;
  - les mêmes sondes restent vertes ;
  - `docker stats` sur les quatre conteneurs cms.

## 10. Décisions de manitou (25/11)

1. `/actualites` lira l'API. La liste fusionne les articles du CMS et les JSON pas encore migrés, sans doublon, avec un état vide propre.
   - Ce code part dans l'image portail v0.2.15 : pas de build dédié.
   - Il est codé dans un worktree à part, coordonné avec la session portails.
2. Médias publics par URL, acceptés pour le publié, à ces conditions :
   - noms aléatoires ;
   - `autoindex off` ;
   - nginx en lecture seule sur le volume.
   Le média d'un brouillon n'est donc protégé que par son nom aléatoire (limite écrite dans le README). La vue Django signée viendra avec Azure.
3. Hôte public : `academy-portail.shares.zrok.io`, avec l'admin sous `/cms-admin/`. Deux URI de retour Keycloak : l'hôte zrok du portail et l'IP Caddy du LAN (`https://192.168.10.155:8446`, Caddy vers l'écoute portail d'edge 127.0.0.1:8087).
4. Étapes :
   - Étape 1 : image et stack sur `127.0.0.1:8100` seulement, sans edge ni Keycloak.
   - Étape 2 : edge et Keycloak, sur un nouveau GO avec la version d'edge en prod, son commit source, le diff minimal de la route, la sauvegarde du realm et `nginx -t`.
   - Étape 3 : manitou pose les rôles.

## Dette notée (ne pas toucher maintenant)

- `technical_expert` est hors du catalogue de cfao-core.
- `admin_referentiel` et `lecteur_cr` sont absents du realm.
