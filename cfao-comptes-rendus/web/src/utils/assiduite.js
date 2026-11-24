/**
 * Assiduité d'un stagiaire d'après les appels validés (lot L5).
 *
 * Le serveur la calcule (`comptes_rendus/assiduite.py`) : cet utilitaire ne fait
 * que la montrer et aligner un brouillon sur elle. Des effectifs seulement :
 * jamais de taux ni de comparaison entre stagiaires.
 */

const releve = a => Boolean(a && a.jours > 0)

const retardsEn = n => `${n} retard${n > 1 ? 's' : ''}`

/** « 4 / 5 j dont 1 retard » ; null sans jour relevé. */
export function libelleAssiduite(a) {
  if (!releve(a)) return null
  return `${a.presences} / ${a.jours} j${a.retards ? ` dont ${retardsEn(a.retards)}` : ''}`
}

/** « 4 / 5 jours, dont 1 retard » pour le rapport ; null sans jour relevé. */
export function libelleAssiduiteRapport(a) {
  if (!releve(a)) return null
  return `${a.presences} / ${a.jours} jour${a.jours > 1 ? 's' : ''}${a.retards ? `, dont ${retardsEn(a.retards)}` : ''}`
}

/** Présence d'un stagiaire retrouvé dans un fichier importé : l'appel, s'il l'a relevé,
 *  garde la main (le serveur la réimposerait à l'enregistrement) ; sinon présent. */
export const presentSaufAppel = p => (releve(p?.assiduite) ? p.assiduite.presences > 0 : true)

// Comme `import_referentiel.normaliser` côté serveur : sans accents ni casse ni ponctuation.
const cle = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const cleNom = p => `${cle(p?.nom)}|${cle(p?.prenom)}`

/** Le participant de session d'un stagiaire du brouillon : par identifiant, sinon par nom
 *  s'il est seul à le porter (même rapprochement que `reimposer`). */
function retrouveur(participantsSession) {
  const liste = participantsSession || []
  const parId = new Map(liste.map(s => [String(s.id), s]))
  const parNom = new Map()
  liste.forEach(s => parNom.set(cleNom(s), parNom.has(cleNom(s)) ? null : s))
  return p => parId.get(String(p.id)) || parNom.get(cleNom(p)) || null
}

/** Vrai si `a` est plus récente que `b` (marqueur `maj` du serveur, ISO). */
const plusRecente = (a, b) => !releve(b) || String(a.maj ?? '') > String(b.maj ?? '')

/**
 * Le brouillon aligné sur l'appel : pour chaque stagiaire relevé, l'assiduité la plus
 * récente (marqueur `maj`) est reportée et présent = au moins une présence.
 * Jamais de retour en arrière ni de retrait : une liste de sessions plus ancienne que le
 * brouillon (déjà réimposé par le serveur) ne change rien. Le serveur (`reimposer`)
 * reste seul juge à chaque enregistrement.
 * Rend le même objet quand rien ne change : se rejoue sans boucle d'enregistrement.
 */
export function alignerSurAppel(brouillon, participantsSession) {
  const liste = brouillon?.participants
  if (!Array.isArray(liste)) return brouillon
  const trouver = retrouveur(participantsSession)
  let change = false
  const participants = liste.map(p => {
    const lue = trouver(p)?.assiduite
    const a = releve(lue) && plusRecente(lue, p.assiduite) ? lue : p.assiduite
    if (!releve(a)) return p
    const present = a.presences > 0
    if (p.present === present && a === p.assiduite) return p
    change = true
    return { ...p, present, assiduite: { ...a } }
  })
  return change ? { ...brouillon, participants } : brouillon
}
