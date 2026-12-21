# ADR 0003 — Module CMS Wagtail à part, API publique en lecture seule

- **Statut** : accepté
- **Date** : 2026-11-24
- **Révise** : [architecture.md](../../architecture.md) (app 01, « Wagtail rendu server-side »)

## Contexte

`architecture.md` prévoyait un `cms` Wagtail à l'intérieur de `cfao-core`, servant lui-même les pages
publiques (`/`, `/blog`). Or la plateforme est faite de modules détachables (un dossier, une base,
une image versionnée) et le site public est une vue React. Un rendu serveur Wagtail dupliquerait
la mise en page et la sécurité du front, et lierait le déploiement du blog à celui du cœur.

## Décision

1. **Module à part `cfao-cms`**, avec son dossier, sa base PostgreSQL, son `docker-compose.yml`,
   son job `migrate` idempotent et son image versionnée. Il sort de `cfao-core`.
2. **Aucun rendu serveur des pages publiques.** Wagtail ne sert que l'admin (`/cms-admin`) et
   l'API. Le site public lit l'API.
3. **API publique en lecture seule** (`GET` uniquement, sans authentification) :
   `/api/v1/cms/articles` et `/api/v1/cms/articles/{slug}`, au format `normalize()`, avec la
   langue demandée (`fr`, `en`, `pt`). Si la traduction n'est pas publiée, l'API renvoie le
   français avec `fallback: true`. Les brouillons ne sont jamais exposés.
4. **Langues** : trois, traduction manuelle (pas de service de traduction automatique). Une copie
   `en`/`pt` est créée en brouillon « à traduire » ; la publication du français n'attend pas.
5. **Droits** : Cerbos est l'unique autorité. Rôles `content_editor` (rédige) et
   `content_publisher` (publie) ; un compte peut cumuler les deux. L'admin s'authentifie par le
   Keycloak de la plateforme (realm `cfao`), sans compte local.
6. **Médias** : images (pas de SVG, EXIF retiré à l'envoi), vidéos YouTube et fichiers hébergés ;
   stockage objet Azure. Antivirus décidé plus tard.
7. **SEO** : balises Open Graph (LinkedIn, WhatsApp) fournies par l'API, rendues par le front.
8. **Socle** : Django 5.2 LTS, via `template-service`, pour tout nouveau module.

## Conséquences

- `architecture.md` est mis à jour (app 01, décision front, endpoints).
- Le gateway route `/api/v1/cms` vers le module, sans authentification, en lecture seule ; l'admin
  passe par le SSO.
- Pas de prévisualisation Wagtail native des pages publiques : l'aperçu d'un brouillon passe par
  le front, avec un jeton d'aperçu (lot ultérieur).
- Le front public devient dépendant de l'API du `cms` ; le repli `fallback` évite une page vide.
