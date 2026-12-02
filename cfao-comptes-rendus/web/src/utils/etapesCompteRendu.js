/**
 * Les etapes du compte rendu, et la lecture de l'etape d'un brouillon.
 *
 * Le parcours comptait quatre etapes (formation, notes, pages, completer) ;
 * il en compte cinq depuis D5. Un brouillon enregistre avant porte un
 * numero sur quatre : sans `parcours: 5`, il se lit par correspondance.
 */
export const ETAPES = [
  { cle: 'session', titre: 'La formation', resume: 'Session, participants', court: 'la formation' },
  { cle: 'objectifs', titre: 'Les objectifs', resume: 'Un objectif par ligne', court: 'les objectifs' },
  { cle: 'journees', titre: 'Les journées', resume: 'Le déroulé jour par jour', court: 'les journées' },
  { cle: 'resultats', titre: 'Les évaluations', resume: 'Notes et satisfaction', court: 'les évaluations' },
  { cle: 'rapport', titre: 'Le rapport', resume: 'Pages, photos, PowerPoint', court: 'le rapport' },
]

export const PARCOURS = 5

// Ancien numero -> nouveau : formation, notes -> evaluations, pages et
// completer -> rapport.
const ANCIENNES = [0, 3, 4, 4]

const borne = n => Math.max(0, Math.min(Number.isInteger(n) ? n : 0, ETAPES.length - 1))
const lire = (b, n) => borne(b?.parcours === PARCOURS ? n : ANCIENNES[n] ?? 0)

/** Etape ou le brouillon a ete laisse. */
export const etapeDe = b => lire(b, b?.phase ?? 0)

/** Etape la plus avancee deja atteinte. */
export const atteinteDe = b => Math.max(etapeDe(b), lire(b, b?.atteinte ?? b?.phase ?? 0))

/** Le brouillon, numerote sur le parcours actuel. */
export function normaliser(b) {
  if (b?.parcours === PARCOURS) return b
  return { ...b, phase: etapeDe(b), atteinte: atteinteDe(b), parcours: PARCOURS }
}

/** Le brouillon a enregistrer, laisse a l'etape `p`. */
export function avecEtape(b, p) {
  return { ...b, phase: borne(p), atteinte: Math.max(borne(p), atteinteDe(b)), parcours: PARCOURS }
}
