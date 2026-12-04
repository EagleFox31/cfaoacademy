/**
 * Le statut des cinq etapes d'un compte rendu, seule source pour la page du
 * compte rendu, la carte laterale des etapes et le bouton « Continuer ».
 *
 * Ce qui est rempli se juge ailleurs (`etapeRemplie` de l'assistant, synthese
 * des notes) : on le recoit en fonctions, pour rester pur et testable.
 *   - `remplie(cle)` : l'etape est complete (tout ce que son rendu affiche) ;
 *   - `entamee(cle)` : quelque chose y est deja saisi.
 *
 * Une etape est disponible jusqu'a la plus avancee deja atteinte, et au-dela
 * tant que les precedentes sont terminees : terminer l'etape 1 ouvre la 2
 * sans repasser par l'assistant.
 */
import { ETAPES, atteinteDe } from './etapesCompteRendu'

export const LIBELLES_ETAPE = {
  fait: 'Terminé',
  'en-cours': 'En cours',
  'a-faire': 'Pas commencé',
  indisponible: 'Pas encore disponible',
}

export function statutEtapes(b, { remplie = () => false, entamee = () => false } = {}) {
  const termine = !!b?.termine
  const fait = ETAPES.map(e => termine || (e.cle === 'rapport' ? false : !!remplie(e.cle)))
  const premiereOuverte = fait.indexOf(false)
  const limite = Math.max(atteinteDe(b), premiereOuverte === -1 ? ETAPES.length - 1 : premiereOuverte)
  return ETAPES.map((e, i) => {
    let statut
    if (fait[i]) statut = 'fait'
    else if (i > limite) statut = 'indisponible'
    else if (i < atteinteDe(b) || entamee(e.cle)) statut = 'en-cours'
    else statut = 'a-faire'
    return { ...e, index: i, statut, libelle: LIBELLES_ETAPE[statut], disponible: statut !== 'indisponible' }
  })
}

/** Le nombre d'etapes terminees. */
export const etapesTerminees = etapes => etapes.filter(e => e.statut === 'fait').length

/** L'etape ou reprendre : la premiere disponible non terminee, sinon le rapport. */
export function etapeAReprendre(etapes) {
  const i = etapes.findIndex(e => e.disponible && e.statut !== 'fait')
  return i === -1 ? etapes.length - 1 : i
}
