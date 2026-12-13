import { Link } from 'react-router-dom'
import BadgeStatut from './BadgeStatut'
import { versEtape } from '../../utils/adressesModule'

/** Ce que dit une pastille au lecteur d'ecran : « Étape 2, les objectifs : terminée ». */
const ETATS = { fait: 'terminée', 'en-cours': 'en cours', 'a-faire': 'pas commencée', indisponible: 'pas encore disponible' }

/**
 * La carte laterale des pages d'etape : le compte rendu (repere, statut,
 * titre) et ses cinq etapes en pastilles. Une etape disponible est un lien,
 * une etape indisponible ne l'est pas. `children` : ce qui suit les etapes
 * (page d'un jour : le sommaire des journees).
 */
export default function CarteContexte({ id, code, titre, statut, etapes, courante, depuis, children }) {
  const ici = etapes[courante]
  return (
    <aside className="crm-carte cre-ctx" aria-labelledby="cre-ctx-titre">
      <div className="cre-ctx-h">
        <div className="cre-ctx-l">
          <p className="crp-surtitre">Compte rendu · {code}</p>
          <BadgeStatut statut={statut} />
        </div>
        <h2 id="cre-ctx-titre">{titre}</h2>
      </div>
      <nav className="cre-ctx-etapes" aria-labelledby="cre-ctx-etape">
        <h3 id="cre-ctx-etape">Étape {courante + 1} sur {etapes.length} · {ici?.titre}</h3>
        <ol className="cre-pastilles">
          {etapes.map((e, i) => {
            const affichee = i === courante
            const libelle = `Étape ${i + 1}, ${e.court} : ${ETATS[e.statut]}${affichee ? ', étape affichée' : ''}`
            const classe = `cre-pastille cre-pastille--${e.statut}${affichee ? ' cre-pastille--ici' : ''}`
            return (
              <li key={e.cle}>
                {e.disponible
                  ? (
                    <Link className={classe} to={versEtape(id, i + 1)} state={{ depuis }}
                      aria-label={libelle} aria-current={affichee ? 'page' : undefined}>{i + 1}</Link>
                  )
                  : <span className={classe} role="img" aria-label={libelle}>{i + 1}</span>}
              </li>
            )
          })}
        </ol>
      </nav>
      {children}
    </aside>
  )
}
