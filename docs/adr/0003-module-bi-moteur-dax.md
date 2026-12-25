# ADR 0003 — Module BI avec moteur de formules compatible DAX

- **Statut** : proposé
- **Date** : 2026-12-07
- **Suit le patron de** : [ADR 0002](0002-module-comptes-rendus-detachable.md) (module détachable)

## Contexte

L'équipe veut un outil d'analyse au niveau de Power BI Premium (modèle de données, mesures,
rapports à glisser-déposer, sécurité par ligne, abonnements, exports), intégré à la plateforme
CFAO Academy plutôt qu'acheté et administré à part. Les utilisateurs cibles connaissent ou
apprendront DAX : la compatibilité du langage de formules est donc une exigence, pas un confort.

Il n'existe pas de moteur DAX open source mûr. Recherche faite le 2026-12-07 (`gh search repos`) :
les projets trouvés ont moins de 10 étoiles ; le plus avancé (`daxrs/dax-rs`) est sous AGPL-3.0.

## Décision

1. **Un module autonome `cfao-bi/`**, sur le patron de l'ADR 0002 : interface (`web/`),
   service (`api/`), moteur (`engine/`), règles Cerbos et passerelle nginx, avec son propre
   `docker-compose.yml`. En mode `integrated`, il s'appuie sur le Keycloak de la plateforme ;
   jamais de realm dédié.

2. **Deux moteurs séparés, comme dans l'architecture tabulaire** :
   - **moteur de stockage : DuckDB** (MIT) — base en colonnes, compressée, vectorisée ;
   - **moteur de formules : maison, en Python** — il évalue les formules et émet du SQL vers
     DuckDB. Python car c'est la pile de `cfao-core` (Django/DRF), le runtime ANTLR4 et l'API
     DuckDB y sont mûrs, et le calcul lourd reste dans DuckDB.

3. **Un modèle tabulaire déclaratif et versionné** (tables, colonnes, relations 1-N avec sens
   de filtrage, mesures, hiérarchies), stocké en fichiers texte et validé par schéma.

4. **Sémantique à reproduire** (le cœur du travail) :
   contexte de filtre par cellule ; propagation des filtres par les relations ; contexte de
   ligne et itérateurs (`SUMX`, `FILTER`, `ADDCOLUMNS`) ; `CALCULATE` / `CALCULATETABLE`
   (ajout, remplacement, suppression de filtres, `ALL*`, `KEEPFILTERS`, `REMOVEFILTERS`) ;
   transition de contexte ; totaux recalculés dans leur propre contexte ; time intelligence sur
   une table de dates marquée.

5. **Périmètre v1 : une soixantaine de fonctions** (agrégats, `CALCULATE`, filtres, logiques,
   texte et dates courants, `DIVIDE`, `SWITCH`, `VAR`/`RETURN`, time intelligence usuelle).
   Hors v1 : filtrage bidirectionnel, groupes de calcul, tables calculées, `USERELATIONSHIP`.
   Une fonction non prise en charge renvoie une erreur explicite, jamais un résultat approché.

6. **Parseur : Adapt.** Évaluer d'abord la grammaire ANTLR4 sous MIT de
   `jadewang-db/xmla-server-dax` (sinon le parseur tree-sitter MIT de
   `buchochelliq-labs/intentumdiff-dax-parser`) ; conserver l'attribution de licence.

7. **Sécurité** : Keycloak authentifie ; Cerbos produit le périmètre (filiale, agence, marque)
   qui devient un **filtre de sécurité appliqué avant l'évaluation** et qu'aucune fonction
   (`ALL`, `REMOVEFILTERS`) ne peut retirer.

8. **Interface** (React/Vite, comme le portail) : Apache ECharts (visuels), react-grid-layout
   (page de rapport), Perspective (matrice et tableau croisé), barre de formules avec
   coloration et complétion. Ingestion des sources externes : dlt (Apache-2.0), en réutilisant
   le [patron d'import tabulaire](../PATRON_IMPORT_TABULAIRE.md).

9. **Exactitude prouvée par des résultats de référence** : jeux de données communs, mesures
   évaluées dans Power BI Desktop (export fourni par l'équipe), comparées automatiquement à
   notre moteur en CI. Une fonction n'est déclarée prise en charge que si ses cas de référence
   passent.

## Options écartées

| Option | Raison |
|---|---|
| Cube + « DAX léger » traduit en mesures Cube | Plus rapide (~3 mois), mais pas de vraie sémantique DAX ; choix de l'équipe : compatibilité réelle |
| `dax-rs` (moteur DAX Rust) | AGPL-3.0 : obligations de publication incompatibles avec un module interne modifié |
| DataEase | GPL-3.0 modifiée : logo et copyright non retirables, donc pas de module natif |
| Lightdash | Fonctions avancées sous licence propriétaire (`ee/`) |
| Apache Superset | Éditeur jugé trop éloigné de l'expérience Power BI |
| Licences Power BI | Reste l'option la moins chère si la DSI les détient déjà ; à confirmer avant de lancer le chantier |

## Conséquences

- **Coût** : cœur du moteur ~2 à 3 mois ; v1 complète du module ~5 mois.
- **Propriété intellectuelle** : reproduction du comportement documenté publiquement ; aucun
  code ni texte de documentation Microsoft repris ; présenté comme « formules compatibles
  DAX », sans la marque. Validation par le service juridique CFAO avant diffusion interne.
- **Exploitation** : vérifier la RAM libre de `academy-server` (`free -m`) et plafonner chaque
  conteneur (`mem_limit`) avant déploiement.
- **Risque principal** : écarts subtils de sémantique. Prévention : point 9, et toute anomalie
  trouvée devient un cas de référence permanent.

## Phasage

1. **Moteur, 8 à 12 semaines** : modèle tabulaire, parseur, contextes, `CALCULATE`, relations,
   60 fonctions, banc de comparaison avec Power BI.
2. **Éditeur de rapports, 4 à 6 semaines** : page à glisser-déposer, visuels, segments,
   filtrage croisé, sauvegarde et partage.
3. **Fonctions premium, 4 à 6 semaines** : RLS Cerbos, exports, abonnements et alertes
   (`cfao-academy-mail`), actualisation planifiée, ingestion dlt.
4. **Ensuite** : assistant en langage naturel, versions et environnements, mise en page mobile.
