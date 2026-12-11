/**
 * Les regles de l'etape 2 « Les objectifs » (`/compte-rendu/:id/objectifs`).
 *
 * Le brouillon garde son format : `objectifs` est une liste de lignes
 * `{ code, intitule, texte }` ou une ligne vide separe deux groupes ; la
 * premiere ligne d'un groupe est un objectif, les suivantes ses sous-points
 * (c'est ainsi que le rapport les pose en marquage « Les deux »).
 * L'editeur travaille sur des elements `{ texte, sous, ref }` et reecrit ce
 * format a chaque modification.
 */
import { MAX_PHOTOS } from '../data/dispositions_photos'

export const MARQUAGES = [
  { valeur: 'puces', libelle: 'Tirets', note: 'Une puce devant chaque ligne.' },
  { valeur: 'romain', libelle: 'Numéros', note: 'Chaque ligne numérotée I, II, III.' },
  { valeur: 'mixte', libelle: 'Les deux', note: 'Objectifs numérotés, sous-points à tiret.' },
]

export const marquageDe = b => (MARQUAGES.some(m => m.valeur === b?.marquageObjectifs) ? b.marquageObjectifs : 'puces')

const plein = t => Boolean(String(t ?? '').trim())

// Cle de rendu stable d'un element ; jamais ecrite dans le brouillon.
let compteur = 0
const uid = () => `o${++compteur}`

/** Les lignes du brouillon → les elements de l'editeur. */
export function elementsDe(objectifs = []) {
  const lignes = objectifs || []
  const elements = []
  lignes.forEach((o, i) => {
    if (!plein(o?.texte)) return
    const sous = i > 0 && plein(lignes[i - 1]?.texte)
    elements.push({ texte: o.texte, sous, ref: o, uid: uid() })
  })
  return elements
}

const ligne = (e, texte = e.texte) => ({ code: '', intitule: '', ...(e.ref || {}), texte })
const SEPARATEUR = { code: '', intitule: '', texte: '' }

/**
 * Les elements de l'editeur → les lignes du brouillon. Un element vide n'est
 * pas ecrit (le rapport l'ignorerait) ; il reste dans l'editeur.
 */
export function lignesDe(elements = []) {
  const sortie = []
  elements.forEach(e => {
    if (!plein(e.texte)) return
    if (sortie.length && !e.sous) sortie.push({ ...SEPARATEUR })
    sortie.push(ligne(e))
  })
  return sortie
}

const ROMAINS = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'],
  [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
export function romain(n) {
  let reste = n
  let s = ''
  for (const [v, l] of ROMAINS) while (reste >= v) { s += l; reste -= v }
  return s
}

/**
 * Ce que le rapport recevra, element par element : `null` pour un element
 * vide (non ecrit), sinon s'il sera sous-point une fois les vides retires
 * (un sous-point sous un objectif vide rejoint l'objectif rempli precedent).
 */
function projection(elements) {
  const ecrits = elementsDe(lignesDe(elements))
  let k = 0
  return elements.map(e => (plein(e.texte) ? ecrits[k++].sous : null))
}

/**
 * La marque affichee devant chaque element, telle que le rapport la posera ;
 * aucune devant un element vide. Hors « Les deux », la liste est plate : les
 * sous-points comptent comme des lignes.
 */
export function marques(elements = [], marquage = 'puces') {
  let k = 0
  return projection(elements).map(sous => {
    if (sous === null) return ''
    if (marquage === 'puces') return '•'
    if (marquage === 'romain') return `${romain(++k)}.`
    return sous ? '–' : `${romain(++k)}.`
  })
}

/** Le nombre d'objectifs, au sens du rapport. */
export function nombreObjectifs(elements = [], marquage = 'puces') {
  return projection(elements).filter(sous => sous !== null && (marquage !== 'mixte' || !sous)).length
}

/** Le premier element n'est jamais un sous-point. */
const ancre = elements => (elements.length && elements[0].sous ? [{ ...elements[0], sous: false }, ...elements.slice(1)] : elements)

export const avecTexte = (elements, i, texte) => elements.map((e, j) => (j === i ? { ...e, texte } : e))
export const ajoute = elements => [...elements, { texte: '', sous: false, uid: uid() }]
export const retire = (elements, i) => ancre(elements.filter((_, j) => j !== i))
export const decale = (elements, i) => (i === 0 && !elements[0]?.sous ? elements
  : ancre(elements.map((e, j) => (j === i ? { ...e, sous: !e.sous } : e))))

/** Deplace l'element `de` a la place `vers`. */
export function deplace(elements, de, vers) {
  if (de === vers || vers < 0 || vers >= elements.length) return elements
  const suite = [...elements]
  const [pris] = suite.splice(de, 1)
  suite.splice(vers, 0, pris)
  return ancre(suite)
}

/** Les objectifs differents de leur origine (fiche catalogue), si elle est connue. */
export function modifiesDepuisOrigine(b) {
  const origine = b?.objectifsOrigine
  if (!Array.isArray(origine)) return null
  const texte = l => (l || []).map(o => String(o?.texte ?? '').trim()).join('\n').trim()
  return texte(origine) !== texte(b.objectifs)
}

/**
 * Les photos posees apres un ajout differe (mise a jour du brouillon) : au
 * plus `MAX_PHOTOS` ; `ecartees` sont les neuves qui n'ont plus de place,
 * dont l'apercu est a liberer.
 */
export function fusionPhotos(actuelles = [], neuves = [], max = MAX_PHOTOS) {
  const places = Math.max(0, max - actuelles.length)
  return { photos: [...actuelles, ...neuves.slice(0, places)], ecartees: neuves.slice(places) }
}

/** Les photos apres un ajout, au plus `max` (objectifs : `MAX_PHOTOS`). */
export function photosApresAjout(actuelles = [], fichiers, creerApercu = f => URL.createObjectURL(f), maintenant = Date.now(),
  max = MAX_PHOTOS) {
  const places = max - actuelles.length
  if (places <= 0) return actuelles
  const neuves = Array.from(fichiers || []).filter(f => f?.type?.startsWith('image/')).slice(0, places)
    .map((f, i) => ({ id: `${maintenant}-${i}`, nom: f.name, apercu: creerApercu(f), legende: '' }))
  return neuves.length ? [...actuelles, ...neuves] : actuelles
}

const SEPARATEUR_OBJECTIFS = /\r?\n|(?<=\.)\s+(?=[A-Z\u00C0-\u00DE])/
const PUCE_INITIALE = /^[-\u2022*\u2013]\s*/

/** Les objectifs d'un brouillon anterieur, repris ligne a ligne.
 *
 *  Les objectifs se saisissaient dans un paragraphe libre. Un brouillon
 *  commence avant ce changement garde ce texte : on le redecoupe en
 *  lignes plutot que de le perdre ou de le laisser invisible.
 */
export function objectifsInitiaux(b) {
  // Le rapport ne connait pas d'autre source : sa page « objectifs » reprend
  // elle-meme `textes.objectifs`.
  const texte = b.textes?.['objectifs.objectifs']
    ?? b.textes?.objectifs
    ?? ''
  // Une ligne par objectif, ou a defaut une phrase : le paragraphe
  // d'origine tenait souvent les deux formes.
  const lignes = String(texte)
    .split(SEPARATEUR_OBJECTIFS)
    .map(l => l.replace(PUCE_INITIALE, '').trim())
    .filter(Boolean)
  if (!lignes.length) return null
  return [...lignes.map(t => ({ code: '', intitule: '', texte: t })),
    { code: '', intitule: '', texte: '' }]
}

export { MAX_PHOTOS }
