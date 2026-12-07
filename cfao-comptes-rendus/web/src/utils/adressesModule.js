/**
 * Les adresses du module (tranche 1) : redirections des anciennes pages de
 * liste vers « Tous les comptes rendus », et pont de la page d'un compte
 * rendu vers l'assistant tant que ses etapes ne sont pas refaites.
 */
import { ETAPES } from './etapesCompteRendu'

/** Anciennes adresses → onglet de la liste. */
export const REDIRECTIONS = {
  '/portail/compte-rendu': '/',
  '/portail/compte-rendu/en-cours': '/?onglet=en-cours',
  '/portail/compte-rendu/a-documenter': '/?onglet=a-rediger',
  '/portail/compte-rendu/mes-rapports': '/?onglet=termines',
}

/**
 * `/compte-rendu/:id[?etape=N&telecharger=1]` → l'assistant actuel sur ce
 * compte rendu, a l'etape demandee. Les autres parametres sont ignores.
 * Telecharger se fait au rapport : sans etape, il ouvre l'etape 5 (sinon
 * l'assistant, sans etape, renverrait sur la page et le telechargement
 * serait perdu).
 */
export function versAssistant(id, recherche = '') {
  const entree = new URLSearchParams(recherche)
  const p = new URLSearchParams({ session: id })
  const telecharger = entree.get('telecharger') === '1'
  const etape = Number.parseInt(entree.get('etape'), 10)
  if (etape >= 1 && etape <= ETAPES.length) p.set('etape', String(etape))
  else if (telecharger) p.set('etape', String(ETAPES.length))
  if (telecharger) p.set('telecharger', '1')
  return `/portail/compte-rendu/nouveau?${p}`
}

/** Les pages d'etape deja refaites ; les autres passent par l'assistant. */
const PAGES_ETAPE = { 1: 'formation', 2: 'objectifs', 3: 'jour' }

/**
 * L'adresse de l'etape `n` (1 a 5) d'un compte rendu : sa page quand elle
 * existe, l'assistant a cette etape sinon. Etape 3 : la page du jour `jour`
 * (rang 1, 2…) ; sans jour, la page choisit le jour ou reprendre.
 */
export function versEtape(id, n, jour = null) {
  const page = PAGES_ETAPE[n]
  if (!page) return versAssistant(id, `?etape=${n}`)
  const base = `/compte-rendu/${encodeURIComponent(id)}/${page}`
  return n === 3 && Number.isInteger(jour) && jour >= 1 ? `${base}/${jour}` : base
}

/**
 * `/portail/compte-rendu/nouveau?session=X` sans etape ni telechargement →
 * `/compte-rendu/X` ; null quand l'assistant doit rester servi.
 */
export function versPageCompteRendu(recherche = '') {
  const p = new URLSearchParams(recherche)
  const id = p.get('session')
  if (!id || p.has('etape') || p.get('telecharger') === '1') return null
  return `/compte-rendu/${encodeURIComponent(id)}`
}

/**
 * Un clic gauche sans touche de modification : seul celui-la est pris en
 * charge par la page ; les autres (nouvel onglet, nouvelle fenetre) restent
 * au navigateur.
 */
export const clicSimple = e => (e.button ?? 0) === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey
