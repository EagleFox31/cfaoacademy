import { createPortal } from 'react-dom';

/** Contour d'un pignon : dents trapézoïdales autour de `cx, cy`, trous en evenodd. */
function gearPath({ cx, cy, teeth, pitchR, phaseDeg = 0, holes = [] }) {
  const step = (2 * Math.PI) / teeth;
  const rootR = pitchR - 2.4;
  const tipR = pitchR + 2.2;
  const pt = (r, a) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
  const outline = [];
  for (let i = 0; i < teeth; i += 1) {
    const a = (phaseDeg * Math.PI) / 180 + i * step;
    outline.push(pt(rootR, a - 0.5 * step), pt(rootR, a - 0.32 * step), pt(tipR, a - 0.2 * step), pt(tipR, a + 0.2 * step), pt(rootR, a + 0.32 * step));
  }
  const circle = ([x, y, r]) => `M${(x + r).toFixed(2)} ${y.toFixed(2)}a${r} ${r} 0 1 0 ${-2 * r} 0a${r} ${r} 0 1 0 ${2 * r} 0Z`;
  return `M${outline.join('L')}Z${holes.map(circle).join('')}`;
}

/* Deux pignons en prise (même module : rayon primitif = 2 × dents). Entraxe 30 à -30°.
   Phases : une dent du grand pointe vers le petit, qui présente un creux en face. */
const BIG = { cx: 24, cy: 38, teeth: 9, pitchR: 18, phaseDeg: -30 };
const SMALL = { cx: 24 + 30 * Math.cos(-Math.PI / 6), cy: 38 + 30 * Math.sin(-Math.PI / 6), teeth: 6, pitchR: 12, phaseDeg: 0 };
const BIG_D = gearPath({
  ...BIG,
  holes: [[BIG.cx, BIG.cy, 4.5], ...[0, 1, 2, 3, 4, 5].map((k) => [
    BIG.cx + 10.5 * Math.cos((k * Math.PI) / 3 + Math.PI / 6),
    BIG.cy + 10.5 * Math.sin((k * Math.PI) / 3 + Math.PI / 6),
    2.4,
  ])],
});
const SMALL_D = gearPath({ ...SMALL, holes: [[SMALL.cx, SMALL.cy, 3.2]] });

/** Engrenages en boucle : simple distraction visuelle, décorative ; l'état est
 * porté par le role="status" du conteneur. */
function LoaderGears() {
  return (
    <svg className="portal-loader-gears" viewBox="3 8 62 52" aria-hidden="true" focusable="false">
      <path className="portal-loader-gear portal-loader-gear--big" d={BIG_D} style={{ transformOrigin: `${BIG.cx}px ${BIG.cy}px` }} />
      <path className="portal-loader-gear portal-loader-gear--small" d={SMALL_D} style={{ transformOrigin: `${SMALL.cx}px ${SMALL.cy}px` }} />
    </svg>
  );
}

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
        <LoaderGears />
      </div>
    </div>,
    document.body
  )
}
