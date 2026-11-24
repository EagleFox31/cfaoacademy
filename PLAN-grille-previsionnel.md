# Plan — dates et formateurs du Devis lus dans la grille « Plannings formateurs » (architecte, 23/11)

Non commité. Session cfao-planning. Grille 2027 V3 copiée dans le scratchpad `…\b865a8ad-…\scratchpad\cal\v3.xlsx` (scripts `peek.py`, `bands.py`).

## Constat
- `imports/calendar_grid.py` ne crée jamais de `Session` ; la feuille Data est une vieille liste 2025 non chargée : 0 `Session` 2027 en prod.
- Grille : feuilles « Calendrier-MOBILITY » / « Calendrier-EQUIPMENT » ; col A mois, B marque(s), C formateur, D.. jours 1..31 ; 3 lignes par formateur et par mois. Bande = cellule fusionnée ~5 jours.
  - `FFFFC000` = filiale, texte « TS07-G3 - TOYOTA- SENEGAL », « TS03-G3-Tchad », « HI08 - HINO - Burkina Faso », « LVL17 - RDC Kinshasa » (155 bandes).
  - `FFFFFF00` = Academy de Douala, texte = code seul (« SNM01 », « TS01A-G4 - DESAUTEL ») (65 bandes).
  - Ligne du dessous (`FFFFFF99` ou thème) = intitulé.

## Décision
Modèle léger `GridBand` (copie brute de la grille) + rapprochement CALCULÉ à la lecture. Ni `Session` (fausserait plan_match / réalisé), ni écriture dans `PlannedSession` (date dans `planned_session_identity`, clé 2026 gelée).

## Étapes
1. `planning/models.py` (après `ReviewItem`) + migration `0016_grid_band.py` : `GridBand(UUIDModel, TimeStampedModel)` : year, pole, sheet, cell, start_date, end_date, text, title, fill_key, section (col B normalisée : marque, AUTRE, FORMATIONS REPORTEES/ANNULEES/CONSTRUCTEUR), brands_raw, trainer_raw, fingerprint unique (64), import_log FK SET_NULL ; index (year, pole). Rien de résolu stocké (rétroactif).
2. `planning/imports/forecast_grid.py` : `ForecastGridImporter(TabularImporter)`, kind `forecast_grid`, param year. Réutiliser `fill_key`, `CalendarGridImporter._header_row`, `_months` ; recopier la boucle de spans (calendar_grid l.169-197) sans toucher l'existant. Bandes FFC000/FFFF00 seulement (`SITE_BY_FILL`, aligné sur seed_referential.py:125-126). Titre = span de row+1 même début, couleur non-site (thème accepté). Formateur/section = ligne la plus proche ≤ row, même mois, col B ou C non vide (pas `_trainer` l.262-270 : bug « Autre » sur Reportées/Annulées). A1 « … - 2027 » ≠ year → fatal YEAR_MISMATCH. MOBILITY/MOTORS → MOTORS. Empreinte sha256(year|pole|sheet|cell|start|end|norm_compact(text)|norm_key(trainer_raw)). write : get_or_create par empreinte, puis suppression des bandes (year, pole) absentes SEULEMENT si lot non fatal et non vide ; rapport created/removed/kept + `unmatched`.
3. `management/commands/load_workbooks.py` l.88-89 : ajouter `("forecast_grid", fichier, {"year"})` après calendar_grid ; l.95-100 brancher l'importeur. Couvre 2026 + 2027. Option : views.py:593 (dépôt manuel).
4. `planning/services/forecast_schedule.py` (sans écriture) :
   - `parse_band(text, known_codes)` → (codes, level, segments, location_raw) : code = plus long k connu (t == k ou t commence par k + « - , ( ») ; sinon unique k commençant par `X-` (TS07 → TS07-G3) ; sinon heuristique `^([A-Z0-9]+(?:-(G\d|N\d|BRONZE|SILVER|GOLD))?)` code_known=False ; « SNM01, 02, 03 » → SNM02, SNM03 ; parenthèses / « Grpe n » / « Kinshasa » → location_raw.
   - Pays (filiale) : `Resolver.country` par segment « - » puis par mot, exact/alias seulement. Marque : `Resolver.brand`, pour départager. Formateur : `Resolver.trainer`, sinon nom brut.
   - `schedule_for_key(key) -> {planned_session_id: [Slot(start, end, trainers, location, site, cells)]}` ; known_codes = catalogue copie needs ∪ code_norm de la clé ∪ NeedsModuleLine ; exclure sections REPORTEES/ANNULEES ; co-animation : fusion (site, pays, codes, start, end) ; groupes filiale (code, pays), Douala (code) ; marque résolue doit = s.brand_id.
   - Par groupe : workbook DATÉES → créneau libre le plus proche (≤ 45 j, égalité = plus tôt), consommé ; needs_sheet et workbook non datées → TOUS les créneaux restants, triés (Douala : partagés entre pays). Site via `sheet_sessions._site` ; distance → rien.
5. `services/cost_key_global.py` `country_sheet` : param `schedule=None` (calcul unique en Mode.PLANNED) ; NE PAS toucher `people` (logement formateur) ; start/end = session sinon slots[0] ; trainers = session, sinon trainers_raw, sinon créneaux ; champs `grid_slots`, `dates_source` ("session" | "grid" | None). Une date de session n'est jamais remplacée.
6. `views.py:347, 362, 476` : `schedule_for_key(k)` une fois par clé (pas par pays).
7. Export `exports/xlsx.py:154-155` : marche tel quel ; option « +N ».
8. Front `costKeyViews.jsx` : première date + « +N » (liste au survol), mention « Prévisionnel » si dates_source = grid ; dates grille non éditables ; i18n fr/en/pt `costKey.json`.
9. Ne pas toucher : calendar_grid.py, plan_match.py, sheet_sessions.py, feuille Data.

## Tests
- `test_import_forecast_grid.py` (classeur openpyxl construit) : bandes filiale/Douala fusionnées ; titre thème ; section Reportées sans formateur ; formateur sur les 3 lignes ; année incohérente fatale ; 2e apply = 0 écriture ; nouvelle version retire les bandes disparues ; lot vide/fatal ne supprime rien.
- `test_load_workbooks` : forecast_grid pour la dernière V de 2026 et 2027 ; 2e passe = rien.
- `test_forecast_schedule.py` : « TS03-G3-Tchad », « TS07-G3 - TOYOTA- SENEGAL », « SS-DIAG-01 - RDC », « TS01A-G4 - DESAUTEL », « SNM01, 02, 03-Congo », « LVL17 - RDC Kinshasa », « SS08 - GOLD » vs SS08, « TS07 » vs TS07-G3 ; pays inconnu ; Douala partagé ; needs_sheet tous créneaux ; workbook datée plus proche consommée ; co-animation ; formateur brut ; Reportées/Annulées exclues ; clé gelée sans écriture.
- `test_cost_key_global` : ligne non datée remplie (grid) ; ligne datée inchangée ; non-régression footer/key_cost/trainer_lodging avec et sans GridBand, Mode.ACTUAL aussi.

## Risques
- Codes hors catalogue (« YAMAHA CFR CAM », « Formations Interne CFR », « Senegal - BILAL ») → `unmatched` dans le rapport.
- Alias pays : « Congo » = République du Congo (pas RDC) ; « Burkina Fasoo » (faute) à ajouter dans seed_referential.py.
- Formateurs : « Mouhamed/Mohammed COLY », « BOMBA COULIBALY / Coulibaly BOMBA » → TrainerAlias, sinon nom brut.
- Clé gelée : la date affichée suit la grille vivante (hors calcul financier) : à dire à l'utilisateur.
- Fichier 2026 : vérifier sa présence sur A: et ses onglets (« Calendrier-Motors »).
- Conteneur front partagé : verrou + manitou avant suite complète ou rebuild.
