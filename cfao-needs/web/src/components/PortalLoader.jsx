import { createPortal } from 'react-dom'
import { useLocale } from '../i18n'
import LoaderEngine from './LoaderEngine'

/** Écran de chargement CFAO Academy (FR / EN / PT) : marque + moteur miniature en boucle, sans texte visible ;
 * l'état est annoncé aux lecteurs d'écran par le libellé (role="status"). */
export default function PortalLoader({
  leaving = false,
  ariaLabel: ariaLabelProp,
}) {
  let localeCtx = null
  try {
    localeCtx = useLocale()
  } catch {
    /* fallback si rendu en dehors d'un LocaleProvider */
  }

  const t = localeCtx?.t
  const ariaLabel = ariaLabelProp || (t ? t('loader.ariaLabel') : 'Chargement de la campagne')

  return createPortal(
    <div
      className={`portal-loader${leaving ? ' is-leaving' : ''}`}
      role="status"
      aria-live="polite"
      aria-label={ariaLabel}
    >
      <div
        className="portal-loader-bg"
        style={{ backgroundImage: "url('/assets/cfao-academy-douala.jpg')" }}
      />
      <div className="portal-loader-inner">
        <div className="portal-loader-brand">
          <img
            src="/assets/favicon.svg"
            alt=""
            className="portal-loader-logo"
            width={54}
            height={54}
          />
          <span className="portal-loader-wordmark">
            CFAO Academy<span>.</span>
          </span>
        </div>
        <LoaderEngine />
      </div>
    </div>,
    document.body,
  )
}
