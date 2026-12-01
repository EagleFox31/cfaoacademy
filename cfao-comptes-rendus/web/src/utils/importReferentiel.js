import { adresse } from '../lib/adresse'

/**
 * Import du référentiel des formations (fichier Excel des participants).
 *
 * Sans `appliquer`, le service fait un essai à blanc : il rend le rapport
 * de ce qui changerait sans rien écrire. Avec `appliquer`, il écrit et rend
 * le même rapport (`etat: 'applique'`). Un refus d'accès rend `null` ;
 * un fichier refusé lève une erreur portant le message du service.
 */
const ROUTE = adresse('/cr-donnees/referentiel/import')

export const TAILLE_MAX = 10 * 1024 * 1024

export async function importerReferentiel(fichier, { appliquer = false } = {}) {
  const corps = new FormData()
  corps.append('fichier', fichier)
  if (appliquer) corps.append('appliquer', '1')
  const r = await fetch(ROUTE, { method: 'POST', body: corps })
  if (r.status === 401 || r.status === 403) return null
  if (!r.ok) {
    let message = ''
    try { message = (await r.json()).erreur || '' } catch { /* corps illisible */ }
    throw new Error(message || `import impossible (${r.status})`)
  }
  return r.json()
}

/** Libellés des anomalies du rapport, dans la langue de l'écran. */
export const LIBELLES_ANOMALIES = {
  ligne_ignoree: 'Ligne ignorée',
  valeur_trop_longue: 'Valeur trop longue',
  pays_inconnu: 'Pays inconnu',
  libelle_different: 'Libellé différent',
  session_du_planning: 'Session du planning',
  stagiaire_absent_du_fichier: 'Stagiaire absent du fichier',
  reference_vide: 'Référence vide',
  references_multiples: 'Plusieurs références',
  libelles_multiples: 'Plusieurs libellés',
}

export const libelleAnomalie = type => LIBELLES_ANOMALIES[type] || type

/** Les compteurs du rapport, dans l'ordre de lecture de l'écran. */
export function chiffresRapport(r) {
  return [
    ['Lignes lues', r.lignes_lues],
    ['Sessions à créer', r.sessions_a_creer],
    ['Sessions à mettre à jour', r.sessions_a_mettre_a_jour],
    ['Sessions inchangées', r.sessions_inchangees],
    ['Formations à créer', r.formations_a_creer],
    ['Stagiaires à créer', r.stagiaires_a_creer],
    ['Inscriptions à créer', r.inscriptions_a_creer],
  ].map(([libelle, valeur]) => [libelle, valeur ?? 0])
}

/** Un import qui ne change rien ne propose pas « Appliquer ». */
export const rienAChanger = r =>
  !(r.sessions_a_creer || r.sessions_a_mettre_a_jour || r.formations_a_creer ||
    r.stagiaires_a_creer || r.inscriptions_a_creer)

export const ETATS_SESSION = { a_creer: 'À créer', a_mettre_a_jour: 'À mettre à jour', inchangee: 'Inchangée' }
