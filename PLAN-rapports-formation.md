# Plan — Rapports de formation (portail directeur / coordinateur)

Révisé le 24/11 par l'agent architecte après la décision de l'utilisatrice : **croiser le calendrier formateurs de l'année (GridBand, « Plannings formateurs 2026 V27 ») avec la liste des participants (TraineeAttendance)**, pour que chaque rapport montre ses stagiaires. Lecture seule. Backend = ../cfao-wt-planning-v026 (prod v0.2.7) → planning-api v0.2.8 ; front et Cerbos dans le dépôt principal.

## 1. Décision
- Rapport = la formation **telle que la liste la connaît** (N° « M01-2026 »), reliée à ses créneaux du calendrier. Un créneau sans liste devient aussi un rapport, « Liste non reçue ».
- Rapprochement **calculé à la lecture**, sans table : les présences sont remplacées en bloc à chaque import ; l'empreinte d'une GridBand contient la cellule ; le volume est faible (~190 × ~350) ; c'est le modèle de `forecast_schedule`.

Constats faits sur les classeurs :
- Colonnes non importées aujourd'hui :
  - « Référence » : code module, vide pour 70 formations sur 187 ;
  - « Compte rendu formation » : 52 oui, 132 non, 2 mixtes.
- N° `M..` = Motors, `E..` ou `CE..` = Equipment.
- Lieu : « CAMEROUN-DOUALA » = Academy, sinon le pays.
- 11 N° ont plusieurs plages de dates (M34, E09).
- Aucun « Absent » (1525 présents, 45 vides). Pas de matricule.
- Grille 2026 : 335 bandes academy et subsidiary. Doublons dus à la co-animation et aux lignes AUTRE ou FORMATIONS CONSTRUCTEUR.

## 2. Rapprochement (déterministe)

**Séance (côté liste)** : les TraineeAttendance d'une année regroupées par (`training_key`, `start_date`, `end_date`). Un N° à plusieurs plages donne un seul rapport.
- Pôle : `center`, sinon le préfixe du N°.
- Site : Academy si le lieu contient « DOUALA » ; à distance = hors site.

**Créneau (côté calendrier)** :
- Bandes retenues : couleurs `academy`, `subsidiary` et `client`.
- Bandes exclues : FORMATIONS ANNULEES, FORMATIONS REPORTEES, JOURS FERIES.
- Bandes regroupées si même pôle, site, dates et code (`parse_band`). Codes connus = PlannedSession de l'année + références de la liste ; sans code, `norm_compact(text)`. La co-animation est fusionnée (union des formateurs).
- Coupure de fin de mois recollée (`_join_month_cuts`). Formations enchaînées **non** fusionnées.
- Pays et marque : `_resolve` et `_countries_by_loose`.

**Filtres obligatoires** : même pôle ; dates qui se chevauchent, ou débuts écartés d'au plus 7 jours.

**Signaux** :
- site : Academy ↔ bande jaune ; sinon pays de la liste = pays de la bande ;
- code : 2 pour le code complet, 1 pour le code de base. Le code de base retire `-20\d\d`, `-G\d`, `-BRONZE` et `-SILVER`, avec découpe sur `, ; / +` ;
- formateur : `Resolver.trainer` ;
- marque : `Resolver.brand` ;
- intitulé : Jaccard sur `norm_key` ≥ 0,5.

**Niveaux** :
- sûr = chevauchement + site + (code, ou formateur et marque ou intitulé) ;
- probable = au moins 2 signaux dans la tolérance de dates ;
- sinon, aucun rapprochement.

Attribution un pour un, gloutonne. Tri par (niveau, score décroissant, écart de dates, `training_key`, feuille, cellule) : le résultat ne dépend pas de l'ordre en base.

**Jamais caché** :
- N° sans créneau = « Hors calendrier » ;
- créneau sans séance = « Liste non reçue » s'il est passé, « À venir » sinon ;
- rapprochement probable = badge « Rapprochement à vérifier ».

## 3. Cohérence des chiffres
Une seule fonction calcule tout ; la carte et la liste lisent le même `summary`. « Terminée » suit la même règle que `attendance_summary`, via un prédicat `_done_rows(year, today)` extrait de `services/attendance.py:19` et partagé.

Identités testées :
- X = N° rapprochés terminés ;
- X + hors calendrier terminés = `trainings_completed` (180) ;
- Y = rapprochés + créneaux sans liste ;
- stagiaires formés = `participations_present` (1466) ;
- personnes = `people_trained` (743).

Carte :
- « Formations réalisées X / Y » avec une barre ;
- « Stagiaires formés 1466 » ;
- meta « Et {n} formations tenues hors calendrier » ;
- année sans liste : « — », jamais 0.

## 4. Lots

### Lot 0 — diagnostic (avant tout écran)
- `services/session_reports.py` : `build_slots`, `list_seances`, `match`, `summary`.
- Commande `report_match --year` : comptes et références de cellules ou de N° seulement, aucun nom.
- La lancer sur la recette 8088 avec 2026 et montrer les comptes à l'utilisatrice.

### Lot 1 — backend planning v0.2.8
- `TraineeAttendance` (models.py:739) : `reference_raw` CharField(64, blank) et `report_declared` BooleanField(null). Migration additive.
- `imports/attendance_list.py:28-48` : colonnes optionnelles « Référence » et « Compte rendu formation ».
  - `clean_row` : oui → True, non → False, autre → None, sans refus de ligne.
  - `merge_duplicate` : True l'emporte.
- `load_workbooks.py:94` : paramètres `attendance_list` = `{"year": …, "columns": "2"}`, sinon le fichier n'est pas réimporté. Les lignes MANUAL restent intactes et le garde-fou de troncature joue toujours.
- `session_reports(year, today)` renvoie `summary` et `reports[]`. `session_report(year, ref)` renvoie l'en-tête et `trainees[]`.
- `ref` opaque : `t` + sha256(`training_key`)[:16], ou `g` + empreinte de la première bande[:16]. Jamais affiché.
- Champs d'un rapport :
  - identité : `ref`, `number`, `code`, `title`, `pole` ;
  - marque : `brand {code, label} | null` et `brand_raw` ;
  - formateurs : `trainers [{name, known}]` ;
  - lieu : `country {code, label}` et `site` (academy / subsidiary / distance) ;
  - dates : `start`, `end`, `ranges[]` ;
  - état : `phase` (done / ongoing / upcoming), `source` (matched / calendar_only / list_only), `match` (sure / probable / null) ;
  - stagiaires : `trainees {enrolled, present, absent, unknown}` ;
  - compte rendu : `report {status: "unlinked"}`.
- On ne sort ni `person_key` ni cellule.
- Vues après views.py:584 : `YearSessionReportsView` et `YearSessionReportView`.
  - Accès : `allow(…, "planning_session_report", "list" | "view_trainees", str(year), {"orgPath": ["groupe"], "year": year})`.
  - Détail : `Cache-Control: no-store`, 404 si `ref` est inconnu.
- `AccessView` (views.py:157-172) : `reports` et `report_trainees`.
- Routes : `years/<int:year>/session-reports` et `years/<int:year>/session-reports/<str:ref>`.
- Cerbos : `planning_session_report.yaml`, actions `list` et `view_trainees`, rôles `center_director`, `training_coordinator`, `center_assistant`, `superadmin` ; refus par défaut pour les autres. Tests dans `cerbos/tests/planning/planning_test.yaml`, près de `planning_attendance` (l.72).
- Fiche stagiaire :
  - champs : nom, prénom, filiale ou client, pays, présence ;
  - pas de civilité, de `person_key`, d'heures, de frais ni de vols ;
  - aucun nom dans les journaux ;
  - pas d'export.
- CHANGELOG v0.2.8.
- Tests `test_session_reports.py` (TDD) :
  - co-animation fusionnée ;
  - coupure de fin de mois recollée ;
  - 3 plages = 1 rapport ;
  - « TS05-2056 » rapproché de « TS05-G3 » ;
  - référence vide rapprochée par formateur + date + site ;
  - « CAMEROUN-DOUALA » rapproché de la bande jaune ;
  - décalage de 3 jours = probable ; de 10 jours = rien ;
  - ANNULEES et REPORTEES exclues ;
  - hors calendrier et sans liste visibles ;
  - identités 180 et 1466 ;
  - déterminisme ;
  - réimport = même `ref` ;
  - aucun `person_key` ;
  - 403 formateur et DPS, 200 assistante ;
  - `/access` ;
  - import des 2 colonnes.
  - Vérifier aussi : pytest, `cerbos compile` et les tests Cerbos.

### Lot 2 — carte et liste (front)
- `planningApi.js:48` : `sessionReports(year)` et `sessionReport(year, ref)`.
- `planningAccess.js:92` : vue `session-reports`.
- `CleRepartition.jsx:196` : branche `session-reports`, avant les branches `!ckey`. Elle affiche `ReportsView`, ou `ReportDetail` si l'URL porte un `ref`.
- `CenterDirectorSections.jsx:303-329` : `rapports` sort du map commun. Carte active si `access.reports`, sinon carte en construction.
- `costKey/ReportsView.jsx`, en réutilisant `Kpis`, `DataSheet`, `FacetFilter`, `FilterBar`, `SheetSkeleton`, `Banner`, `BrandMark`, `TrainerAvatar` et `CountryName` :
  - colonnes : N° + code + intitulé, Marque, Formateurs, Filiale + lieu, Dates, présents / inscrits, Compte rendu (« Suivi non relié ») ;
  - facettes : Filiale, Marque, Formateur, Mois, État ;
  - tri par date, sans date en fin ;
  - jamais « pas fait ».
- i18n fr/en/pt. Mettre à jour le snapshot et le registre du portail directeur validé.
- Vitest :
  - `ReportsView` (facettes, badges, aucun UUID) ;
  - `planningAccess` ;
  - `CenterDirectorSections` ;
  - cohérence 180 / 1466 avec `chiffresPresences`.

### Lot 3 — détail d'une formation (front)
`costKey/ReportDetail.jsx` :
- en-tête : marque, formateurs, pays, dates, badge du rapprochement ;
- `Kpis` : inscrits, présents, absents, non renseignés ;
- `DataSheet` : Nom, Prénom, Filiale, Pays, Présence ;
- sans `report_trainees`, les comptes seuls.

Tests : rendu de la liste et chemin 403.

### Plus tard
- Statut du compte rendu par contrat, avec la clé `training_key` ou `ref`.
- Correction manuelle d'un rapprochement : table additive `training_key` ↔ créneau, saisie par le coordinateur.

## 5. À trancher et risques
- **Tranché le 24/11 par l'utilisatrice** :
  1. La colonne « Compte rendu formation » du classeur est affichée (colonne Compte rendu : « Déclaré » / « Non déclaré » / « — »).
  2. Les lignes AUTRE et FORMATIONS CONSTRUCTEUR comptent dans Y.
- **Risques** :
  - `ref` d'un créneau sans liste instable si l'on insère une ligne dans la grille (rien n'est stocké dessus au lot 1).
  - Premier point d'accès nominatif de planning : Cerbos à chaque requête, `no-store`, aucun nom dans les journaux ni dans `__str__`.
  - Absents à 0 en 2026 : écrire « Non renseigné », pas « Absent ».
  - Les formations à distance d'un jour (TOYOTA) apparaîtront « Hors calendrier ». C'est voulu ; à confirmer au lot 0.
  - Données aberrantes (CE52 : une date en 2028, deux pays) : visibles, jamais corrigées automatiquement.
  - Conteneur front partagé : vitest ciblé seulement. L'image v0.2.8 attend le go de l'exploitant.
