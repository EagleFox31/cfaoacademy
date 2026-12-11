/**
 * Le statut des cinq etapes d'un compte rendu, seule source pour la page du
 * compte rendu, la carte laterale des etapes et le bouton « Continuer ».
 *
 * Ce qui est rempli se juge ailleurs (`etapeRemplie` de l'assistant, synthese
 * des notes) : on le recoit en fonctions, pour rester pur et testable.
 *   - `remplie(cle)` : l'etape est complete (tout ce que son rendu affiche) ;
 *   - `entamee(cle)` : quelque chose y est deja saisi.
 *
 * Une etape est terminee remplie et deja depassee, ou remplie sur un compte
 * rendu commence (`modifieLe`) : ce que la session apporte d'elle-meme ne
 * suffit pas a terminer un compte rendu jamais ouvert.
 *
 * Une etape est disponible jusqu'a la plus avancee deja atteinte, et au-dela
 * tant que les precedentes sont terminees : terminer l'etape 1 ouvre la 2
 * sans repasser par l'assistant (`limiteDe`).
 */
import { ETAPES, atteinteDe } from './etapesCompteRendu'

export const LIBELLES_ETAPE = {
  fait: 'Terminé',
  'en-cours': 'En cours',
  'a-faire': 'Pas commencé',
  indisponible: 'Pas encore disponible',
}

// `termine` : `compteRenduTermine` (date de fin et aucune page a remplir),
// fourni par l'appelant qui connait la session ; a defaut, la marque `termine`
// d'un resume de la liste.
function etapesFaites(b, remplie, termine = b?.termine) {
  if (termine) return ETAPES.map(() => true)
  const atteinte = atteinteDe(b)
  const commence = Boolean(b?.modifieLe)
  return ETAPES.map((e, i) => e.cle !== 'rapport' && (i < atteinte || commence) && !!remplie(e.cle))
}

/** L'index de la derniere etape disponible (0 a 4). */
export function limiteDe(b, remplie = () => false, termine = b?.termine) {
  const premiereOuverte = etapesFaites(b, remplie, termine).indexOf(false)
  return Math.max(atteinteDe(b), premiereOuverte === -1 ? ETAPES.length - 1 : premiereOuverte)
}

export function statutEtapes(b, { remplie = () => false, entamee = () => false, termine = b?.termine } = {}) {
  const fait = etapesFaites(b, remplie, termine)
  const limite = limiteDe(b, remplie, termine)
  return ETAPES.map((e, i) => {
    let statut
    if (fait[i]) statut = 'fait'
    else if (i > limite) statut = 'indisponible'
    else if (i < atteinteDe(b) || entamee(e.cle)) statut = 'en-cours'
    else statut = 'a-faire'
    return { ...e, index: i, statut, libelle: LIBELLES_ETAPE[statut], disponible: statut !== 'indisponible' }
  })
}

/**
 * L'etape a ouvrir dans l'assistant pour `voulue` (index demande) : seulement
 * au-dela de l'etape affichee et jusqu'a la derniere disponible ; sinon null.
 */
export function etapeAOuvrir(voulue, phase, limite) {
  return Number.isInteger(voulue) && voulue > phase && voulue <= limite ? voulue : null
}

/** Le nombre d'etapes terminees. */
export const etapesTerminees = etapes => etapes.filter(e => e.statut === 'fait').length

/** L'etape ou reprendre : la premiere disponible non terminee, sinon le rapport. */
export function etapeAReprendre(etapes) {
  const i = etapes.findIndex(e => e.disponible && e.statut !== 'fait')
  return i === -1 ? etapes.length - 1 : i
}
