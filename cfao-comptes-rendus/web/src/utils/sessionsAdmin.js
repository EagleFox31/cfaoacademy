import { adresse } from '../lib/adresse'
/**
 * Correction à la main d'une session (D3), réservée à l'administrateur du
 * référentiel : en-tête, dates, animateurs, stagiaires. Le numéro ne change
 * jamais ; le service décide seul (Cerbos `referentiel:modifier`) et garde la
 * trace de chaque correction.
 */
const LISTE = adresse('/cr-donnees/sessions')
const ROUTE = adresse('/cr-donnees/administration/sessions')

async function echec(r) {
  let corps = {}
  try {
    corps = await r.json()
  } catch { /* corps vide */ }
  const e = new Error(corps.erreur || String(r.status))
  e.status = r.status
  e.code = corps.code || ''
  return e
}

async function envoyer(url, methode, corps) {
  const r = await fetch(url, {
    method: methode,
    headers: corps ? { 'Content-Type': 'application/json' } : undefined,
    body: corps ? JSON.stringify(corps) : undefined,
  })
  if (!r.ok) throw await echec(r)
  return r.json()
}

/** Les sessions qui répondent à la recherche (`q`, `mois` AAAA-MM). */
export async function chercherSessions({ q = '', mois = '' } = {}) {
  const p = new URLSearchParams()
  if (q.trim()) p.set('q', q.trim())
  if (mois) p.set('mois', mois)
  const r = await fetch(`${LISTE}?${p}`)
  if (!r.ok) throw await echec(r)
  return (await r.json()).sessions || []
}

/** La fiche de correction ; `null` si l'accès est refusé (403). */
export async function lireFiche(id) {
  const r = await fetch(`${ROUTE}/${encodeURIComponent(id)}`)
  if (r.status === 403) return null
  if (!r.ok) throw await echec(r)
  return r.json()
}

const route = (id, suite = '') => `${ROUTE}/${encodeURIComponent(id)}${suite}`

/** Chaque écriture renvoie la fiche à jour. */
export const corrigerSession = (id, champs) => envoyer(route(id), 'PATCH', champs)
export const ajouterAnimateur = (id, champs) => envoyer(route(id, '/animateurs'), 'POST', champs)
export const modifierAnimateur = (id, a, champs) =>
  envoyer(route(id, `/animateurs/${encodeURIComponent(a)}`), 'PATCH', champs)
export const retirerAnimateur = (id, a) => envoyer(route(id, `/animateurs/${encodeURIComponent(a)}`), 'DELETE')
export const ajouterStagiaire = (id, champs) => envoyer(route(id, '/stagiaires'), 'POST', champs)
export const marquerAbsent = (id, insc, absent) =>
  envoyer(route(id, `/stagiaires/${encodeURIComponent(insc)}`), 'PATCH', { absent })
export const retirerStagiaire = (id, insc) => envoyer(route(id, `/stagiaires/${encodeURIComponent(insc)}`), 'DELETE')

const CHAMPS = ['formation', 'libelle', 'lieu', 'pays', 'debut', 'fin']

/** Le formulaire d'en-tête tiré de la fiche. */
export function formulaireDe(session) {
  return {
    formation: session?.formation || '',
    libelle: session?.libelleFichier || '',
    lieu: session?.lieu || '',
    pays: session?.paysHote || '',
    debut: session?.debut || '',
    fin: session?.fin || '',
  }
}

/** Les seuls champs changés, et permis : rien d'autre ne part au service. */
export function champsChanges(avant, apres, modifiable = {}) {
  const permis = c => (c === 'debut' || c === 'fin' ? modifiable.dates : modifiable.entete)
  const sortie = {}
  for (const c of CHAMPS) {
    if (!permis(c)) continue
    if (c === 'libelle' && apres.formation) continue
    if ((apres[c] ?? '') !== (avant[c] ?? '')) sortie[c] = apres[c]
  }
  return sortie
}

/** Nombre de jours de `debut` à `fin` inclus ; 0 si invalide. */
export function nbJours(debut, fin) {
  const d = Date.parse(debut)
  const f = Date.parse(fin)
  if (Number.isNaN(d) || Number.isNaN(f) || f < d) return 0
  return Math.round((f - d) / 86400000) + 1
}

const LIBELLES = { formation: 'formation', libelle: 'libellé', lieu: 'lieu', pays: 'pays', debut: 'début', fin: 'fin' }

const valeur = v => (v === true ? 'oui' : v === false ? 'non' : (v === '' || v == null ? '∅' : String(v)))

/** « 01/12/2026 14:05 · Admin DEV1 · lieu : Douala → Yaoundé ; stagiaire : + DUPONT Alice ». */
export function texteCorrection(t) {
  const d = t?.le ? new Date(t.le) : null
  const le = d && !Number.isNaN(d.getTime())
    ? d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : ''
  const quoi = (t?.changements || []).map(c => {
    const champ = LIBELLES[c.champ] || c.champ
    if (c.avant === '' && c.apres !== '') return `${champ} : + ${c.apres}`
    if (c.apres === '' && c.avant !== '') return `${champ} : − ${c.avant}`
    return `${champ} : ${valeur(c.avant)} → ${valeur(c.apres)}`
  }).join(' ; ')
  return [le, t?.auteurNom || t?.auteur, quoi].filter(Boolean).join(' · ')
}

/** Le message d'un échec, lisible sans connaître l'API. */
export function messageEchec(e) {
  if (e?.status === 403) return 'Accès refusé.'
  if (e?.status === 404) return 'Introuvable : la fiche a changé entre-temps. Fermez-la et rouvrez-la.'
  return `Échec : ${e?.message || 'erreur inconnue'}`
}

// Comparaison de noms de pays sans accents, casse ni variante d'apostrophe.
function pourComparer(texte) {
  return texte.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’‘]/g, "'").toLowerCase().trim()
}

// Le lieu du référentiel finit parfois déjà par le pays (« Abidjan, Côte d'Ivoire ») :
// on ne le répète pas. Seule la dernière partie compte : « Niger » n'est pas « Nigeria ».
export function lieuAvecPays(lieu, pays) {
  const l = (lieu || '').trim()
  const p = (pays || '').trim()
  if (!p) return l
  if (!l) return p
  const fin = l.split(',').pop()
  return pourComparer(fin) === pourComparer(p) ? l : `${l}, ${p}`
}
