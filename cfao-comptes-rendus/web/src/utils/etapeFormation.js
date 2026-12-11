/**
 * L'etape 1 d'un compte rendu (`/compte-rendu/:id/formation`) : le type,
 * la fiche de la session, les portraits des stagiaires et la photo de
 * groupe. Fonctions pures : la page ne fait qu'afficher ce qu'elles
 * renvoient et poser les changements qu'elles calculent.
 */
import { CERTIFICATION, FORMATION, champsDeType, estCertification } from './certification'
import { nombreDeJours, periodeLongue } from './compteRendu'
import { formateursDeSession } from './filtresSessions'

/** Les deux types, et ce que le choix entraine a l'etape 4. */
export const TYPES = [
  { valeur: FORMATION, libelle: 'Formation', note: 'Étape 4 : tests sur 30, pratique sur 20, avis' },
  { valeur: CERTIFICATION, libelle: 'Certification', note: 'Étape 4 : modules sur 100, e-learning, avis' },
]

export const typeDe = b => (estCertification(b) ? CERTIFICATION : FORMATION)

/**
 * Ce que change le choix d'un type, ou null s'il ne change rien. Une
 * certification garde les modules deja saisis ; sinon elle part de ceux
 * du catalogue (meme regle que l'assistant).
 */
export function changementDeType(b, type) {
  if (!TYPES.some(t => t.valeur === type) || type === typeDe(b)) return null
  return type === CERTIFICATION && (b?.modules || []).length
    ? { type }
    : champsDeType(type, b?.codeFormation)
}

const majuscule = t => (t ? t[0].toUpperCase() + t.slice(1) : '')

/** La fiche de la session, en lecture seule : la session fait foi, le brouillon a defaut. */
export function ficheSession(b = {}, session = null) {
  const debut = session?.debut || b.debut
  const fin = session?.fin || b.fin || debut
  const lieu = session?.lieu || b.lieu || ''
  const pays = session?.pays || b.pays || ''
  const formateurs = b.formateurs?.length
    ? b.formateurs.map(f => f.nom).filter(Boolean)
    : formateursDeSession(session)
  return {
    intitule: session?.moduleFormation || b.intitule || '',
    code: session?.codeFormation || b.codeFormation || session?.codeSession || b.codeSession || '',
    marque: session?.marque || b.marque || '',
    dates: majuscule(periodeLongue(debut, fin)),
    jours: debut ? nombreDeJours({ debut, fin, nbJours: session?.nbJours }) : 0,
    lieu: pays && !lieu.includes(pays) ? [lieu, pays].filter(Boolean).join(', ') : lieu,
    formateurs: formateurs.join(', '),
  }
}

/** Le nom affiche d'un stagiaire. */
export const nomStagiaire = p => `${p?.prenom || ''} ${p?.nom || ''}`.trim() || 'Stagiaire sans nom'

/** Les initiales du rond vide : prenom puis nom. */
export function initiales(p) {
  const i = [p?.prenom, p?.nom].map(v => String(v || '').trim()[0] || '').join('')
  return i.toUpperCase() || '?'
}

/** « 3 portraits sur 21 » : les stagiaires dont le portrait est pose. */
export function compteurPortraits(participants = []) {
  const poses = participants.filter(p => p?.photo).length
  return { poses, total: participants.length, libelle: `${poses} portrait${poses > 1 ? 's' : ''} sur ${participants.length}` }
}

/** La liste des stagiaires, le portrait de l'un d'eux pose (ou retire avec null). */
export const avecPortrait = (participants = [], id, photo) => participants.map(p =>
  (String(p.id) === String(id) ? { ...p, photo } : p))

/** Une photo choisie dans le navigateur, au format du brouillon. */
export function nouvellePhoto(fichiers, prefixe, creerApercu = f => URL.createObjectURL(f)) {
  const image = Array.from(fichiers || []).find(f => f?.type?.startsWith('image/'))
  if (!image) return null
  return { id: `${prefixe}-${Date.now()}`, nom: image.name, apercu: creerApercu(image) }
}
