/**
 * Les nombres de l'accueil du module, tires des lignes de la liste
 * (`lignesComptesRendus`) : l'accueil et les onglets comptent toujours
 * la meme chose (D17).
 */
import { compteurs } from './listeComptesRendus'

const plusRecent = (lignes, cle) => lignes.reduce((m, l) => (l[cle] && l[cle] > m ? l[cle] : m), '')

export function resumeAccueil(lignes = []) {
  const n = compteurs(lignes)
  return {
    aRediger: n.a_rediger,
    enCours: n.en_cours,
    termines: n.termine,
    // Pour « le dernier modifié il y a 2 jours » ; '' si aucun.
    dernierEnCours: plusRecent(lignes.filter(l => l.statut === 'en_cours'), 'modifieLe'),
    dernierTermine: plusRecent(lignes.filter(l => l.statut === 'termine'), 'termineLe'),
  }
}

/** « il y a 2 jours », pour situer une date sans l'afficher brute. */
export function venuDe(iso, maintenant = Date.now()) {
  const jours = Math.floor((maintenant - new Date(iso).getTime()) / 86400000)
  if (jours <= 0) return "aujourd'hui"
  if (jours === 1) return 'hier'
  if (jours < 14) return `il y a ${jours} jours`
  return `il y a ${Math.round(jours / 7)} semaines`
}
