import { useEffect, useRef } from 'react'

/**
 * La confirmation de suppression d'un brouillon, en fenetre modale native
 * (`<dialog>` : focus piege, Echap = Annuler). Elle nomme le compte rendu ;
 * « Annuler » rend la main a l'appelant, qui replace le focus.
 */
export default function ConfirmerSuppression({ ouvert, nom, enCours = false, onConfirmer, onAnnuler }) {
  const fenetre = useRef(null)
  const annuler = useRef(null)
  useEffect(() => {
    const d = fenetre.current
    if (!d?.showModal) return
    if (ouvert && !d.open) {
      d.showModal()
      annuler.current?.focus()
    } else if (!ouvert && d.open) d.close()
  }, [ouvert])

  return (
    <dialog ref={fenetre} className="crp-dialogue" aria-labelledby="crp-dialogue-titre"
      aria-describedby="crp-dialogue-texte"
      onCancel={e => { e.preventDefault(); if (!enCours) onAnnuler() }}>
      <h2 id="crp-dialogue-titre">Supprimer le brouillon ?</h2>
      <p id="crp-dialogue-texte">
        Le compte rendu <strong>{nom}</strong> sera effacé, pour vous et pour les autres formateurs de la session.
        Cette suppression est définitive.
      </p>
      <div className="crp-dialogue-actions">
        <button type="button" ref={annuler} className="crm-annuler" onClick={onAnnuler} disabled={enCours}>
          Annuler
        </button>
        <button type="button" className="crm-btn crm-btn--p" onClick={onConfirmer} disabled={enCours}>
          {enCours ? 'Suppression…' : 'Supprimer'}
        </button>
      </div>
    </dialog>
  )
}
