/**
 * Les adresses du module (tranche 1) : redirections des anciennes pages de
 * liste vers « Tous les comptes rendus », et anciennes adresses d'etape
 * vers les pages du module.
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
 * Ancienne adresse d'etape d'un compte rendu (`?etape=N`, `?telecharger=1`,
 * `page`) : la page de l'etape N ; pour telecharger, la page « Le rapport »,
 * qui telecharge ; sans etape valable, la page du compte rendu.
 */
export function versPageDEtape(id, recherche = '') {
  const p = new URLSearchParams(recherche)
  const etape = Number.parseInt(p.get('etape'), 10)
  const telecharger = p.get('telecharger') === '1'
  if (telecharger || etape === ETAPES.length) return versRapport(id, p.get('page'), { telecharger })
  if (etape >= 1 && etape < ETAPES.length) return versEtape(id, etape)
  return `/compte-rendu/${encodeURIComponent(id)}`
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
  // `telecharger` : le choix a lancer ('rapport', 'excel', 'tout'), ou `true` pour le PowerPoint.
  if (telecharger) p.set('telecharger', telecharger === true ? '1' : String(telecharger))
  return p.toString() ? `${base}?${p}` : base
}

/** La page de chaque etape. */
const PAGES_ETAPE = { 1: 'formation', 2: 'objectifs', 3: 'jour', 4: 'notes', 5: 'rapport' }

/**
 * L'adresse de l'etape `n` (1 a 5) d'un compte rendu. Etape 3 : la page du jour `jour`
 * (rang 1, 2…) ; sans jour, la page choisit le jour ou reprendre. Etape 4 :
 * la page des notes, la premiere des deux evaluations (`versAvis` : la seconde).
 */
export function versEtape(id, n, jour = null) {
  const base = `/compte-rendu/${encodeURIComponent(id)}/${PAGES_ETAPE[n]}`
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
 * L'assistant ouvert sur une session (`/portail/compte-rendu/nouveau?session=X`,
 * ancien lien ou favori) : la page de l'etape demandee, ou du compte rendu ;
 * null sans session (la liste des comptes rendus a rediger prend le relais).
 */
export function versPageCompteRendu(recherche = '') {
  const p = new URLSearchParams(recherche)
  const id = p.get('session')
  if (!id) return null
  return versPageDEtape(id, recherche)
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
