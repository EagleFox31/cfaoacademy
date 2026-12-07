import { Link } from 'react-router-dom'
import { versEtape } from '../../utils/adressesModule'
import { libelleCourtJour } from '../../utils/pageCompteRendu'

const ETAT = { fait: 'Terminé', 'en-cours': 'En cours', 'a-faire': 'Pas commencé' }
const PASTILLE = { fait: 'ok', 'en-cours': 'cours', 'a-faire': 'vide' }

/**
 * Le sommaire « Les journées » de la carte laterale (page d'un jour,
 * maquette Jour) : un lien par journee qui s'ouvre (`ouvert(j)`), le jour
 * affiche marque. Une journee qui ne s'ouvre pas encore se lit sans lien.
 */
export default function SommaireJournees({ id, jours, affiche, ouvert, depuis }) {
  const faits = jours.filter(j => j.statut === 'fait').length
  return (
    <nav className="crj-som" aria-labelledby="crj-som-titre">
      <div className="crj-som-h">
        <h2 id="crj-som-titre">Les journées</h2>
        <p className="crj-som-c">{faits} sur {jours.length} terminée{faits > 1 ? 's' : ''}</p>
      </div>
      <ol className="crj-som-l">
        {jours.map(j => {
          const { court, jourSemaine } = libelleCourtJour(j.n, j.date)
          const ici = j.n === affiche
          const corps = (
            <>
              <span className={`crj-som-n crj-som-n--${PASTILLE[j.statut]}`} aria-hidden="true">{j.n}</span>
              <span className="crj-som-t">{court}</span>
              <span className="crj-som-e">{ETAT[j.statut]}</span>
              <span className="crm-vh">{jourSemaine ? `, ${jourSemaine}` : ''}{ici ? ', jour affiché' : ''}</span>
            </>
          )
          const classe = `crj-som-i crj-som-i--${j.statut}`
          return (
            <li key={j.n}>
              {ouvert(j)
                ? <Link className={classe} to={versEtape(id, 3, j.n)} state={{ depuis }}
                  aria-current={ici ? 'page' : undefined}>{corps}</Link>
                : <span className={`${classe} crj-som-i--off`}>{corps}</span>}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
