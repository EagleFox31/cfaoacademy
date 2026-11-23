/**
 * L'appel quotidien d'une session (lot L3).
 *
 * Le serveur tient l'appel de chaque jour : `revision` pour la concurrence
 * (409 « conflit » si un collegue a enregistre entre-temps), validation
 * definitive, jour a venir non validable. Ce module parle a l'API et garde
 * sur l'appareil les choix pas encore partis : un reseau coupe dans la
 * salle ne fait rien perdre.
 */
import { adresse } from '../lib/adresse'

export const STATUTS = [
  { cle: 'present', libelle: 'Présent' },
  { cle: 'retard', libelle: 'En retard' },
  { cle: 'absent', libelle: 'Absent' },
  { cle: 'absent_excuse', libelle: 'Absent excusé' },
]

export const LIBELLE_STATUT = Object.fromEntries(STATUTS.map(s => [s.cle, s.libelle]))

const MESSAGES = {
  conflit: 'L’appel a été enregistré par quelqu’un d’autre entre-temps. Vos choix sont reportés : vérifiez, puis enregistrez.',
  appel_valide: 'Cet appel a déjà été validé : il ne se modifie plus.',
  jour_a_venir: 'Un jour à venir ne se valide pas encore.',
  incomplet: 'Chaque stagiaire doit avoir un statut avant la validation.',
}

/** Le motif d'un refus, dit comme le formateur le lit. */
export function messageAppel(statut, code) {
  if (code && MESSAGES[code]) return MESSAGES[code]
  if (statut === 0) return 'Pas de réseau : vos choix restent sur cet appareil. Réessayez dans un instant.'
  if (statut === 401) return 'Votre session a expiré : reconnectez-vous.'
  if (statut === 403) return 'Vous ne faites pas l’appel de cette session.'
  if (statut === 404) return 'Ce jour ne fait pas partie de la session.'
  if (statut === 400) return 'L’appel envoyé n’est pas valide.'
  return 'Le service ne répond pas. Réessayez dans un instant.'
}

export class ErreurAppel extends Error {
  constructor(statut, code = '', appel = null) {
    super(messageAppel(statut, code))
    this.name = 'ErreurAppel'
    this.statut = statut
    this.code = code
    this.appel = appel
  }
}

const racine = session => adresse(`/cr-donnees/sessions/${encodeURIComponent(session)}/appels`)

async function requete(url, options = {}) {
  const controle = new AbortController()
  const minuterie = setTimeout(() => controle.abort(), 10000)
  let r
  try {
    r = await fetch(url, {
      credentials: 'same-origin',
      signal: controle.signal,
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    })
  } catch {
    throw new ErreurAppel(0)
  } finally {
    clearTimeout(minuterie)
  }
  let corps = null
  try { corps = await r.json() } catch { /* corps vide ou illisible */ }
  if (!r.ok) throw new ErreurAppel(r.status, corps?.code || '', corps?.appel || null)
  return corps
}

/** Les jours d'appel de la session : `[{ jour, etat, aVenir, inscrits, renseignes }]`. */
export async function lireJours(session) {
  const corps = await requete(racine(session))
  return Array.isArray(corps?.jours) ? corps.jours : []
}

export const lireAppel = (session, jour) => requete(`${racine(session)}/${jour}`)

export const enregistrerAppel = (session, jour, revision, statuts) =>
  requete(`${racine(session)}/${jour}`, { method: 'PUT', body: JSON.stringify({ revision, statuts }) })

export const validerAppel = (session, jour, revision) =>
  requete(`${racine(session)}/${jour}/validation`, { method: 'POST', body: JSON.stringify({ revision }) })

// ── Les choix pas encore envoyes, gardes sur l'appareil ─────────────────

const cle = (session, jour) => `cfao-appel:${session}:${jour}`

/** `{ id: statut }` en attente d'envoi (vide s'il n'y a rien ou si le stockage est indisponible). */
export function lireSaisie(session, jour) {
  try {
    const v = JSON.parse(localStorage.getItem(cle(session, jour)) || '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch {
    return {}
  }
}

export function garderSaisie(session, jour, saisie) {
  try {
    if (Object.keys(saisie).length) localStorage.setItem(cle(session, jour), JSON.stringify(saisie))
    else localStorage.removeItem(cle(session, jour))
  } catch { /* stockage plein ou bloque : la saisie reste en memoire */ }
}

export const oublierSaisie = (session, jour) => garderSaisie(session, jour, {})

// ── Calculs de l'ecran ──────────────────────────────────────────────────

/**
 * Les choix en attente qui changent encore quelque chose par rapport au
 * serveur : un stagiaire retire de la session ou deja au meme statut sort.
 */
export function saisieUtile(appel, saisie) {
  const serveur = Object.fromEntries((appel?.inscrits || []).map(i => [i.id, i.statut || null]))
  return Object.fromEntries(Object.entries(saisie || {})
    .filter(([id, statut]) => id in serveur && (statut || null) !== serveur[id]))
}

/** Les inscrits avec les choix en attente appliques, et le nombre restant sans statut. */
export function vueAppel(appel, saisie) {
  const inscrits = (appel?.inscrits || []).map(i => ({
    ...i,
    statut: (saisie && i.id in saisie ? saisie[i.id] : i.statut) || null,
    modifie: Boolean(saisie && i.id in saisie),
  }))
  return { inscrits, restants: inscrits.filter(i => !i.statut).length }
}

/** « Tous présents » : les seuls stagiaires encore sans statut passent présents. */
export function tousPresents(appel, saisie) {
  const suite = { ...saisie }
  for (const i of vueAppel(appel, saisie).inscrits) {
    if (!i.statut) suite[i.id] = 'present'
  }
  return suite
}

/** Le jour ouvert par defaut : aujourd'hui s'il fait partie de la session, sinon le dernier jour passe, sinon le premier. */
export function jourParDefaut(jours, aujourdhui) {
  if (!jours?.length) return null
  const iso = jours.map(j => j.jour)
  if (iso.includes(aujourdhui)) return aujourdhui
  const passes = iso.filter(j => j < aujourdhui)
  return passes.length ? passes[passes.length - 1] : iso[0]
}

/** « lun. 09/03 », pour une puce de jour. */
export function jourCourt(iso) {
  const [a, m, j] = iso.split('-').map(Number)
  const d = new Date(a, m - 1, j)
  const semaine = d.toLocaleDateString('fr-FR', { weekday: 'short' })
  return `${semaine} ${String(j).padStart(2, '0')}/${String(m).padStart(2, '0')}`
}

/** « lundi 9 mars 2026 ». */
export function jourLong(iso) {
  const [a, m, j] = iso.split('-').map(Number)
  return new Date(a, m - 1, j).toLocaleDateString('fr-FR',
    { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

/** La date locale de l'appareil au format ISO (le serveur reste seul juge de la validation). */
export function aujourdhuiIso(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
