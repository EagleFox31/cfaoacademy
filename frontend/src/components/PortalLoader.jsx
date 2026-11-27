import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

/* ── Moteur miniature : piston + bielle + manivelle, entraîné par un train de trois pignons.
   Tout est calculé à partir d'un seul angle (celui du pignon A), donc les dents restent en prise
   et le piston suit exactement la manivelle (cf. docs/etude-loader-roue.md). */

const DEG = Math.PI / 180;
const frac = (x) => x - Math.floor(x);

/** Contour d'un pignon centré en (0, 0) : dents trapézoïdales, trous en evenodd. */
function gearPath({ teeth, phase = 0, holes = [] }) {
  const pitchR = 2 * teeth; // même module pour tous : rayon primitif = 2 × dents
  const step = (2 * Math.PI) / teeth;
  const rootR = pitchR - 2.4;
  const tipR = pitchR + 2.2;
  const pt = (r, a) => `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
  const outline = [];
  for (let i = 0; i < teeth; i += 1) {
    const a = phase * DEG + i * step;
    outline.push(pt(rootR, a - 0.5 * step), pt(rootR, a - 0.32 * step), pt(tipR, a - 0.2 * step), pt(tipR, a + 0.2 * step), pt(rootR, a + 0.32 * step));
  }
  const circle = ([x, y, r]) => `M${(x + r).toFixed(2)} ${y.toFixed(2)}a${r} ${r} 0 1 0 ${-2 * r} 0a${r} ${r} 0 1 0 ${2 * r} 0Z`;
  return `M${outline.join('L')}Z${holes.map(circle).join('')}`;
}

/** Phase du pignon `to` pour qu'un creux fasse face à la dent de `from` sur la ligne des centres. */
function meshPhase(from, to) {
  const dir = Math.atan2(to.y - from.y, to.x - from.x) / DEG;
  const stepFrom = 360 / from.teeth;
  const stepTo = 360 / to.teeth;
  const offset = frac((from.phase - dir) / stepFrom);
  return dir + 180 + stepTo * (0.5 - offset);
}

/* Disposition à plat (type moteur « boxer ») : cylindre horizontal à gauche, pignons en ligne à droite,
   pour former une bande large et basse qui équilibre le logo + « Academy. » au-dessus. */
const A = { x: 60, y: 40, teeth: 8, phase: 0 }; // pignon moteur (porte la manivelle)
const B = { x: 88, y: 40, teeth: 6 };
const C = { x: 114, y: 40, teeth: 7 };
B.phase = meshPhase(A, B);
C.phase = meshPhase(B, C);

const CRANK = 8; // rayon de manivelle
const ROD = 36; // longueur de bielle
const A_D = gearPath({
  ...A,
  holes: [[0, 0, 3.2], ...[0, 1, 2, 3].map((k) => {
    const a = (180 + 45 + 90 * k) * DEG; // à l'écart du maneton (rayon 8, à 180°)
    return [9 * Math.cos(a), 9 * Math.sin(a), 2.4];
  })],
});
const B_D = gearPath({ ...B, holes: [[0, 0, 3]] });
const C_D = gearPath({
  ...C,
  holes: [[0, 0, 3], ...[0, 1, 2].map((k) => [7.5 * Math.cos(k * 120 * DEG), 7.5 * Math.sin(k * 120 * DEG), 2.2])],
});

const REV_S = 1.2; // un tour du pignon moteur
const SPIN_UP_S = 0.3; // mise en régime progressive
const REST_DEG = 200; // pose fixe en mouvement réduit (piston à mi-course, pas de combustion)

/** Pose de chaque pièce pour un angle du pignon moteur (degrés, sens horaire). */
function pose(theta) {
  const t = theta * DEG;
  const pinX = A.x - CRANK * Math.cos(t);
  const pinY = A.y - CRANK * Math.sin(t);
  const pistonX = pinX - Math.sqrt(ROD * ROD - (pinY - A.y) ** 2);
  return {
    a: `translate(${A.x} ${A.y}) rotate(${theta.toFixed(2)})`,
    b: `translate(${B.x} ${B.y}) rotate(${(-theta * A.teeth / B.teeth).toFixed(2)})`,
    c: `translate(${C.x.toFixed(2)} ${C.y.toFixed(2)}) rotate(${(theta * A.teeth / C.teeth).toFixed(2)})`,
    pinX,
    pinY,
    pistonX,
    piston: `translate(${pistonX.toFixed(2)} 0)`,
    // Combustion juste après le point mort haut : montée et retombée douces, pas d'éclair.
    glow: Math.max(0, Math.cos(t - 0.35)) ** 6,
  };
}

function LoaderEngine() {
  const refs = useRef({});
  const set = (key) => (el) => { refs.current[key] = el; };
  const start = pose(REST_DEG);

  useEffect(() => {
    const reduce = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || typeof window.requestAnimationFrame !== 'function') return undefined;
    let frame = 0;
    let t0 = 0;
    const tick = (now) => {
      if (!t0) t0 = now;
      const s = (now - t0) / 1000;
      // Démarrage progressif (vitesse 0 → régime) puis rotation constante.
      const theta = REST_DEG + (360 / REV_S) * (s - SPIN_UP_S * (1 - Math.exp(-s / SPIN_UP_S)));
      const p = pose(theta);
      const r = refs.current;
      r.a?.setAttribute('transform', p.a);
      r.b?.setAttribute('transform', p.b);
      r.c?.setAttribute('transform', p.c);
      r.piston?.setAttribute('transform', p.piston);
      [r.rodEdge, r.rod].forEach((rod) => {
        rod?.setAttribute('x1', p.pinX.toFixed(2));
        rod?.setAttribute('y1', p.pinY.toFixed(2));
        rod?.setAttribute('x2', p.pistonX.toFixed(2));
      });
      r.pin?.setAttribute('cx', p.pinX.toFixed(2));
      r.pin?.setAttribute('cy', p.pinY.toFixed(2));
      r.glow?.setAttribute('opacity', p.glow.toFixed(3));
      r.glow?.setAttribute('width', Math.max(0, p.pistonX - 7 - 9).toFixed(2));
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <svg className="portal-loader-engine" viewBox="-2 19 134 42" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="portal-loader-fire" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffd27a" />
          <stop offset="1" stopColor="var(--red, #e30613)" />
        </linearGradient>
      </defs>
      <path ref={set('c')} className="portal-loader-part portal-loader-part--soft" d={C_D} transform={start.c} />
      <path ref={set('b')} className="portal-loader-part portal-loader-part--red" d={B_D} transform={start.b} />
      <path ref={set('a')} className="portal-loader-part" d={A_D} transform={start.a} />
      {/* Chambre de combustion, puis cylindre (parois + culasse + bougie) */}
      <rect ref={set('glow')} x="9" y={A.y - 7} width={Math.max(0, start.pistonX - 16)} height="14" fill="url(#portal-loader-fire)" opacity={start.glow} />
      <path className="portal-loader-cylinder" d={`M36 ${A.y - 8}H8V${A.y + 8}H36`} />
      <path className="portal-loader-plug" d={`M8 ${A.y - 2.5}h-3v5h3zM5 ${A.y - 1}h-4v2h4z`} />
      <line ref={set('rodEdge')} className="portal-loader-rod-edge" x1={start.pinX} y1={start.pinY} x2={start.pistonX} y2={A.y} />
      <line ref={set('rod')} className="portal-loader-rod" x1={start.pinX} y1={start.pinY} x2={start.pistonX} y2={A.y} />
      <circle ref={set('pin')} className="portal-loader-pin" cx={start.pinX} cy={start.pinY} r="2.6" />
      <g ref={set('piston')} transform={start.piston}>
        <rect className="portal-loader-part" x="-7" y={A.y - 6.6} width="10" height="13.2" rx="1.2" />
        <path className="portal-loader-ring" d={`M-4.8 ${A.y - 6.6}v13.2M-2.8 ${A.y - 6.6}v13.2`} />
        <circle className="portal-loader-pin" cx="0" cy={A.y} r="1.6" />
      </g>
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
        <LoaderEngine />
      </div>
    </div>,
    document.body
  )
}
