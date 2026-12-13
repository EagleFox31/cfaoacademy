import { Link } from 'react-router-dom'
import CadreModule from './CadreModule'
import { EtatErreur } from './Etats'
import { LISTE } from '../../utils/adressesModule'

/** Un compte rendu qui n'a pas pu s'ouvrir : le motif et le retour a la liste. */
export default function ErreurOuverture({ fil, message }) {
  return (
    <CadreModule fil={fil}>
      <section className="crm-carte" aria-labelledby="crp-erreur">
        <h1 id="crp-erreur" className="crm-vh">Compte rendu introuvable</h1>
        <EtatErreur message={message} />
        <p className="crp-retour"><Link className="crm-btn crm-btn--s crm-btn--sm" to={LISTE}>Tous les comptes rendus</Link></p>
      </section>
    </CadreModule>
  )
}
