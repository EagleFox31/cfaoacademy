/**
 * La page d'un compte rendu (`/compte-rendu/:id`) : etat des journees,
 * resume de chaque etape et bouton « Continuer ». Fonctions pures : la page
 * ne fait qu'afficher ce qu'elles renvoient.
 */
import { joursDeSession } from './compteRendu'
import { etapeAReprendre } from './statutEtapes'

const rempli = v => String(v ?? '').trim() !== ''
const lignes = v => (v || []).some(rempli)

/**
 * Les blocs d'une journee, dans l'ordre de sa page : seule source de ce qui
 * la rend terminee (la verification du rapport s'en sert aussi).
 */
export function blocsDuJour(b, n) {
  const j = b?.jours?.[n] || {}
  return [
    { cle: 'thematiques', libelle: 'les thématiques', fait: lignes(j.thematiques) },
    { cle: 'forts', libelle: 'les points forts', fait: lignes(j.forts) },
    { cle: 'ameliorations', libelle: 'les points d’amélioration', fait: lignes(j.ameliorations) },
    { cle: 'photos', libelle: 'les photos', fait: (b?.photos?.[`jour-${n}`] || []).length > 0 },
  ]
}

const JOURS_SEMAINE = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']

/** « Jour 2 · mardi 24/11 » ; sans date lisible, « Jour 2 ». */
export function libelleJour(n, iso) {
  const [a, m, j] = String(iso || '').slice(0, 10).split('-').map(Number)
  if (!a || !m || !j) return `Jour ${n}`
  const jour = JOURS_SEMAINE[new Date(Date.UTC(a, m - 1, j)).getUTCDay()]
  return `Jour ${n} · ${jour} ${String(j).padStart(2, '0')}/${String(m).padStart(2, '0')}`
}

/**
 * Les journees de la session : `{ n, libelle, statut, faits, total }`,
 * statut `fait` / `en-cours` / `a-faire`. Le jour courant (`courant`) est le
 * premier non termine ; aucun quand tout est termine.
 */
export function journeesDe(b, session) {
  const jours = joursDeSession(session).map(({ index: n, date }) => {
    const blocs = blocsDuJour(b, n)
    const faits = blocs.filter(x => x.fait).length
    const statut = faits === blocs.length ? 'fait' : faits ? 'en-cours' : 'a-faire'
    return { n, libelle: libelleJour(n, date), statut, faits, total: blocs.length, courant: false }
  })
  const i = jours.findIndex(j => j.statut !== 'fait')
  if (i !== -1) jours[i].courant = true
  return jours
}

/** « 1 journée sur 5 terminée » */
export function resumeJournees(jours) {
  const f = jours.filter(j => j.statut === 'fait').length
  return `${f} journée${f > 1 ? 's' : ''} sur ${jours.length} terminée${f > 1 ? 's' : ''}`
}

/** « 2 blocs terminés sur 4 » */
export const resumeBlocs = j =>
  `${j.faits} ${j.faits > 1 ? 'blocs terminés' : 'bloc terminé'} sur ${j.total}`

/** Le nombre d'objectifs saisis, en mots ; null sans objectif. */
export function resumeObjectifs(b) {
  const n = (b?.objectifs || []).filter(o => rempli(o?.texte)).length
  if (!n) return null
  return `${n} objectif${n > 1 ? 's' : ''} pédagogique${n > 1 ? 's' : ''}`
}

/**
 * Le bouton principal : ou reprendre, et ce qu'il dit.
 * `{ libelle, etape }` (etape 1 a 5) ; `jour` quand il mene a une journee.
 *  - compte rendu termine : « Voir le rapport » ;
 *  - rien encore enregistre : « Commencer » ;
 *  - reprise aux journees : « Continuer : jour N » ;
 *  - sinon « Continuer : <l'etape> ».
 */
export function actionPrincipale({ etapes, jours = [], termine = false, commence = false }) {
  if (termine) return { libelle: 'Voir le rapport', etape: etapes.length }
  if (!commence) return { libelle: 'Commencer', etape: 1 }
  const i = etapeAReprendre(etapes)
  const e = etapes[i]
  const jour = e.cle === 'journees' ? jours.find(j => j.courant) : null
  if (jour) return { libelle: `Continuer : jour ${jour.n}`, etape: i + 1, jour: jour.n }
  return { libelle: `Continuer : ${e.court}`, etape: i + 1 }
}
