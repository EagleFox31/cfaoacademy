import { composerPages, manquesDe } from './pagesRapport'
import { diapoDe } from './diapositives'
import { partieRetenue } from '../data/mock_sessions_formateur'

/**
 * Le modele de la page « Le rapport » (etape 5) : les pages du PowerPoint,
 * numerotees comme le fichier telecharge (intercalaires compris), et leur
 * regroupement en sections pour le sommaire.
 */

/**
 * Les sections du rapport, dans l'ordre du document. Une section nommee
 * s'ouvre sur un intercalaire ; couverture et cloture sont obligatoires.
 * `parties` : les parties du brouillon (`b.parties`) que la section porte.
 */
export const SECTIONS = [
  { id: 'couverture', titre: 'La couverture', parties: ['couverture'], obligatoire: true,
    garde: cle => cle === 'couverture' },
  { id: 'participants', titre: 'Les participants', parties: ['participants'], nommee: true,
    garde: cle => cle === 'participants' },
  { id: 'objectifs', titre: 'Les objectifs', parties: ['objectifs'], nommee: true,
    garde: cle => cle === 'objectifs' },
  { id: 'deroule', titre: 'Le déroulé', parties: ['deroule'], nommee: true,
    garde: cle => cle.startsWith('jour-') },
  { id: 'resultats', titre: 'Les résultats', parties: ['resultats', 'bilan'], nommee: true,
    garde: cle => ['resultats', 'satisfaction', 'bilan'].includes(cle) },
  { id: 'fiches', titre: 'Les fiches des stagiaires', parties: ['fiches'], nommee: true,
    garde: cle => cle.startsWith('fiche-') },
  { id: 'cloture', titre: 'La dernière page', parties: ['cloture'], obligatoire: true,
    garde: cle => cle === 'cloture' },
]

/** La section d'une page, d'apres sa cle. */
export function sectionDe(cle) {
  return SECTIONS.find(s => s.garde(cle || '')) || null
}

/** Une section est dans le rapport des qu'une de ses parties l'est. */
export function sectionRetenue(parties, id) {
  const s = SECTIONS.find(x => x.id === id)
  return !!s && s.parties.some(p => partieRetenue(parties, p))
}

/** Les parties apres l'interrupteur « Dans le rapport » d'une section. */
export function partiesAvec(parties, id, dans) {
  const s = SECTIONS.find(x => x.id === id)
  if (!s || s.obligatoire) return { ...(parties || {}) }
  return { ...(parties || {}), ...Object.fromEntries(s.parties.map(p => [p, !!dans])) }
}

/** Les pages qui entrent dans le fichier : celles qui ont une diapositive. */
const produites = (b, session, synthese) =>
  composerPages(b, session, synthese || {}).filter(p => diapoDe(p, b))

/**
 * Les pages et les sections de la page « Le rapport ».
 *
 * `pages` : les cartes, dans l'ordre du document — `{ n, cle, titre,
 * section, intercalaire, page, manques }` ; une section retiree y garde une
 * carte d'intercalaire sans numero (`retiree`), pour qu'on puisse la
 * remettre. `n` est le numero de la page dans le PowerPoint.
 *
 * `sections` : une ligne de sommaire chacune — `{ id, titre, numero,
 * retiree, obligatoire, nbPages, aCompleter, de, a, cible }` ; `cible` est
 * la carte ou mene un clic (la premiere a completer, sinon la premiere ;
 * null pour une section sans page, que le sommaire montre sans lien).
 */
export function pagesDuRapport(b, session, synthese) {
  const reelles = produites(b, session, synthese)
  const pages = []
  const sections = []
  let n = 0
  let numero = 0
  for (const s of SECTIONS) {
    const siennes = reelles.filter(p => s.garde(p.cle || ''))
    const retiree = !s.obligatoire && !sectionRetenue(b.parties, s.id)
    const cartes = []
    if (s.nommee && siennes.length) {
      numero += 1
      cartes.push({ n: ++n, cle: `intercalaire-${s.id}`, titre: s.titre, section: s.id,
        intercalaire: true, manques: [] })
    }
    siennes.forEach(page => cartes.push({ n: ++n, cle: page.cle, titre: page.titre, section: s.id,
      page, manques: manquesDe(page, b, session) }))
    if (retiree) {
      cartes.push({ n: null, cle: `intercalaire-${s.id}`, titre: s.titre, section: s.id,
        intercalaire: true, retiree: true, manques: [] })
    }
    // Une section retiree dit combien de pages elle rendrait.
    const nbPages = retiree
      ? produites({ ...b, parties: partiesAvec(b.parties, s.id, true) }, session, synthese)
        .filter(p => s.garde(p.cle || '')).length
      : siennes.length
    const numerotees = cartes.filter(c => c.n != null)
    const aCompleter = cartes.filter(c => c.manques.length)
    sections.push({
      id: s.id, titre: s.titre, obligatoire: !!s.obligatoire, retiree, nbPages,
      numero: s.nommee && siennes.length ? numero : null,
      aCompleter: aCompleter.length,
      de: numerotees[0]?.n ?? null,
      a: numerotees[numerotees.length - 1]?.n ?? null,
      cible: (aCompleter[0] || cartes[0])?.cle ?? null,
    })
    pages.push(...cartes)
  }
  const aCompleter = pages.filter(p => p.manques.length).length
  return { pages, sections, total: n, aCompleter, premiere: pages.find(p => p.manques.length)?.cle ?? null }
}

/** « À compléter : le titre, les dates. » — la phrase sous le badge. */
export const phraseManques = manques =>
  manques.length ? `À compléter : ${manques.join(', ')}.` : ''

/** La pastille d'une ligne du sommaire : ✓, ! (couverture, cloture), n° de section, ou – (retiree, sans page). */
export function pastilleDe(section) {
  if (section.retiree || section.nbPages === 0) return '–'
  if (!section.aCompleter && section.nbPages) return '✓'
  if (section.obligatoire) return '!'
  return String(section.numero ?? '')
}

/** Ce que le sommaire dit a droite d'une section. */
export function etatSection(section) {
  if (section.retiree) return 'retirée'
  if (section.nbPages === 0) return 'aucune page'
  if (section.aCompleter) return `${section.aCompleter} à compléter`
  if (section.de == null) return ''
  return section.a === section.de ? `p. ${section.de}` : `p. ${section.de}–${section.a}`
}

/** L'en-tete du sommaire : « N pages · tout est prêt » ou « N pages · k à compléter ». */
export function resumeRapport({ total, aCompleter }) {
  return `${total} page${total > 1 ? 's' : ''} · ${aCompleter ? `${aCompleter} à compléter` : 'tout est prêt'}`
}

/**
 * Une memoire par page : la meme valeur (au sens JSON) rend le meme objet,
 * pour qu'un apercu deja rendu ne soit pas relance a chaque saisie.
 */
export function memoireParPage() {
  const vues = new Map()
  return (n, valeur) => {
    const json = JSON.stringify(valeur)
    const deja = vues.get(n)
    if (deja && deja.json === json) return deja.valeur
    vues.set(n, { json, valeur })
    return valeur
  }
}
