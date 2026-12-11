/**
 * Les adresses du module (tranche 1) : redirections des anciennes pages de
 * liste vers « Tous les comptes rendus », et pont de la page d'un compte
 * rendu vers l'assistant tant que ses etapes ne sont pas refaites.
 */
import { ETAPES } from './etapesCompteRendu'

/** « Tous les comptes rendus » ; `/` est l'accueil du module. */
export const LISTE = '/comptes-rendus'

/** Anciennes adresses → onglet de la liste. */
export const REDIRECTIONS = {
  '/portail/compte-rendu': '/',
  '/portail/compte-rendu/en-cours': `${LISTE}?onglet=en-cours`,
  '/portail/compte-rendu/a-documenter': `${LISTE}?onglet=a-rediger`,
  '/portail/compte-rendu/mes-rapports': `${LISTE}?onglet=termines`,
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
  // L'etape 5 peut s'ouvrir sur une page donnee (`fiche-<id>`, …).
  const page = entree.get('page')
  if (p.get('etape') === String(ETAPES.length) && page && /^[\w-]+$/.test(page)) p.set('page', page)
  return `/portail/compte-rendu/nouveau?${p}`
}

/** La fiche d'un stagiaire dans la page « Le rapport », qui s'ouvre sur sa carte. */
export function versFicheDuRapport(id, idParticipant) {
  return versRapport(id, `fiche-${idParticipant}`)
}

/**
 * La page « Le rapport » (etape 5), ouverte sur la carte `page` si son nom
 * est sur ; `telecharger` : le PowerPoint y part de lui-meme, une fois.
 */
export function versRapport(id, page = null, { telecharger = false } = {}) {
  const base = `/compte-rendu/${encodeURIComponent(id)}/rapport`
  const p = new URLSearchParams()
  if (page && /^[\w-]+$/.test(page)) p.set('page', page)
  if (telecharger) p.set('telecharger', '1')
  return p.toString() ? `${base}?${p}` : base
}

/** Les pages d'etape deja refaites ; les autres passent par l'assistant. */
const PAGES_ETAPE = { 1: 'formation', 2: 'objectifs', 3: 'jour', 4: 'notes', 5: 'rapport' }

/**
 * L'adresse de l'etape `n` (1 a 5) d'un compte rendu : sa page quand elle
 * existe, l'assistant a cette etape sinon. Etape 3 : la page du jour `jour`
 * (rang 1, 2…) ; sans jour, la page choisit le jour ou reprendre. Etape 4 :
 * la page des notes, la premiere des deux evaluations (`versAvis` : la seconde).
 */
export function versEtape(id, n, jour = null) {
  const page = PAGES_ETAPE[n]
  if (!page) return versAssistant(id, `?etape=${n}`)
  const base = `/compte-rendu/${encodeURIComponent(id)}/${page}`
  return n === 3 && Number.isInteger(jour) && jour >= 1 ? `${base}/${jour}` : base
}

/** L'adresse de la seconde page de l'etape 4 : l'avis des stagiaires. */
export function versAvis(id) {
  return `/compte-rendu/${encodeURIComponent(id)}/avis`
}

const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/

/**
 * Ancienne page d'appel `/portail/appel/:session[/:jour]` → la page du jour
 * du compte rendu de cette session (il porte l'id de la session du
 * referentiel). Sans jour, la page du jour choisit ou reprendre. `jours` :
 * les jours d'appel lus (`lireJours`), null si la lecture a echoue,
 * undefined tant qu'ils ne sont pas lus (renvoie alors null : attendre).
 * Jour illisible ou absent de la session → la page du compte rendu.
 */
export function versJourDAppel(session, jour, jours) {
  if (!jour) return versEtape(session, 3)
  const valide = DATE_ISO.test(jour)
  if (valide && jours === undefined) return null
  const rang = valide && Array.isArray(jours) ? jours.findIndex(j => j.jour === jour) + 1 : 0
  return rang ? versEtape(session, 3, rang) : `/compte-rendu/${encodeURIComponent(session)}`
}

/**
 * `/portail/compte-rendu/nouveau?session=X` sans etape → `/compte-rendu/X` ;
 * avec `telecharger=1` → la page « Le rapport », qui telecharge ; null quand
 * l'assistant doit rester servi.
 */
export function versPageCompteRendu(recherche = '') {
  const p = new URLSearchParams(recherche)
  const id = p.get('session')
  if (!id) return null
  if (p.get('telecharger') === '1') return versRapport(id, null, { telecharger: true })
  if (p.has('etape')) return null
  return `/compte-rendu/${encodeURIComponent(id)}`
}

/**
 * Un clic gauche sans touche de modification : seul celui-la est pris en
 * charge par la page ; les autres (nouvel onglet, nouvelle fenetre) restent
 * au navigateur.
 */
export const clicSimple = e => (e.button ?? 0) === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey

/** Les parametres d'adresse propres a la liste (onglet, filtres, tri). */
const PARAMETRES_LISTE = ['onglet', 'q', 'mois', 'formateur', 'pays', 'marque', 'tri', 'sens']

/**
 * Ancien favori de la liste (`/?onglet=…`, quand elle etait a `/`) : son
 * adresse sous `LISTE`, parametres gardes. Sans parametre de liste : null
 * (l'accueil est servi).
 */
export function versListeDepuisAccueil(recherche = '') {
  const p = new URLSearchParams(recherche)
  return PARAMETRES_LISTE.some(k => p.has(k)) ? `${LISTE}?${p}` : null
}
