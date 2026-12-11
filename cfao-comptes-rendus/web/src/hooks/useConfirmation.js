import { useCallback, useRef, useState } from 'react'

/**
 * Une confirmation par la fenetre `Confirmer`, demandee comme une promesse :
 * `if (!await confirmer({ titre, texte, action })) return`. La page monte
 * `<Confirmer {...fenetre} />`. A la fermeture, le focus revient sur
 * `retour` (element, ou fonction qui le rend), par defaut l'element qui
 * avait le focus a la demande (le bouton presse) ; confirmee, il va sur
 * `apres` s'il est donne (le bouton presse peut disparaitre).
 */
export default function useConfirmation() {
  const [demande, setDemande] = useState(null)
  const cible = useRef(null)
  const confirmer = useCallback(d => new Promise(resoudre => {
    cible.current = d.retour || (typeof document !== 'undefined' ? document.activeElement : null)
    setDemande({ ...d, resoudre, ouvert: true })
  }), [])
  const repondre = ok => {
    if (ok && demande?.apres) cible.current = demande.apres
    demande?.resoudre(ok)
    setDemande(d => d && { ...d, ouvert: false })
  }
  const retour = { get current() { const r = cible.current; return typeof r === 'function' ? r() : r } }
  const fenetre = {
    ouvert: !!demande?.ouvert,
    titre: demande?.titre,
    texte: demande?.texte,
    action: demande?.action,
    retour,
    onAnnuler: () => repondre(false),
    onConfirmer: () => repondre(true),
  }
  return { confirmer, fenetre }
}
