import { lazy } from 'react'

/**
 * Les pages chargees a la demande (hors du premier fichier JS) : les etapes
 * du compte rendu, l'administration et le journal. Un `import()` deja fait
 * n'est pas refait : prechargees, elles s'ouvrent sans attente.
 */
export const CHARGEURS = {
  EtapeFormation: () => import('../pages/EtapeFormation'),
  EtapeObjectifs: () => import('../pages/EtapeObjectifs'),
  EtapeJour: () => import('../pages/EtapeJour'),
  EtapeNotes: () => import('../pages/EtapeNotes'),
  EtapeAvis: () => import('../pages/EtapeAvis'),
  EtapeRapport: () => import('../pages/EtapeRapport'),
  Administration: () => import('../pages/Administration'),
  JournalErreurs: () => import('../pages/JournalErreurs'),
}

/** Les etapes, ouvertes par tous les formateurs : prechargees une fois le module affiche. */
export const ETAPES = ['EtapeFormation', 'EtapeObjectifs', 'EtapeJour', 'EtapeNotes', 'EtapeAvis', 'EtapeRapport']

export const aLaDemande = nom => lazy(CHARGEURS[nom])

/** Charge les pages `noms` en arriere-plan ; un echec (hors connexion) est rejoue a l'ouverture. */
export function precharger(noms, chargeurs = CHARGEURS) {
  for (const nom of noms) chargeurs[nom]?.().catch(() => {})
}

/** Prechargement des etapes quand le navigateur est libre (apres le premier affichage). */
export function prechargerEtapesAuRepos(fenetre = globalThis) {
  const lancer = () => precharger(ETAPES)
  if (typeof fenetre.requestIdleCallback === 'function') {
    const n = fenetre.requestIdleCallback(lancer, { timeout: 2000 })
    return () => fenetre.cancelIdleCallback?.(n)
  }
  const t = setTimeout(lancer, 200)
  return () => clearTimeout(t)
}

/** Props d'un lien : la page `nom` se charge des le survol ou le focus, avant le clic. */
export function surApproche(nom) {
  const charger = () => precharger([nom])
  return { onMouseEnter: charger, onFocus: charger, onTouchStart: charger }
}
