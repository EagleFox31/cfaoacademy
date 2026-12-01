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
