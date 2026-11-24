# Plan — Rapports de formation (portail directeur / coordinateur)

Plan de l'agent architecte, 24/11. Demande : liste des formations de l'année, marque, formateurs, compte rendu fait ou non, « Voir le rapport ». Lecture seule.

## Constat
- Source = `PlannedSession` (prévisionnel de l'année, deux pôles) ; son `uuid` = clé du contrat `cr-sessions` déjà publié par planning, non consommé par le CR (`consumers: []`, contracts/registry.json:82).
- Rapprochement CR impossible aujourd'hui : `Brouillon.contenu.sessionId` = id mock (`ses-tsh01-0907`) ; « terminé » calculé seulement dans le navigateur (`web/src/utils/brouillonsCompteRendu.js:417`) ; aucun PDF stocké par session.
- Donc : lot 1 = liste + statut honnête « Suivi non relié » ; lot 2 = statut par contrat ; lot 3 = « Voir le rapport » (après SSO du CR).

## Lot 1 (planning seul)
1. `cfao-planning/api/planning/services/session_reports.py` : `session_reports(year, today)` sur `PlannedSession.objects.filter(cost_key__year=year).select_related("brand","country","cost_key").prefetch_related("trainers")` ; réutiliser `_session_json` (trainer_load.py) et `_trainer_json` (cr_sessions.py ~55). Champs : pole, location, trainers[{id,name,sub}], trainers_raw, phase (upcoming/ongoing/done/undated), `report: {status: "unlinked", done_at: null, url: null}`, `report_source: "unlinked"`.
2. views.py : `YearSessionReportsView` (`allow(request, "planning_session_report", "view", str(year), {"orgPath": ["groupe"], "year": year})`), route `years/<int:year>/session-reports`, AccessView `"reports"`.
3. Policy `cerbos/policies/resource_policies/planning/planning_session_report.yaml` (copie de planning_calendar : center_director, training_coordinator, center_assistant, superadmin).
4. Front : `costKey/ReportsView.jsx` (Formation code+titre, Marque logo, Formateur(s) `TrainerAvatar`, Filiale `CountryName`+lieu, Dates, Compte rendu badge ; filtres FacetFilter Filiale/Marque/Formateur/Mois + Statut ; tri par date, sans date en fin ; pas de bouton en lot 1) ; CleRepartition branche `view === 'session-reports'` ; planningAccess `if (access.reports) items.push(...)` ; CenterDirectorSections : sortir `rapports` du map commun, carte active si `access.reports` ; planningApi `sessionReports(year)`.
   - Nom de vue : préférer `session-reports` (la section `reports` existe déjà dans PLATEFORME).
5. i18n fr/en/pt : centerHome `dir_rapports_cta`, `dir_rapports_meta` ; costKey `reports_*`. Aucun UUID affiché. Ne jamais afficher « pas fait » tant que `report_source = unlinked`.
- Tests : pytest `test_session_reports.py` (année, deux pôles, formateurs, sans date, unlinked, 403 formateur/DPS, `/access`), cerbos tests planning_test.yaml, vitest ReportsView + planningAccess + CenterDirectorSections. Mettre à jour le snapshot / registre doc du portail directeur validé.

## Lot 2 : statut par contrat
- CR consomme `cr-sessions` (modèle `SessionPlanning`, job ETag), remplace le mock de `CrChoixSession`.
- `Brouillon` : `session_uuid` (index) + `termine_le` posés au PUT ; migration via job `migrate`.
- Contrat `cr-report-status` (CR → planning, push `internal/report-status` + GET ETag) ; planning `SessionReportCopy`.
- Statut : done / in_progress / missing (session passée sans brouillon) / rien si session à venir.
- À trancher avec l'utilisateur : un rapport par session ou par formateur.

## Lot 3 : « Voir le rapport »
- CR en Keycloak (realm cfao) d'abord ; route `/cr/rapports/session/<uuid>` lecture seule ; policy CR `view` directeur/coordinateur ; via edge.

## Risques
- Stabilité de l'uuid au réimport (tester : réimport → même uuid).
- Brouillons existants à id mock : restent non reliés, pas d'heuristique sans accord.
