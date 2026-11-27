import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';

const SPOKES = [0, 72, 144, 216, 288]

/** Roue en boucle : jante qui tourne, étrier rouge fixe, arc indéterminé sur le pneu.
 * Décorative : l'état est porté par le role="status" du conteneur. */
function LoaderWheel() {
  return (
    <svg className="portal-loader-wheel" viewBox="0 0 72 72" aria-hidden="true" focusable="false">
      <circle className="portal-loader-wheel-tire" cx="36" cy="36" r="30" />
      <g className="portal-loader-wheel-track">
        <circle className="portal-loader-wheel-arc" cx="36" cy="36" r="30" />
      </g>
      <circle className="portal-loader-wheel-disc" cx="36" cy="36" r="18" />
      <path
        className="portal-loader-wheel-caliper"
        d="M18.15 29.5 A19 19 0 0 1 29.5 18.15 L31.9 24.72 A12 12 0 0 0 24.72 31.9 Z"
      />
      <g className="portal-loader-wheel-rim">
        <circle cx="36" cy="36" r="21.5" strokeWidth="2.5" />
        {SPOKES.map((angle) => (
          <line key={angle} x1="36" y1="30" x2="36" y2="15.5" strokeWidth="3.2" transform={`rotate(${angle} 36 36)`} />
        ))}
        <circle className="portal-loader-wheel-hub" cx="36" cy="36" r="6" />
        <circle className="portal-loader-wheel-nut" cx="36" cy="36" r="2.2" />
      </g>
    </svg>
  )
}

/** Écran de chargement premium à l'entrée du portail. Rendu dans <body> : le
 * conteneur d'animation des routes (transform) capterait sinon le position fixed. */
export default function PortalLoader({
  leaving = false,
  messages: messagesProp,
  intervalMs = 1200,
  ariaLabel = 'Chargement du portail',
}) {
  const [messageIndex, setMessageIndex] = useState(0);
  const messages = messagesProp?.length
    ? messagesProp
    : [
        'Connexion sécurisée...',
        'Chargement de votre espace...',
        'Préparation des données...',
      ];

  useEffect(() => {
    const interval = setInterval(() => {
      setMessageIndex((prev) => (prev + 1) % messages.length);
    }, intervalMs);
    return () => clearInterval(interval);
  }, [messages.length, intervalMs]);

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
        <div className="portal-loader-progress">
          <LoaderWheel />
          <div className="portal-loader-text">
            <span key={messageIndex}>{messages[messageIndex]}</span>
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
