import { filtreFormateurVisible, filtresActifs } from '../../utils/filtresSessions'
import { FILTRES_CR_VIDES } from '../../utils/filtresComptesRendus'
import { Liste } from './FiltresSessions'

/**
 * Recherche et filtres d'une liste de comptes rendus : texte (code ou
 * intitule), mois et, quand il y a un choix, formateur. Memes champs et
 * memes styles que les filtres de la liste des sessions.
 */
export default function FiltresComptesRendus({ filtres, onChange, formateurs, user }) {
  const maj = patch => onChange({ ...filtres, ...patch })
  return (
    <div className="cr-filtres" role="search" aria-label="Rechercher un compte rendu">
      <label className="cr-field cr-filtres-recherche">
        <span className="cr-field-label">Rechercher</span>
        <input className="cr-input" type="search" value={filtres.q}
          placeholder="Code ou intitulé de la formation"
          onChange={e => maj({ q: e.target.value })} />
      </label>
      <label className="cr-field">
        <span className="cr-field-label">Mois</span>
        <input className="cr-input" type="month" value={filtres.mois}
          onChange={e => maj({ mois: e.target.value })} />
      </label>
      {filtreFormateurVisible(user, formateurs) && (
        <Liste label="Formateur" valeur={filtres.formateur} choix={formateurs}
          onChange={v => maj({ formateur: v })} />
      )}
      {filtresActifs(filtres) && (
        <button type="button" className="cr-btn cr-btn--ghost cr-filtres-effacer"
          onClick={() => onChange(FILTRES_CR_VIDES)}>
          Effacer les filtres
        </button>
      )}
    </div>
  )
}
