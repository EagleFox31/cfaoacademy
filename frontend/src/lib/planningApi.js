/**
 * API du module cfao-planning (clé de répartition). Même jeton et même
 * gestion 401/403 que le client du portail (lib/api.js).
 */
import { createClient } from './api'
import { downloadBlob } from '../components/sheet/sheetExport'

const BASE = import.meta.env.VITE_PLANNING_API_URL || '/api/v1/planning'
const http = createClient(BASE)

const qs = params => {
  const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== ''))
  return s.toString() ? `?${s}` : ''
}

const multipart = (file, params = {}) => {
  const form = new FormData()
  form.append('file', file)
  Object.entries(params).forEach(([k, v]) => { if (v != null && v !== '') form.append(k, v) })
  return form
}

/** Portée d'une vue : une clé (id) ou « tous pôles » d'une année (pole ALL). */
const scopePath = s => (s.pole === 'ALL' ? `/years/${s.year}` : `/cost-keys/${s.id}`)

async function download(path, filename) {
  downloadBlob(await http.get(path, { blob: true }), filename)
}

export const planningApi = {
  access: () => http.get('/access'),
  keys: () => http.get('/cost-keys/'),
  bootstrap: body => http.post('/cost-keys/', { body }),
  updateKey: (id, body) => http.patch(`/cost-keys/${id}`, { body }),
  freeze: (id, lastEditAt) => http.post(`/cost-keys/${id}/freeze`, { body: { last_edit_at: lastEditAt ?? null } }),
  editCell: (keyId, body) => http.patch(`/cost-keys/${keyId}/planned-cells`, { body }),
  report: (id, mode) => http.get(`/cost-keys/${id}/report${qs({ mode })}`),
  global: (id, mode) => http.get(`/cost-keys/${id}/global${qs({ mode })}`),
  country: (id, code, mode) => http.get(`/cost-keys/${id}/countries/${code}${qs({ mode })}`),
  compare: id => http.get(`/cost-keys/${id}/compare`),
  match: id => http.get(`/cost-keys/${id}/match`),
  unchosen: id => http.get(`/cost-keys/${id}/unchosen-modules`),
  yearGlobal: (year, mode) => http.get(`/years/${year}/global${qs({ mode })}`),
  /** Chiffres des cartes du centre, une ligne par année, déjà calculés côté serveur. */
  yearSummary: () => http.get('/years/summary'),
  reviewItems: year => http.get(`/years/${year}/review-items`),
  // Agrégats de la liste de présence (aucun nom) ; loaded=false : liste non chargée.
  attendanceSummary: year => http.get(`/years/${year}/attendance-summary`),
  // Rapports de formation : liste de l'année (calendrier × liste des participants), puis une formation et ses stagiaires.
  sessionReports: year => http.get(`/years/${year}/session-reports`),
  sessionReport: (year, ref) => http.get(`/years/${year}/session-reports/${encodeURIComponent(ref)}`),
  trainerLoad: year => http.get(`/years/${year}/trainer-load`),
  /**
   * Grille « Plannings formateurs » d'un pôle : `{ lines, bands, holidays, empty }`, déplacements
   * enregistrés compris ; `{ draft: 'mine' }` y pose le brouillon de l'utilisateur.
   */
  calendar: (year, pole, opts = {}) =>
    http.get(`/years/${year}/calendar/${pole.toLowerCase()}${qs({ draft: opts.draft })}`),
  // Édition du calendrier : qui édite (bail), mon brouillon, mes droits ; prendre ou rendre la main.
  calendarEditing: (year, pole) => http.get(`/years/${year}/calendar/${pole.toLowerCase()}/editing`),
  calendarTake: (year, pole, takeOver = false) =>
    http.post(`/years/${year}/calendar/${pole.toLowerCase()}/editing`, { body: { take_over: takeOver } }),
  calendarRelease: (year, pole) => http.del(`/years/${year}/calendar/${pole.toLowerCase()}/editing`),
  /** Déplacer une bande dans mon brouillon : `{ band, position, warnings, draft }`. */
  calendarMove: (year, pole, body) =>
    http.post(`/years/${year}/calendar/${pole.toLowerCase()}/draft/moves`, { body }),
  calendarPutBack: (year, pole, band) =>
    http.del(`/years/${year}/calendar/${pole.toLowerCase()}/draft/moves/${encodeURIComponent(band)}`),
  calendarAbandon: (year, pole) => http.del(`/years/${year}/calendar/${pole.toLowerCase()}/draft`),
  /** Enregistrer définitivement le brouillon ; 409 `CALENDAR_CHANGED` avec la liste des conflits. */
  calendarPublish: (year, pole) => http.post(`/years/${year}/calendar/${pole.toLowerCase()}/draft/publish`, { body: {} }),
  /** Sessions pas encore terminées du formateur connecté : `{ linked, sessions }`. */
  mySessions: () => http.get('/me/sessions'),
  /** Fiche du formateur connecté : `{ linked, trainer: { name, country, brands } }`. */
  myTrainer: () => http.get('/me/trainer'),
  yearCountry: (year, code, mode) => http.get(`/years/${year}/countries/${code}${qs({ mode })}`),
  abc: id => http.get(`/cost-keys/${id}/abc`),
  yearAbc: year => http.get(`/years/${year}/abc`),

  downloadGlobal: (key, mode, lang) => download(
    `${scopePath(key)}/global.xlsx${qs({ mode, lang })}`, `cle-${key.year}-${key.pole}-global.xlsx`),
  downloadAll: (key, mode, lang) => download(
    `${scopePath(key)}/export.xlsx${qs({ mode, lang })}`, `cle-${key.year}-${key.pole}.xlsx`),
  downloadCountry: (key, code, mode, lang) => download(
    `${scopePath(key)}/countries/${code}.xlsx${qs({ mode, lang })}`, `cle-${key.year}-${code}.xlsx`),

  imports: kind => http.get(`/imports/${qs({ kind })}`),
  importDetail: id => http.get(`/imports/${id}`),
  downloadTemplate: kind => download(`/imports/${kind}/template`, `modele-${kind}.xlsx`),
  preview: (kind, file, params) => http.post(`/imports/${kind}/preview`, { form: multipart(file, params) }),
  apply: (kind, file, params) => http.post(`/imports/${kind}/apply`, { form: multipart(file, params) }),
}
