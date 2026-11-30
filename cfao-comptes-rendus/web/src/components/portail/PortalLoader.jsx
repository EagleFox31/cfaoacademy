import { adresse } from '../../lib/adresse'
import LoaderEngine from './LoaderEngine'

/** Écran de chargement à l'entrée du portail : marque + moteur miniature en boucle (même écran que le portail). */
export default function PortalLoader({ leaving = false }) {
  return (
    <div
      className={`portal-loader${leaving ? ' is-leaving' : ''}`}
      role="status"
      aria-live="polite"
      aria-label="Chargement du portail"
    >
      <div className="portal-loader-inner">
        <div className="portal-loader-brand">
          <img
            src={adresse('/assets/logo-cfao-mobility.jpg')}
            alt=""
            className="portal-loader-logo"
          />
          <span className="portal-loader-wordmark">
            Academy<span>.</span>
          </span>
        </div>
        <LoaderEngine />
      </div>
    </div>
  )
}
