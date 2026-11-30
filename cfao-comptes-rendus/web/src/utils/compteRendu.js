/**
 * Regles de calcul du compte rendu de formation.
 *
 * Les dates et la duree d'une session, et les libelles qui en
 * decoulent. Les calculs de notes vivent dans `baremeCfao`.
 */

/** Les jours ouvres (ni samedi ni dimanche) d'une session, bornes comprises. */
export function joursOuvres(session) {
  const d = new Date(session?.debut)
  const f = new Date(session?.fin)
  if (Number.isNaN(d.getTime()) || Number.isNaN(f.getTime())) return []
  const jours = []
  for (; d <= f; d.setUTCDate(d.getUTCDate() + 1)) {
    if (d.getUTCDay() % 6) jours.push(d.toISOString().slice(0, 10))
  }
  return jours
}

/** Une session dure 5 jours au plus, certification comprise (decision
 * du 06/11) : un groupe sur plusieurs semaines forme une session par
 * semaine. Le serveur applique la meme borne (`referentiel.JOURS_MAX`).
 */
export const JOURS_MAX = 5

/** Le nombre de jours d'une session, bornes comprises, week-ends exclus,
 * `JOURS_MAX` au plus. */
export function nombreDeJours(session) {
  const n = session?.nbJours || Math.max(1, joursOuvres(session).length)
  return Math.min(n, JOURS_MAX)
}

/** La derniere date de fin possible pour un debut donne : le
 * `JOURS_MAX`-ieme jour ouvre. `null` sans debut lisible. */
export function finMaximale(debut) {
  const d = new Date(debut)
  if (!debut || Number.isNaN(d.getTime())) return null
  let ouvres = d.getUTCDay() % 6 ? 1 : 0
  while (ouvres < JOURS_MAX) {
    d.setUTCDate(d.getUTCDate() + 1)
    if (d.getUTCDay() % 6) ouvres++
  }
  return d.toISOString().slice(0, 10)
}

/** Les dates d'une session, une par jour ouvre, au format ISO. */
export function joursDeSession(session) {
  const n = nombreDeJours(session)
  const ouvres = joursOuvres(session)
  const debut = new Date(session?.debut)
  return Array.from({ length: n }, (_, i) => {
    if (ouvres[i]) return { index: i + 1, date: ouvres[i] }
    // Au-dela des jours ouvres (planning plus long, session d'un
    // week-end) : les jours suivants du calendrier, comme avant.
    const d = new Date(debut)
    d.setDate(d.getDate() + i)
    return { index: i + 1, date: Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10) }
  })
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet',
  'août', 'septembre', 'octobre', 'novembre', 'décembre']

/** « 14 septembre 2026 » — le format des comptes rendus existants. */
export function dateLongue(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d)) return ''
  return `${d.getDate()} ${MOIS[d.getMonth()]} ${d.getFullYear()}`
}

/**
 * Le titre de couverture : « TS09-G2 : SYSTEMES DE CHASSIS ».
 *
 * Le code appartient au titre, pas au sous-titre : c'est ainsi que les
 * comptes rendus existants nomment la session, et c'est par la que le
 * lecteur la retrouve. Le sous-titre reste donc libre.
 *
 * Sans code, l'intitule tient seul le titre — on ne laisse pas trainer
 * un deux-points devant un titre orphelin.
 */
export function titreDeCouverture(code, intitule) {
  const c = (code || '').trim()
  const i = (intitule || '').trim()
  if (!c) return i
  if (!i) return c
  return `${c} : ${i}`
}

/** « du 14 au 18 septembre 2026 », en evitant de repeter le mois. */
export function periodeLongue(debut, fin) {
  if (!debut || !fin) return ''
  const d = new Date(debut)
  const f = new Date(fin)
  if (Number.isNaN(d) || Number.isNaN(f)) return ''
  if (d.getMonth() === f.getMonth() && d.getFullYear() === f.getFullYear()) {
    return `du ${d.getDate()} au ${f.getDate()} ${MOIS[f.getMonth()]} ${f.getFullYear()}`
  }
  return `du ${dateLongue(debut)} au ${dateLongue(fin)}`
}
