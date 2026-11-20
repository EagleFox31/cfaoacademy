import { createContext, useContext } from 'react'

/**
 * Le compte rendu est consulté, pas modifié (un collègue tient le verrou,
 * ou personne ne l'a encore pris). Chaque écran garde sa navigation :
 * seuls les champs et les actions d'écriture se bloquent, pas les volets
 * qui s'ouvrent ni les pages qui se tournent.
 */
/**
 * Vrai quand l'ecran ne fait que lire. Hors ligne, la saisie ne reste
 * ouverte que pour celui qui tenait le verrou (ou qui creait le compte
 * rendu) : sans lui, on consulte seulement.
 */
export const enLectureSeule = (partage, verrou) => Boolean(partage) && (
  ['lecture', 'libre', 'perime'].includes(verrou?.mode)
  || (verrou?.mode === 'horsLigne' && !verrou.detient)
)

export const LectureSeule = createContext(false)

export const useLectureSeule = () => useContext(LectureSeule)
