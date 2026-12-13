import { adresse } from '../lib/adresse'
/**
 * Les comptes rendus partagés vus par l'administration (D3, choix A) :
 * session, formateurs, verrou et historique résumé, jamais le contenu.
 * Le service décide seul (action Cerbos `superviser`).
 */
const ROUTE = adresse('/cr-donnees/administration/comptes-rendus')

/** La liste ; `null` quand l'accès est refusé (une session expirée, 401, reste une erreur). */
export async function lireComptesRendus() {
  const r = await fetch(ROUTE)
  if (r.status === 403) return null
  if (!r.ok) throw new Error(String(r.status))
  return (await r.json()).comptesRendus
}

/** L'historique résumé (qui, quand, quelles rubriques). */
export async function lireHistoriqueAdmin(ident) {
  const r = await fetch(`${ROUTE}/${encodeURIComponent(ident)}/historique`)
  if (!r.ok) throw new Error(String(r.status))
  return (await r.json()).historique
}

/** Libère le verrou d'un formateur ; renvoie le nouvel état du verrou. */
export async function deverrouiller(ident) {
  const r = await fetch(adresse(`/cr-donnees/brouillons/${encodeURIComponent(ident)}/verrou`), { method: 'DELETE' })
  if (!r.ok) throw new Error(String(r.status))
  return r.json()
}

/**
 * Les comptes rendus hors session (anciennes saisies libres), à rattacher
 * (action Cerbos `rattacher`) ; `null` quand l'accès est refusé.
 */
export async function lireNonRattaches() {
  const r = await fetch(`${ROUTE}/non-rattaches`)
  if (r.status === 403) return null
  if (!r.ok) throw new Error(String(r.status))
  return (await r.json()).comptesRendus
}

/**
 * Rattache le compte rendu `brouillon` à une session : `{ session }` (id
 * proposé par le service) ou `{ numero }` (saisi). Le refus du service
 * revient en message lisible.
 */
export async function rattacher(brouillon, cible) {
  const r = await fetch(`${ROUTE}/non-rattaches/${encodeURIComponent(brouillon)}/rattacher`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cible),
  })
  const corps = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(corps.erreur || corps.detail || 'Le rattachement a échoué. Réessayez.')
  return corps
}

/**
 * L'issue d'un rattachement, pour le panneau : `ok` (la liste se recharge)
 * et le message à annoncer. `envoyer` remplace `rattacher` dans les tests.
 */
export async function issueRattachement(brouillon, cible, envoyer = rattacher) {
  try {
    const r = await envoyer(brouillon, cible)
    return { ok: true, message: `Compte rendu rattaché à la session ${r.session}.` }
  } catch (e) {
    return { ok: false, message: `Rattachement refusé : ${String(e?.message || '').replace(/\.$/, '')}.` }
  }
}

/** « TS05-G3 · Châssis · 05/01/2026 – 09/01/2026 » d'un compte rendu hors session. */
export function texteHorsSession(c) {
  return texteSession({ numero: c.code, libelle: c.intitule, debut: c.debut, fin: c.fin }) || 'Sans code ni intitulé'
}

const date = iso => {
  const d = iso ? new Date(iso) : null
  return d && !Number.isNaN(d.getTime()) ? d : null
}

/** « Libre », ou « Marie Fictive, depuis 01/12/2026 14:05 ». */
export function texteVerrou(v) {
  if (!v || v.libre) return 'Libre'
  const d = date(v.prisLe)
  const depuis = d ? `, depuis ${d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : ''
  return `${v.detenteurNom || 'Un formateur'}${depuis}`
}

/** « S-2601 · Diagnostic moteur · 05/01/2026 – 09/01/2026 ». */
export function texteSession(s) {
  if (!s) return ''
  const jour = iso => date(iso)?.toLocaleDateString('fr-FR') || ''
  const dates = [jour(s.debut), jour(s.fin)].filter(Boolean).join(' – ')
  return [s.numero, s.libelle, dates].filter(Boolean).join(' · ')
}

/** Filtre sur la session, le libellé ou un formateur, sans tenir compte des accents ni de la casse. */
export function filtrer(liste, texte) {
  const plat = t => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const q = plat(texte).trim()
  if (!q) return liste
  return liste.filter(c => plat([c.session?.numero, c.session?.libelle, c.auteur, ...(c.formateurs || [])].join(' ')).includes(q))
}
