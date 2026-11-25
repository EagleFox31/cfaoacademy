# Changelog

## [Non publié]
- Lot 3, API publique en lecture seule : liste et détail des articles en ligne au format du front, repli sur le français, contrat JSON `articles.v1`, cache public court, 405 sur toute écriture.
- Aperçu signé des brouillons (15 min, une révision), jamais en cache ; bouton « Aperçu sur le site » dans l'admin.
- Migration `cms.0002` : champs `marque` et `tonalite` sur ArticlePage.
- Lot 2, identité et droits : connexion à l'admin par Keycloak (client public `cfao-cms`, PKCE S256), login Wagtail local et mots de passe locaux supprimés, superuser Django refusé.
- Droits décidés par Cerbos (`cms_admin`, `cms_article`, `cms_media`) ; groupes Wagtail `CMS Redacteurs` / `CMS Publieurs` recalculés à la connexion et toutes les 5 min.
- Session : 8 h au plus, 30 min d'inactivité, fermeture quand le compte est coupé dans Keycloak ou qu'un rôle est retiré, 503 quand le PDP est en panne.
- Squelette du module : Wagtail 7.4 LTS, Django 5.2, DRF 3.18, Postgres 16, stockage Azure Blob (Azurite en test).
- Migration initiale `cms.0001` (ArticleIndexPage, ArticlePage).
- Image non-root (uid 10001), compose local avec job `migrate` idempotent, port publié sur 127.0.0.1:8100 seulement.
