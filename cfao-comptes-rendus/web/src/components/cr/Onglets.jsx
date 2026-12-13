import { Link } from 'react-router-dom'

/**
 * Onglets reperes a compteur : des liens (l'onglet est dans l'URL), le
 * courant en `aria-current="page"`. `n` vaut `null` pendant le chargement
 * (squelette) et `undefined` apres une erreur (pas de compteur).
 */
export default function Onglets({ libelle, onglets }) {
  return (
    <nav className="crm-onglets" aria-label={libelle}>
      {onglets.map(o => (
        <Link key={o.id} className="crm-onglet" to={o.vers} replace
          aria-current={o.courant ? 'page' : undefined}>
          {o.libelle}
          {o.n === null && <span className="crm-compte crm-compte--attente" aria-hidden="true">0</span>}
          {Number.isFinite(o.n) && (
            <span className="crm-compte">
              <span aria-hidden="true">{o.n}</span>
              <span className="crm-vh">, {o.n} {o.n > 1 ? 'comptes rendus' : 'compte rendu'}</span>
            </span>
          )}
        </Link>
      ))}
    </nav>
  )
}
