# cfao-cms

Module CMS des articles : admin Wagtail + API publique en lecture seule (voir ADR 0003, `docs/adr/0003-module-cms-wagtail-headless.md`).

Lot 1 : squelette (modèles ArticleIndexPage / ArticlePage, `/health`, stockage Azure Blob, image non-root).

## Local

```
docker compose up -d --build      # API sur 127.0.0.1:8100, migrate idempotent
curl 127.0.0.1:8100/health
docker compose --profile test run --rm tests   # Postgres + Azurite
docker compose down -v
```

Mots de passe du compose = valeurs de test. En prod ils viennent du `.env`.

Sous Git Bash : `export MSYS_NO_PATHCONV=1 COMPOSE_BAKE=false`. Si `compose build` échoue (bake), utiliser `docker build [--build-arg AVEC_TESTS=1] -t <image> api`.

Build : `docker compose build` passe par bake, qui échoue sur ce poste. Ce n'est pas un défaut du module : le contournement est `COMPOSE_BAKE=false`, ou un `docker build` direct (ci-dessus).

## Identité et droits (lot 2)

- Connexion à l'admin : Keycloak, realm `cfao`, client public `cfao-cms`, code d'autorisation + PKCE S256. `/cms-admin/login/` redirige vers Keycloak : le login Wagtail local n'existe plus.
- Aucun mot de passe local : le seul backend est `cms.backends.OidcBackend`. Un superuser Django, même créé par `createsuperuser`, est refusé à chaque requête.
- Les droits viennent de Cerbos (`cms_admin`, `cms_article`, `cms_media`) et non du jeton. Les groupes Wagtail `CMS Redacteurs` / `CMS Publieurs` sont recalculés à chaque connexion et toutes les 5 min.
- Rôles : `content_editor` (rédiger, soumettre) et `content_publisher` (publier, dépublier, supprimer).
- Session : 8 h au plus, 30 min d'inactivité. Quand Keycloak refuse le renouvellement ou qu'un rôle a été retiré, la session est fermée. Quand Cerbos est en panne, l'admin répond 503 sans fermer la session.
- Variables : `CMS_OIDC_ISSUER` (URL vue par le navigateur), `CMS_OIDC_INTERNAL_BASE` (appels serveur), `CMS_OIDC_CLIENT_ID`, `CERBOS_HTTP`. Par défaut, elles visent la recette 8088 et le Cerbos du poste.

## API publique et aperçu (lot 3)

- `GET /api/v1/cms/articles?lang=fr|en|pt` et `GET /api/v1/cms/articles/<slug>` : seuls les articles en ligne et publics sortent, au format des JSON du front (`frontend/src/data/articles/_schema.json`). Cache `public, max-age=60`.
- Traduction absente ou en brouillon : le français est servi avec `fallback: true`, sous le slug français.
- Contrat : [api/contrat/articles.v1.json](api/contrat/articles.v1.json), vérifié par les tests.
- Aperçu : bouton « Aperçu sur le site » dans l'admin, jeton signé valable 15 min (`CMS_APERCU_TTL_S`) pour une révision. Réponse `no-store` + `noindex`, 410 quand le jeton a expiré, 403 quand il est faux.
- Toute écriture répond 405. L'API ne lit jamais la session.
- Variables : `CMS_SITE_PUBLIC_URL`, `CMS_APERCU_FRONT_URL`.

## Médias

- Images : réécrites à l'envoi. L'orientation est appliquée, les métadonnées EXIF, GPS, XMP et ICC sont retirées. Le GIF n'est pas réécrit.
- Documents : PDF ou MP4 seulement, vérifiés par leur contenu (signature `%PDF-` ou `ftyp`), pas par leur extension.
- Tout fichier est stocké sous un nom aléatoire de 128 bits. Le nom d'origine n'est jamais stocké ni servi.
- **Limite de sécurité acceptée** : en prod, `cms-web` (nginx) sert `/cms-medias/` depuis le volume, en lecture seule, sans listing et sans vérifier la publication.
  - Le média d'un brouillon n'est donc protégé que par son nom aléatoire.
  - Ne pas envoyer de média confidentiel.
  - Évolution prévue : une vue Django signée, avec le passage sur Azure.

## Production

- Plan, retour arrière et preuves : [DEPLOIEMENT_PROD.md](DEPLOIEMENT_PROD.md).
- Compose : [docker-compose.prod.yml](docker-compose.prod.yml). Modèle d'environnement : [env.prod.example](env.prod.example).
- Réglages : `config.settings.prod`. Chemins préfixés `/cms-admin/`, `/cms-static/`, `/cms-medias/`, `/cms-documents/` et `/api/v1/cms/`.
- L'URI de retour OIDC suit l'hôte de la requête (zrok, IP du LAN), filtré par `CMS_ALLOWED_HOSTS`. Seules les URI déclarées sur le client Keycloak passent.

## Hors lot 3

Antivirus sur les envois : lot suivant.
