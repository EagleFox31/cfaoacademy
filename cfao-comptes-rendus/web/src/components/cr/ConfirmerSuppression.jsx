import Confirmer from './Confirmer'

const IDS = { titre: 'crp-dialogue-titre', texte: 'crp-dialogue-texte' }

/**
 * La confirmation de suppression d'un brouillon (`Confirmer`) : elle nomme
 * le compte rendu. Le focus revient ensuite sur `retour`.
 */
export default function ConfirmerSuppression({ nom, ...reste }) {
  return (
    <Confirmer {...reste} ids={IDS} titre="Supprimer le brouillon ?" action="Supprimer" actionEnCours="Suppression…"
      texte={<>
        Le compte rendu <strong>{nom}</strong> sera effacé, pour vous et pour les autres formateurs de la session.
        Cette suppression est définitive.
      </>} />
  )
}
