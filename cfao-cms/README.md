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

## Hors lot 3

Retrait EXIF, antivirus : lots suivants.
