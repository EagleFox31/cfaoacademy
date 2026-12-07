/**
 * La page d'un compte rendu (`/compte-rendu/:id`) : etat des journees,
 * resume de chaque etape et bouton « Continuer ». Fonctions pures : la page
 * ne fait qu'afficher ce qu'elles renvoient.
 */
import { joursDeSession } from './compteRendu'
import { etapeAReprendre } from './statutEtapes'
import { statutJour } from './journees'
import { jourDAppel } from './appelQuotidien'

const rempli = v => String(v ?? '').trim() !== ''

const JOURS_SEMAINE = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']

/** « Jour 2 · mardi 24/11 » ; sans date lisible, « Jour 2 ». */
export function libelleJour(n, iso) {
  const [a, m, j] = String(iso || '').slice(0, 10).split('-').map(Number)
  if (!a || !m || !j) return `Jour ${n}`
  const jour = JOURS_SEMAINE[new Date(Date.UTC(a, m - 1, j)).getUTCDay()]
  return `Jour ${n} · ${jour} ${String(j).padStart(2, '0')}/${String(m).padStart(2, '0')}`
}

/**
 * Les journees de la session : `{ n, libelle, statut, faits, total, appel, textes }`
 * (voir `statutJour`). `joursAppel` : les jours d'appel lus (`lireJours`), le
 * jour N prend le N-ieme ; null (saisie libre, attente, echec) : sans appel.
 * Le jour courant (`courant`) est le premier non termine ; aucun quand tout
 * est termine.
 */
export function journeesDe(b, session, joursAppel = null) {
  const jours = joursDeSession(session).map(({ index: n, date }) => ({
    n, date, libelle: libelleJour(n, date), ...statutJour(b, jourDAppel(joursAppel, n) || null, n), courant: false,
  }))
  const i = jours.findIndex(j => j.statut !== 'fait')
  if (i !== -1) jours[i].courant = true
  return jours
}

/**
 * La page d'un jour s'ouvre quand l'etape 3 est atteinte, ou, pour une
 * session du referentiel, des que ce jour a commence (decision du 07/12) :
 * l'appel se fait le jour meme, avant que l'etape 2 soit finie.
 * `aujourdhui` : date ISO (`aujourdhuiIso`).
 */
export const jourAccessible = (j, { etapeDisponible = false, referentiel = false, aujourdhui = '' } = {}) =>
  etapeDisponible || (referentiel && !!j?.date && !!aujourdhui && j.date <= aujourdhui)

/**
 * Le jour a ouvrir quand on arrive aux journees sans jour precis : le jour
 * courant (premier non termine) s'il s'ouvre, sinon le dernier qui s'ouvre
 * (tout termine : le dernier jour) ; null si aucun.
 */
export function jourParDefautDe(jours, ouvert = () => true) {
  const courant = jours.find(j => j.courant)
  if (courant && ouvert(courant)) return courant.n
  const ouverts = jours.filter(ouvert)
  return ouverts.length ? ouverts[ouverts.length - 1].n : null
}

/** « Jour 2 sur 5 · mardi 24/11 » : le titre de la page d'un jour. */
export function titreJour(n, total, iso) {
  const l = libelleJour(n, iso)
  return `Jour ${n} sur ${total}${l.slice(`Jour ${n}`.length)}`
}

/** « Jour 2 · 24/11 » et « mardi » a part : une ligne du sommaire des journees. */
export function libelleCourtJour(n, iso) {
  const [, suite] = libelleJour(n, iso).split(' · ')
  if (!suite) return { court: `Jour ${n}`, jourSemaine: '' }
  const [jourSemaine, date] = suite.split(' ')
  return { court: `Jour ${n} · ${date}`, jourSemaine }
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
 * Le bouton principal : ou reprendre, et ce qu'il dit. `{ libelle, etape }`
 * (etape 1 a 5) :
 *  - compte rendu termine : « Voir le rapport » ;
 *  - qui ne peut pas rediger (lecteur, compte rendu tenu par un autre) :
 *    « Consulter », a l'etape ou il en est ;
 *  - rien encore enregistre : « Commencer » ;
 *  - sinon « Continuer : <l'etape> ». Les journees s'ouvrent ensemble (pas
 *    de jour precis) tant que la page d'une journee n'existe pas (T3).
 */
export function actionPrincipale({ etapes, termine = false, commence = false, auteur = true }) {
  if (termine) return { libelle: 'Voir le rapport', etape: etapes.length }
  if (!auteur) return { libelle: 'Consulter', etape: etapeAReprendre(etapes) + 1 }
  if (!commence) return { libelle: 'Commencer', etape: 1 }
  const i = etapeAReprendre(etapes)
  return { libelle: `Continuer : ${etapes[i].court}`, etape: i + 1 }
}
