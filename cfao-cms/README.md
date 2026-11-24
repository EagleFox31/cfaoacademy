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

## Hors lot 1

SSO Keycloak et Cerbos, retrait EXIF, antivirus : lots suivants. L'admin est en login Wagtail local pour l'instant.
