import { useEffect, useId, useRef } from 'react'
import '../../styles/cr.css'

/**
 * Une confirmation en fenetre modale native (`<dialog>` : focus piege,
 * Echap = Annuler) : `titre`, `texte`, libelle de l'action (`action`, puis
 * `actionEnCours` pendant `enCours`). Fermee par le navigateur sans `cancel`
 * (Chrome), elle vaut « Annuler ». Une fois fermee, le focus revient sur
 * `retour` (le bouton qui l'a ouverte). `ids` : identifiants du titre et du
 * texte, si la page les fixe (sinon generes).
 */
export default function Confirmer({
  ouvert, titre, texte, action, actionEnCours = action, enCours = false, onConfirmer, onAnnuler, retour, ids,
}) {
  const id = useId()
  const idTitre = ids?.titre || `${id}-titre`
  const idTexte = ids?.texte || `${id}-texte`
  const fenetre = useRef(null)
  const annuler = useRef(null)
  const voulueOuverte = useRef(ouvert)
  voulueOuverte.current = ouvert
  useEffect(() => {
    const d = fenetre.current
    if (!d?.showModal) return
    if (ouvert && !d.open) {
      d.showModal()
      annuler.current?.focus()
    } else if (!ouvert && d.open) d.close()
  }, [ouvert])

  return (
    <dialog ref={fenetre} className="crp-dialogue" role="alertdialog" aria-modal="true"
      aria-labelledby={idTitre} aria-describedby={idTexte}
      onCancel={e => { e.preventDefault(); if (!enCours) onAnnuler() }}
      onClose={() => {
        if (voulueOuverte.current && !enCours) onAnnuler()
        retour?.current?.focus()
      }}>
      <h2 id={idTitre}>{titre}</h2>
      <p id={idTexte}>{texte}</p>
      <div className="crp-dialogue-actions">
        <button type="button" ref={annuler} className="crm-annuler" onClick={onAnnuler} disabled={enCours}>
          Annuler
        </button>
        <button type="button" className="crm-btn crm-btn--p" onClick={onConfirmer} disabled={enCours}>
          {enCours ? actionEnCours : action}
        </button>
      </div>
    </dialog>
  )
}
