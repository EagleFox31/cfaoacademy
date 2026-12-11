/**
 * Les regles des deux pages de l'etape 4 : « Les notes des tests »
 * (`/compte-rendu/:id/notes`) et « L'avis des stagiaires » (`/avis`).
 * Aucun classement : des effectifs et des moyennes de groupe seulement.
 */
import { CRITERES_ACCUEIL, CRITERES_FORMATION, reponsesRetenues, syntheseSatisfaction } from './satisfactionCfao'
import { COLONNES_NOTES, convertirNote } from './baremeCfao'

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

/**
 * Le mode d'un bloc de l'etape 4 : `null` replie sur sa synthese, `'voir'`
 * sans saisie, `'modifier'` en saisie. `choisi` : le choix de l'utilisateur
 * (`undefined` tant qu'il n'a rien choisi). Complet, le bloc s'ouvre replie ;
 * incomplet, en saisie (en consultation s'il est en lecture seule).
 */
export function modeBloc(choisi, complet, lecture) {
  let mode = choisi !== undefined ? choisi : complet ? null : lecture ? 'voir' : 'modifier'
  if (!complet) mode = lecture ? 'voir' : 'modifier'
  if (lecture && mode === 'modifier') mode = 'voir'
  return mode
}

/**
 * Les notes des tests passees des points au pourcentage (`versPct`) ou
 * l'inverse ; `points` : les baremes en points de chaque epreuve.
 */
export function convertirNotes(participants, versPct, points) {
  return (participants || []).map(p => {
    const q = { ...p }
    for (const col of COLONNES_NOTES) {
      const max = points[col.bareme]
      q[col.champ] = versPct ? convertirNote(p[col.champ], max, 100) : convertirNote(p[col.champ], 100, max)
    }
    return q
  })
}

/** Les participants sans les notes de `qui` (un participant), ou de tous les presents (`null`). */
export function effacerNotesDe(participants, qui, certif = false) {
  const vide = p => (certif
    ? { ...p, notesModules: {}, elearning: {} }
    : { ...p, entreeBrut: '', sortieTheoBrut: '', sortiePratBrut: '' })
  return (participants || []).map(x => ((qui ? x.id === qui.id : x.present !== false) ? vide(x) : x))
}

/**
 * Effacer les notes de `qui` (ou de tous) : `annulable` garde l'etat a
 * restaurer pour le bandeau « Annuler », `appliquer` met le brouillon a jour.
 */
export function effacement(b, qui, certif = false, nom = '') {
  return {
    annulable: {
      texte: qui ? `Notes de ${nom} effacées.` : 'Toutes les notes sont effacées.',
      avant: { participants: b.participants },
    },
    appliquer: v => ({
      participants: effacerNotesDe(v.participants, qui, certif),
      reinitialiseLe: new Date().toISOString(),
    }),
  }
}

/** Dernier stagiaire, « Étape suivante » : l'etape 4 est au moins atteinte… */
export const phaseApresAvis = p => Math.max(p || 0, 4)
/** …et on ne va a l'etape 5 qu'une fois la phase enregistree. */
export const allerALEtape5 = (demande, phase) => Boolean(demande) && phase >= 4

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
    nbValides: valides,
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
  // Accueil desactive : ses reponses ne comptent pas dans son taux.
  const retenues = reponsesRetenues(b)
  const s = syntheseSatisfaction(Object.fromEntries(presents
    .filter(p => retenues[p.id]).map(p => [p.id, retenues[p.id]])))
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
