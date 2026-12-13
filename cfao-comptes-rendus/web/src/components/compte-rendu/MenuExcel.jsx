import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

/**
 * La place d'une liste flottante (position fixe) : sous le bouton `b`, ou
 * au-dessus s'il manque la place en dessous et qu'il y en a au-dessus. Le bord
 * oppose repasse a `auto` : la feuille de style pose `top: calc(100% + 6px)`,
 * qui, garde avec `bottom`, ecraserait la liste et la sortirait de l'ecran.
 * Mesures en pixels d'ecran ; sous un `zoom` de la racine (`echelle`), les
 * longueurs de position sont en pixels locaux : on les reconvertit.
 */
export function placementFlottant(b, h, largeur, hauteur, echelle = 1) {
  const haut = b.bottom + 6 + h > hauteur && b.top - 6 - h >= 0
  const local = v => v / (echelle || 1)
  return {
    right: local(Math.max(8, largeur - b.right)),
    ...(haut ? { top: 'auto', bottom: local(hauteur - b.top + 6) } : { top: local(b.bottom + 6), bottom: 'auto' }),
  }
}

/**
 * Ce que fait une touche dans la liste ouverte : `{ rang }` du choix a
 * atteindre parmi les `n` actifs (`rang` : celui qui a le focus, -1 si
 * aucun), `{ fermer: true }` pour Tab (le focus revient au bouton, puis la
 * tabulation continue depuis lui), `null` pour toute autre touche.
 */
export function toucheMenu(touche, rang, n) {
  if (touche === 'Tab') return { fermer: true }
  if (!n) return null
  if (touche === 'ArrowDown') return { rang: (rang + 1) % n }
  if (touche === 'ArrowUp') return { rang: rang <= 0 ? n - 1 : rang - 1 }
  if (touche === 'Home') return { rang: 0 }
  if (touche === 'End') return { rang: n - 1 }
  return null
}

/**
 * La liste deroulee : un `menu` nomme par son bouton (`idBouton`), des choix
 * `menuitem` et des intertitres.
 */
export function ListeMenu({ choix, idBouton, flottant, place, refListe, auClavier, auChoix }) {
  return (
    <div className={`cr-menu-liste${flottant ? ' cr-menu-liste--flottante' : ''}`} role="menu" ref={refListe}
      aria-labelledby={idBouton} onKeyDown={auClavier}
      style={flottant ? { position: 'fixed', ...(place || { top: 0, right: 0, visibility: 'hidden' }) } : undefined}>
      {choix.map((c, i) => (c.groupe
        ? <p key={i} className="cr-menu-groupe">{c.groupe}</p>
        : (
          <button key={i} type="button" role="menuitem" className="cr-menu-choix" disabled={c.disabled}
            onClick={() => auChoix(c)}>
            <span className="cr-menu-libelle">{c.libelle}</span>
            {c.detail && <span className="cr-menu-detail">{c.detail}</span>}
          </button>
        )))}
    </div>
  )
}

/**
 * Un bouton qui deplie une courte liste de choix : les classeurs a
 * enregistrer, l'import et ses modeles vierges, ou les fichiers du
 * compte rendu a telecharger.
 *
 * `choix` : `{ libelle, detail, action, disabled }`, ou `{ groupe }` pour un
 * intertitre. Le menu se ferme au choix, a Echap (le focus revient au
 * bouton), a Tab et au clic ailleurs ; les fleches haut et bas, Debut et Fin
 * passent d'un choix a l'autre. La liste porte le nom du bouton.
 *
 * `flottant` : la liste sort de la carte (rognee par `clip-path`) et se
 * place sous le bouton, ou au-dessus s'il manque la place ; elle prend le
 * focus a l'ouverture et le rend au bouton a la fermeture. `refBouton`,
 * `etiquette` (nom accessible) et `attributs` vont au bouton ; `chevron`
 * masque la fleche quand il vaut `false` (bouton-icone).
 */
export default function MenuExcel({
  libelle, icone, className = '', disabled, title, choix,
  flottant = false, refBouton, etiquette, attributs, chevron = true,
}) {
  const [ouvert, setOuvert] = useState(false)
  const [place, setPlace] = useState(null)
  const racine = useRef(null)
  const liste = useRef(null)
  const bouton = useRef(null)
  const idAuto = useId()
  const idBouton = attributs?.id || `menu-${idAuto}`

  const lierBouton = el => {
    bouton.current = el
    if (typeof refBouton === 'function') refBouton(el)
    else if (refBouton) refBouton.current = el
  }

  const fermer = (rendreFocus = false) => {
    setOuvert(false)
    setPlace(null)
    if (rendreFocus) bouton.current?.focus()
  }

  // Les choix actifs de la liste, pour s'y deplacer au clavier.
  const choixActifs = () => [...(liste.current?.querySelectorAll('[role="menuitem"]:not(:disabled)') || [])]
  const allerA = rang => {
    const tous = choixActifs()
    if (!tous.length) return
    tous[(rang + tous.length) % tous.length].focus()
  }
  const clavier = e => {
    const tous = choixActifs()
    const a = toucheMenu(e.key, tous.indexOf(document.activeElement), tous.length)
    if (!a) return
    if (a.fermer) return fermer(true)
    e.preventDefault()
    tous[a.rang].focus()
  }

  useEffect(() => {
    if (!ouvert) return
    const dehors = e => {
      if (!racine.current?.contains(e.target) && !liste.current?.contains(e.target)) fermer()
    }
    const echap = e => { if (e.key === 'Escape') fermer(true) }
    // Flottante, la liste ne suit pas le defilement : elle se ferme.
    const bouge = e => { if (!liste.current?.contains(e.target)) fermer() }
    document.addEventListener('mousedown', dehors)
    document.addEventListener('keydown', echap)
    if (flottant) {
      window.addEventListener('scroll', bouge, true)
      window.addEventListener('resize', bouge)
    }
    return () => {
      document.removeEventListener('mousedown', dehors)
      document.removeEventListener('keydown', echap)
      window.removeEventListener('scroll', bouge, true)
      window.removeEventListener('resize', bouge)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ouvert, flottant])

  useLayoutEffect(() => {
    if (!ouvert || !flottant || !bouton.current || !liste.current) return
    // Echelle lue sur le conteneur du portail : la liste, elle, est encore
    // transformee par son animation d'ouverture et fausserait la mesure.
    const l = liste.current
    const p = l.parentElement
    const echelle = p?.offsetHeight ? p.getBoundingClientRect().height / p.offsetHeight : 1
    setPlace(placementFlottant(bouton.current.getBoundingClientRect(), l.offsetHeight * echelle,
      window.innerWidth, window.innerHeight, echelle))
    // Encore masquee tant que la place n'est pas rendue : un element masque
    // ne prend pas le focus. Le rendu qui suit, avant l'affichage, la place.
    l.style.visibility = 'visible'
    l.querySelector('[role="menuitem"]:not(:disabled)')?.focus()
  }, [ouvert, flottant])

  const contenu = ouvert && (
    <ListeMenu choix={choix} idBouton={idBouton} flottant={flottant} place={place} refListe={liste}
      auClavier={clavier} auChoix={c => { fermer(true); c.action() }} />
  )

  return (
    <div className="cr-menu" ref={racine}>
      <button type="button" className={`cr-btn cr-btn--ghost cr-export ${className}`} ref={lierBouton}
        disabled={disabled} title={title} aria-label={etiquette}
        aria-haspopup="true" aria-expanded={ouvert}
        {...attributs} id={idBouton}
        onKeyDown={e => {
          // Fleche bas sur le bouton : la liste s'ouvre (ou reste ouverte) et
          // le premier choix prend le focus.
          if (e.key !== 'ArrowDown' || disabled || attributs?.['aria-disabled']) return
          e.preventDefault()
          if (ouvert) allerA(0)
          else { setOuvert(true); requestAnimationFrame(() => allerA(0)) }
        }}
        onClick={() => {
          if (attributs?.['aria-disabled']) return
          if (ouvert) fermer()
          else setOuvert(true)
        }}>
        {icone}
        {libelle}
        {chevron && <span className="cr-menu-chevron" aria-hidden="true">{ouvert ? '▴' : '▾'}</span>}
      </button>
      {flottant && contenu
        ? createPortal(contenu, racine.current?.closest('.crm') || document.body)
        : contenu}
    </div>
  )
}
