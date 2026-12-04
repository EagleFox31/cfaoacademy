import { Link } from 'react-router-dom'
import Nav from '../portail/Nav'
import '../../styles/cr.css'

const PORTAIL_URL = import.meta.env.VITE_PORTAIL_URL || '/'

const Chevron = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
)
const IconeListe = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" /></svg>
)

/**
 * Le fil d'Ariane du module, en capsule. `niveaux` : `[{ libelle, vers }]`,
 * le dernier est la page courante. Le premier niveau (« Tous les comptes
 * rendus ») porte l'icone de liste et s'abrege en « Tous » sur mobile.
 */
export function FilAriane({ niveaux }) {
  return (
    <nav className="crm-fil" aria-label="Fil d'Ariane">
      <ol>
        {niveaux.map((n, i) => {
          const dernier = i === niveaux.length - 1
          const icone = i === 0 ? <IconeListe /> : null
          const libelle = i === 0 && !dernier && n.libelle.startsWith('Tous ')
            ? <><span className="crm-long">{n.libelle}</span><span className="crm-court" aria-hidden="true">Tous</span></>
            : n.libelle
          return [
            i > 0 && <li key={`s${i}`} className="crm-fil-sep" aria-hidden="true"><Chevron /></li>,
            <li key={i}>
              {dernier
                ? <span aria-current="page">{icone}{n.libelle}</span>
                : <Link to={n.vers}>{icone}{libelle}</Link>}
            </li>,
          ]
        })}
      </ol>
    </nav>
  )
}

/** Le ✕ qui quitte le module pour le portail. */
export function BoutonFermer() {
  return (
    <a className="crm-fermer" href={PORTAIL_URL} aria-label="Fermer les comptes rendus et revenir au portail">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
        strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </a>
  )
}

/**
 * Le cadre de toutes les pages du module : barre du portail, colonne de
 * 1200 px, bande collante (fil d'Ariane + ✕, puis `collant`), contenu.
 */
export default function CadreModule({ fil, collant = null, className = '', children }) {
  return (
    <div className="crm">
      <a className="crm-evitement" href="#contenu">Aller au contenu</a>
      <Nav />
      <main id="contenu" className={`crm-main ${className}`.trim()}>
        <div className="crm-collant">
          <div className="crm-haut">
            <FilAriane niveaux={fil} />
            <BoutonFermer />
          </div>
          {collant}
        </div>
        {children}
      </main>
    </div>
  )
}
