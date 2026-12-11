import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Nav from '../portail/Nav'
import { useAuth } from '../../lib/auth'
import usePortalBackground from '../../hooks/usePortalBackground'
import '../../styles/cr.css'

// Adresse du portail externe ; sans elle, le ✕ ramene a l'accueil du module (`/`).
const PORTAIL_URL = import.meta.env.VITE_PORTAIL_URL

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
  const libelle = 'Fermer les comptes rendus et revenir au portail'
  const croix = (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
      strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
  )
  if (PORTAIL_URL) return <a className="crm-fermer" href={PORTAIL_URL} aria-label={libelle}>{croix}</a>
  return <Link className="crm-fermer" to="/" aria-label={libelle}>{croix}</Link>
}

/**
 * Le cadre de toutes les pages du module : barre du portail, colonne de
 * 1200 px, bande collante (fil d'Ariane + ✕, puis `collant`), contenu.
 */
/**
 * Pose la hauteur de l'element (ref de rappel renvoyee) dans la variable CSS
 * `nom` de <html>, ou `scroll-padding-top` la lit ; suit ses changements.
 */
export function useHauteurSurRacine(nom) {
  const fin = useRef(null)
  return useCallback(el => {
    fin.current?.()
    fin.current = null
    if (!el || typeof ResizeObserver === 'undefined') return
    const html = document.documentElement
    const caler = () => html.style.setProperty(nom, `${el.offsetHeight}px`)
    caler()
    const obs = new ResizeObserver(caler)
    obs.observe(el)
    fin.current = () => { obs.disconnect(); html.style.removeProperty(nom) }
  }, [nom])
}

/**
 * Butee de defilement : le rebond du navigateur est coupe (il deplacait la
 * barre), et une lueur discrete apparait au bord atteint quand on pousse
 * encore, comme la lueur de fin de liste d'Android.
 */
export function useButeeDefilement() {
  const [bord, setBord] = useState(null)
  useEffect(() => {
    let minuterie
    let yTouche = null
    const signaler = delta => {
      const el = document.scrollingElement || document.documentElement
      const enBas = el.scrollTop + window.innerHeight >= el.scrollHeight - 1
      const enHaut = el.scrollTop <= 0
      const cible = delta > 0 && enBas ? 'bas' : delta < 0 && enHaut ? 'haut' : null
      if (!cible) return
      setBord(cible)
      clearTimeout(minuterie)
      minuterie = setTimeout(() => setBord(null), 450)
    }
    const roue = e => signaler(e.deltaY)
    const debut = e => { yTouche = e.touches[0]?.clientY ?? null }
    const glisse = e => {
      const y = e.touches[0]?.clientY
      if (yTouche == null || y == null) return
      signaler(yTouche - y)
      yTouche = y
    }
    window.addEventListener('wheel', roue, { passive: true })
    window.addEventListener('touchstart', debut, { passive: true })
    window.addEventListener('touchmove', glisse, { passive: true })
    return () => {
      clearTimeout(minuterie)
      window.removeEventListener('wheel', roue)
      window.removeEventListener('touchstart', debut)
      window.removeEventListener('touchmove', glisse)
    }
  }, [])
  return bord
}

/**
 * Rien ne passe sous la bande collante, qui n'a pas de fond (la photo du
 * portail reste visible) : le contenu qui defile est coupe au bord bas de la
 * bande (ou de la barre, quand la bande n'est pas collante). Les en-tetes
 * collants (tableau, page du compte rendu) se calent sur ce bord et restent
 * visibles. Les marges negatives laissent deborder ombres et menus sur les
 * cotes et en bas.
 */
export function useDecoupeSousBande() {
  const bande = useRef(null)
  const corps = useRef(null)
  useEffect(() => {
    let image = 0
    const caler = () => {
      image = 0
      const b = bande.current
      const c = corps.current
      if (!b || !c) return
      const barre = document.querySelector('.crm .nav')
      const bord = Math.max(b.getBoundingClientRect().bottom, barre ? barre.getBoundingClientRect().bottom : 0)
      const r = c.getBoundingClientRect()
      // Les longueurs de clip-path sont en px locaux : sous un `zoom` de la
      // racine ou d'un parent, on reconvertit la distance mesuree a l'ecran.
      const echelle = c.offsetHeight ? r.height / c.offsetHeight : 1
      const haut = Math.max(0, (bord - r.top) / (echelle || 1))
      c.style.clipPath = haut > 0 ? `inset(${haut}px -100vw -100vh -100vw)` : ''
      // En-tete fige sous la bande : coins carres, sinon ses coins arrondis
      // (transparents) laisseraient voir ce qui defile dessous.
      c.querySelectorAll('.crp-entete, .cre-entete').forEach(e => {
        const carte = e.closest('.crm-carte')
        const fige = e.getBoundingClientRect().top <= bord + 1 && !!carte && carte.getBoundingClientRect().top < bord - 1
        e.classList.toggle('crm-fige', fige)
      })
    }
    const demander = () => { if (!image) image = requestAnimationFrame(caler) }
    caler()
    window.addEventListener('scroll', demander, { passive: true })
    window.addEventListener('resize', demander)
    const obs = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(demander)
    if (obs && bande.current) obs.observe(bande.current)
    if (obs && corps.current) obs.observe(corps.current)
    return () => {
      cancelAnimationFrame(image)
      window.removeEventListener('scroll', demander)
      window.removeEventListener('resize', demander)
      obs?.disconnect()
    }
  }, [])
  return { bande, corps }
}

export default function CadreModule({ fil, collant = null, className = '', children }) {
  // La hauteur reelle de la bande collante (✕ absent, retour a la ligne,
  // zoom) cale l'en-tete collant du tableau et le defilement vers un focus.
  const bande = useHauteurSurRacine('--crm-haut-collant')
  // Photo du portail sous la barre translucide, comme a l'accueil ; le voile
  // de lecture des pages de travail est pose par `.crm` (cr.css).
  const { user } = useAuth()
  usePortalBackground(user)
  const bord = useButeeDefilement()
  const decoupe = useDecoupeSousBande()
  const refBande = useCallback(el => { bande(el); decoupe.bande.current = el }, [bande, decoupe.bande])
  return (
    <div className="crm">
      <div className={`crm-butee crm-butee--haut${bord === 'haut' ? ' crm-butee--on' : ''}`} aria-hidden="true" />
      <div className={`crm-butee crm-butee--bas${bord === 'bas' ? ' crm-butee--on' : ''}`} aria-hidden="true" />
      <a className="crm-evitement" href="#contenu">Aller au contenu</a>
      <Nav />
      <main id="contenu" className={`crm-main ${className}`.trim()}>
        <div className="crm-collant" ref={refBande}>
          <div className="crm-haut">
            <FilAriane niveaux={fil} />
            <BoutonFermer />
          </div>
          {collant}
        </div>
        <div className="crm-corps" ref={decoupe.corps}>{children}</div>
      </main>
    </div>
  )
}
