/**
 * Les regles des deux pages de l'etape 4 : « Les notes des tests »
 * (`/compte-rendu/:id/notes`) et « L'avis des stagiaires » (`/avis`).
 * Aucun classement : des effectifs et des moyennes de groupe seulement.
 */
import { CRITERES_ACCUEIL, CRITERES_FORMATION, syntheseSatisfaction } from './satisfactionCfao'

/** Les stagiaires presents : les seuls notes et interroges. */
export const presentsDe = b => (b?.participants || []).filter(p => p.present !== false)

/**
 * Le badge d'un bloc a compter (notes, questionnaires) : rien → « Pas
 * commencé », tout → « Terminé », sinon « n sur N ». `entame` : une saisie
 * partielle sans aucun element complet compte deja comme commencee.
 */
export function badgeCompte(n, total, entame = false) {
  if (total > 0 && n >= total) return { statut: 'termine', libelle: 'Terminé' }
  if (n > 0 || entame) return { statut: 'en_cours', libelle: `${n} sur ${total}` }
  return { statut: 'a_rediger', libelle: 'Pas commencé' }
}

const rempli = v => String(v ?? '').trim() !== ''

/** Au moins une note saisie (tests ou modules de certification). */
export function notesEntamees(b, certif = false) {
  return presentsDe(b).some(p => (certif
    ? Object.values(p.notesModules || {}).some(rempli) || Object.values(p.elearning || {}).some(rempli)
    : [p.entreeBrut, p.sortieTheoBrut, p.sortiePratBrut].some(rempli)))
}

/** L'etat du bloc « Les notes », depuis la synthese du compte rendu. */
export function etatNotes(b, synthese, certif = false) {
  const saisis = synthese?.saisis ?? 0
  const effectif = synthese?.effectif ?? 0
  return {
    saisis,
    effectif,
    complet: !!synthese?.complet,
    badge: badgeCompte(saisis, effectif, notesEntamees(b, certif)),
  }
}

/** Les chiffres de la synthese repliee des notes (aucun rang). */
export function chiffresNotes(synthese, certif = false) {
  const saisis = synthese?.saisis ?? 0
  const valides = certif ? (synthese?.reussis ?? 0) : saisis - (synthese?.enRetrait ?? 0)
  return {
    notes: `${saisis}/${synthese?.effectif ?? 0}`,
    moyenne: synthese?.scoreFinal ?? null,
    valides: `${valides} sur ${saisis}`,
  }
}

/**
 * L'etat du questionnaire d'un stagiaire : « saisi » quand les sept
 * criteres de la formation sont remplis (l'accueil est facultatif),
 * « entame » des la premiere reponse, sinon « vide ».
 */
export function etatQuestionnaire(reponses) {
  const r = reponses || {}
  if (CRITERES_FORMATION.every(c => r[c.cle])) return 'saisi'
  if ([...CRITERES_FORMATION, ...CRITERES_ACCUEIL].some(c => r[c.cle])) return 'entame'
  return 'vide'
}

/** L'etat du bloc « Les questionnaires » et ses chiffres de synthese. */
export function etatAvis(b) {
  const presents = presentsDe(b)
  const toutes = b?.satisfaction || {}
  const etats = presents.map(p => etatQuestionnaire(toutes[p.id]))
  const saisis = etats.filter(e => e === 'saisi').length
  // Les absents ne comptent pas dans la satisfaction du groupe.
  const s = syntheseSatisfaction(Object.fromEntries(presents
    .filter(p => toutes[p.id]).map(p => [p.id, toutes[p.id]])))
  return {
    saisis,
    effectif: presents.length,
    complet: presents.length > 0 && saisis === presents.length,
    badge: badgeCompte(saisis, presents.length, etats.includes('entame')),
    formation: s.formation,
    accueil: s.accueil,
  }
}

/** Le stagiaire a ouvrir par defaut : le premier dont le questionnaire n'est pas saisi. */
export function stagiaireParDefaut(b) {
  const presents = presentsDe(b)
  const p = presents.find(x => etatQuestionnaire(b?.satisfaction?.[x.id]) !== 'saisi') || presents[0]
  return p ? p.id : null
}

/** Les initiales d'un stagiaire : « Awa Diallo » → « AD ». */
export const initialesDe = p => [p?.prenom, p?.nom]
  .map(s => String(s ?? '').trim().charAt(0).toUpperCase()).join('') || '?'

const virgule = v => String(v).replace('.', ',')

/** Un progres en points de pourcentage, arrondi : « +12 pts », « −3 pts », « — ». */
export const progresEnPoints = v => (v == null ? '—' : `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v))} pts`)

/** Une moyenne en pourcentage ramenee au bareme de la colonne : 50 % de 30 → « 15 ». */
export const moyenneAuBareme = (pct, bareme) => (pct == null ? '—' : virgule(Math.round(pct * bareme / 10) / 10))

/** Une note finale : « 72 % », « — ». */
export const noteFinale = v => (v == null ? '—' : `${Math.round(v)} %`)

/**
 * L'etat d'une ligne du tableau des notes (`calcul` : `calculer` du bareme) :
 * Valide / Non valide au seuil, « En attente » s'il manque une epreuve de
 * sortie (`manque` les nomme), rien si aucune note.
 */
export function etatLigneNote(p, calcul) {
  const entame = [p?.entreeBrut, p?.sortieTheoBrut, p?.sortiePratBrut].some(rempli)
  if (calcul?.scoreFinal != null) {
    return calcul.valide ? { libelle: 'Validé', ton: 'ok', manque: [] } : { libelle: 'Non validé', ton: 'ko', manque: [] }
  }
  if (!entame) return { libelle: '', ton: null, manque: [] }
  const manque = [
    !rempli(p?.sortieTheoBrut) && 'la sortie théorie',
    !rempli(p?.sortiePratBrut) && 'la pratique',
  ].filter(Boolean)
  return { libelle: 'En attente', ton: 'attente', manque }
}

/** Le pied de la note finale : « 12 validés sur 14 notés ». */
export const piedValides = (valides, notes) => (notes
  ? `${valides} validé${valides > 1 ? 's' : ''} sur ${notes} noté${notes > 1 ? 's' : ''}`
  : 'Aucun stagiaire noté')
