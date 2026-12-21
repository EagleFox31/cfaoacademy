# Changelog

## [Non publié]

## [0.1.1] - 2026-11-25
- Lot 4 : commande `importer_articles` (articles JSON du front vers le CMS), idempotente, couverture sans EXIF, vidéos MP4 vérifiées et stockées sous un nom aléatoire, liens YouTube en bloc vidéo.
- API : POST et autres écritures en 405 (plus de 403 CSRF), HEAD accepté comme GET, entités HTML décodées dans le texte brut.

## [0.1.0]
- Prod : `docker-compose.prod.yml` (cms-db, cms-migrate, cms-api, cms-web en nginx), `config.settings.prod`, `env.prod.example` sans aucune valeur de secret.
- Chemins préfixés `/cms-static/`, `/cms-medias/` et `/cms-documents/`.
- Médias : EXIF et GPS retirés des images, PDF et MP4 vérifiés par leur contenu, noms de fichiers aléatoires.
- Connexion : l'URI de retour OIDC suit l'hôte de la requête (plusieurs hôtes publics).
- Lot 3, API publique en lecture seule : liste et détail des articles en ligne au format du front, repli sur le français, contrat JSON `articles.v1`, cache public court, 405 sur toute écriture.
- Aperçu signé des brouillons (15 min, une révision), jamais en cache ; bouton « Aperçu sur le site » dans l'admin.
- Migration `cms.0002` : champs `marque` et `tonalite` sur ArticlePage.
- Lot 2, identité et droits : connexion à l'admin par Keycloak (client public `cfao-cms`, PKCE S256), login Wagtail local et mots de passe locaux supprimés, superuser Django refusé.
- Droits décidés par Cerbos (`cms_admin`, `cms_article`, `cms_media`) ; groupes Wagtail `CMS Redacteurs` / `CMS Publieurs` recalculés à la connexion et toutes les 5 min.
- Session : 8 h au plus, 30 min d'inactivité, fermeture quand le compte est coupé dans Keycloak ou qu'un rôle est retiré, 503 quand le PDP est en panne.
- Squelette du module : Wagtail 7.4 LTS, Django 5.2, DRF 3.18, Postgres 16, stockage Azure Blob (Azurite en test).
- Migration initiale `cms.0001` (ArticleIndexPage, ArticlePage).
- Image non-root (uid 10001), compose local avec job `migrate` idempotent, port publié sur 127.0.0.1:8100 seulement.
