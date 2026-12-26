# Extension C04 — preuves Planning et Needs

Le fichier `qualification-map.json` constitue la source de vérité. Ce lot ajoute 17 sous-critères à la cartographie existante (9 → 26), répartis sur 9 fonctionnalités supplémentaires (4 → 13). Aucune fonctionnalité entière n'est déclarée qualifiée et aucun statut de disponibilité n'est inféré. Ne pas interpréter ces nombres comme un taux de couverture global.

## Périmètre retenu

| Story | Sous-critères observés | Ce qui reste à démontrer |
| --- | --- | --- |
| 05-5 | Projection du calendrier : lignes, bandes, dates, jours fériés ; conservation des couleurs et jours fériés lors de l'import. | Rendu du calendrier dans le navigateur, week-ends, export Excel, parcours complet. |
| 16-4 | Import catalogue : code commun à plusieurs marques, doublon signalé, marques nulles, alias tracés, rejet atomique d'une ligne fautive, en-têtes et modèle vierge compatibles ; préservation du catalogue ouvert au rejeu du seed. | Validation manuelle de tous les catalogues et familles en recette ; pas de qualification de chaque import réel. |
| 16-5 | Famille PENDING fermée et vide ; marque absente du catalogue signalée en attente, sans formation. | Bandeau et interdiction de saisie vérifiés côté navigateur/API d'écriture. |
| 16-11 | Création du résumé interne à la soumission, présence du lien profond et de la synthèse, sans fiche détaillée. | Livraison réelle, temporisation de 30 minutes et groupage. |
| 16-14 | Confirmation préparée à validation avec destinataire et CC, rien vers la filiale avant validation ; envoi approuvé avec CC et trace via backend mémoire. | Livraison SMTP réelle, parcours de validation complet. |
| 16-15 | Garde du catalogue contre les envois automatiques externes ; garde des destinataires et refus d'expédition sans approbation. | Démarrage de la stack déployée avec configuration fautive, périmètre des autres services. |
| 14-16 | Templates Needs : types/langues présents, refus explicite d'une traduction absente, seed versionné et idempotent. | Édition/prévisualisation et gestion des versions par l'administrateur ; autres produits et langues. |
| 16-24/25 | Référentiel Needs : quatre marques Stellantis distinctes, alias JAECCO résolu en JAECOO. | Harmonisation complète du site, des sources et des 15 fichiers cités dans le backlog. |

## Vérification et limites

Les tests sont réutilisés sans dépendance nouvelle (RAIDER : reuse-first). Les IDs JUnit et le nom de leurs artefacts ont été vérifiés contre l'inventaire produit par le [run push CI 51878725340](https://github.com/EagleFox31/cfaoacademy/actions/runs/51878725340) au SHA `0a32fea9661f9fc93957c6e6f0a8b3b71a1419bd` ; les jobs `needs` et `planning` y ont réussi. Cette vérification historique confirme les correspondances techniques du mapping, pas la qualification de la nouvelle révision. Seul l'inventaire CI du SHA exact de cette révision peut produire ses propres preuves ; si un test manque ou est sauté, le sous-critère reste à vérifier.

La procédure ne déploie rien et ne donne aucun accès à la production. Les résultats cités dans les documents antérieurs au présent lot représentent la cartographie historique, non un compteur à maintenir manuellement.
