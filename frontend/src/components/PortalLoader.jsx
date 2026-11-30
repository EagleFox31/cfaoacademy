import { createPortal } from 'react-dom';
import LoaderEngine from './LoaderEngine';

/** Écran de chargement à l'entrée du portail et entre deux pages. Rendu dans <body> :
 * le conteneur d'animation des routes (transform) capterait sinon le position fixed. */
export default function PortalLoader({
  leaving = false,
  ariaLabel = 'Chargement du portail',
}) {
  return createPortal(
    <div
      className={`portal-loader${leaving ? ' is-leaving' : ''}`}
      role="status"
      aria-live="polite"
      aria-label={ariaLabel}
    >
      <div className="portal-loader-bg" style={{ backgroundImage: "url('/assets/images_articles/event_academy2.jpg')" }} />
      <div className="portal-loader-inner">
        <div className="portal-loader-brand">
          <img
            src="/assets/logo-cfao-mobility.jpg"
            alt=""
            className="portal-loader-logo"
          />
          <span className="portal-loader-wordmark">
            Academy<span>.</span>
          </span>
        </div>
        <LoaderEngine />
      </div>
    </div>,
    document.body
  )
}
