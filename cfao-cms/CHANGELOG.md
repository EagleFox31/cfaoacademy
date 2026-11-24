# Changelog

## [Non publié]
- Squelette du module : Wagtail 7.4 LTS, Django 5.2, DRF 3.18, Postgres 16, stockage Azure Blob (Azurite en test).
- Migration initiale `cms.0001` (ArticleIndexPage, ArticlePage).
- Image non-root (uid 10001), compose local avec job `migrate` idempotent, port publié sur 127.0.0.1:8100 seulement.
