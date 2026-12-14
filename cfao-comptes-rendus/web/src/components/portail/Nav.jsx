import { Suspense, lazy, useCallback, useEffect, useState, useRef, useId } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import useNavScrollSpy from '../../hooks/useNavScrollSpy.js'
import { useAuth } from '../../lib/auth'
import { adresse } from '../../lib/adresse'
import { LIBELLES_ROLES, administre, rolesDe } from '../../utils/roles'
import { scrollToPortalSection } from '../../utils/portalScroll.js'
import { surApproche } from '../../utils/pagesALaDemande'
import { AVIS_DECONNEXION, confirmationDeconnexion } from '../../utils/textesConfirmation'
import useConfirmation from '../../hooks/useConfirmation'
import {
  IconeBouee, IconeToque, IconeChevron, IconeEtoile, IconePressepapiers, IconeSortie,
  IconeTableauDeBord, IconeEngrenage,
} from './NavIcones'

// Adresse du portail, quand le module en est un satellite : « Retour au
// portail » n'existe que si elle est renseignée.
const PORTAIL_URL = import.meta.env.VITE_PORTAIL_URL


/**
 * Pastilles centrales, comme le mode `appNav` de la barre du portail : chacune
 * mène à une section de l'accueil (même page), pas à un autre écran.
 * Identiques pour tous les comptes ; seules les sections adaptent leur contenu.
 */
export const SECTIONS = [
  { key: 'priorites', id: 'priorites', libelle: 'Priorités', aide: 'Ce qui attend votre action', Icone: IconeEtoile },
  { key: 'comptes-rendus', id: 'comptes-rendus', libelle: 'Comptes rendus', aide: 'Vos comptes rendus, à rédiger, en cours et terminés', Icone: IconePressepapiers },
  { key: 'sessions', id: 'sessions-a-venir', libelle: 'Sessions de formation', aide: 'Vos prochaines sessions de formation', Icone: IconeToque },
]

/** La section désignée par l'ancre d'adresse (`#priorites`…), sinon null. */
export function sectionDuHash(hash) {
  const id = (hash ?? '').replace(/^#/, '')
  return SECTIONS.find(s => s.id === id) ?? null
}

/** Défile jusqu'à la section (haut de page si aucune). */
function defilerVers(id) {
  if (!id) {
    window.scrollTo({ top: 0, behavior: 'smooth' })
    return
  }
  if (scrollToPortalSection(id, { highlight: false })) return
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

/**
 * Rôle affiché dans le menu du compte : le premier de `LIBELLES_ROLES` que
 * porte le compte (les droits d'administration avant l'animation des sessions).
 * Aucun libellé pour un compte sans rôle connu.
 */
export function libelleRole(user) {
  const roles = rolesDe(user)
  return LIBELLES_ROLES.find(([r]) => roles.includes(r))?.[1] ?? null
}

function initiales(user) {
  return `${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase()
}

/** Rôle et filiale du compte, dans le menu et dans le tiroir mobile. */
function BadgesCompte({ user }) {
  const role = libelleRole(user)
  return (
    <>
      {role && <span className="nav-user-dropdown-role">{role}</span>}
      {user.filiale && <span className="nav-user-dropdown-pays"><span>{user.filiale}</span></span>}
    </>
  )
}

/**
 * Menu du compte : une liste de liens qui se déplie (motif « disclosure »),
 * pas un `role="menu"`, qui promettrait une navigation aux flèches.
 */
function UserMenu({ user, onLogout }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const btnRef = useRef(null)
  const dropdownId = `nav-user-dropdown${useId()}`
  const superadmin = rolesDe(user).includes('superadmin')
  const admin = administre(user)

  useEffect(() => {
    if (!open) return undefined
    function onClickOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') {
        setOpen(false)
        btnRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onClickOutside)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onClickOutside)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div className="nav-user-menu" ref={ref}>
      <button
        ref={btnRef}
        type="button"
        className="nav-user-btn"
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        aria-controls={open ? dropdownId : undefined}
        aria-label={`Compte de ${[user.firstName, user.lastName].filter(Boolean).join(' ')}`}
      >
        <span className="nav-user-avatar" aria-hidden="true">{initiales(user)}</span>
        <span className="nav-user-name">{user.firstName}</span>
        <IconeChevron open={open} className="nav-user-chevron" />
      </button>

      {open && (
        <div id={dropdownId} className="nav-user-dropdown">
          <div className="nav-user-dropdown-head">
            <span className="nav-user-dropdown-name">{user.firstName} {user.lastName}</span>
            <div className="nav-user-dropdown-meta">
              <BadgesCompte user={user} />
            </div>
          </div>
          {(PORTAIL_URL || admin) && (
            <div className="nav-user-dropdown-section">
              {PORTAIL_URL && (
                <a href={PORTAIL_URL} className="nav-user-dropdown-item">
                  <IconeTableauDeBord size={16} className="nav-user-dropdown-item-icon" />
                  <span className="nav-user-dropdown-item-label">Retour au portail</span>
                  <span className="nav-user-dropdown-arrow" aria-hidden="true">→</span>
                </a>
              )}
              {admin && (
                <Link
                  to="/portail/administration"
                  className="nav-user-dropdown-item"
                  {...surApproche('Administration')}
                  onClick={() => setOpen(false)}
                >
                  <IconeEngrenage size={16} className="nav-user-dropdown-item-icon" />
                  <span className="nav-user-dropdown-item-label">Administration</span>
                  <span className="nav-user-dropdown-arrow" aria-hidden="true">→</span>
                </Link>
              )}
              {superadmin && (
                <Link
                  to="/portail/journal-erreurs"
                  className="nav-user-dropdown-item"
                  {...surApproche('JournalErreurs')}
                  onClick={() => setOpen(false)}
                >
                  <IconeBouee size={16} className="nav-user-dropdown-item-icon" />
                  <span className="nav-user-dropdown-item-label">Journal des erreurs</span>
                  <span className="nav-user-dropdown-arrow" aria-hidden="true">→</span>
                </Link>
              )}
            </div>
          )}
          <div className="nav-user-dropdown-divider" />
          <button
            type="button"
            className="nav-user-dropdown-item nav-user-dropdown-logout"
            onClick={() => { setOpen(false); onLogout() }}
          >
            <IconeSortie size={16} className="nav-user-dropdown-item-icon" />
            <span className="nav-user-dropdown-item-label">Se déconnecter</span>
          </button>
        </div>
      )}
    </div>
  )
}

function NavLinkList({ variant, activeKey, onSection }) {
  const mobile = variant === 'mobile'
  return (
    <ul className={mobile ? 'nav-mobile-links' : 'nav-links nav-links--portal-pills'}>
      {SECTIONS.map(section => {
        const { key, id, libelle, aide, Icone } = section
        const active = key === activeKey
        return (
          <li key={key}>
            <Link
              to={{ pathname: '/', hash: `#${id}` }}
              className={`nav-portal-pill${active ? ' active' : ''}${mobile ? ' nav-mobile-link' : ''}`}
              aria-current={active ? 'location' : undefined}
              title={aide}
              onClick={onSection(section)}
            >
              <span className="nav-portal-pill-icon" aria-hidden="true">
                <Icone size={mobile ? 20 : 18} />
              </span>
              <span className="nav-portal-pill-label">{libelle}</span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

/**
 * La barre du haut, au rendu de celle du portail (mode `appNav`).
 *
 * Connecté : pastilles des sections de l'accueil (suivi du défilement sur
 * l'accueil ; depuis un autre écran, retour à l'accueil sur la section) et
 * menu du compte.
 * Sur la connexion : mode « non connecté », sans lien vers d'autres pages.
 */
// Chargee a la premiere demande : ses styles restent hors du portail.
const Confirmer = lazy(() => import('../cr/Confirmer'))

export default function Nav() {
  const { pathname, hash } = useLocation()
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const { confirmer, fenetre } = useConfirmation()
  const onLogin = pathname === '/connexion'
  const onPortal = Boolean(user) && !onLogin
  const onHome = pathname === '/'

  const [menuOpen, setMenuOpen] = useState(false)
  const [hautTiroir, setHautTiroir] = useState(null)
  const navRef = useRef(null)
  const toggleRef = useRef(null)
  const panelRef = useRef(null)
  const menuInstanceId = useId()
  const mobileMenuId = `nav-mobile-menu${menuInstanceId}`

  const spyEnabled = onPortal && onHome
  const { activeKey, setActiveKey, refresh } = useNavScrollSpy(spyEnabled, SECTIONS)

  const closeMenu = useCallback(() => setMenuOpen(false), [])

  const onSection = section => (e) => {
    e.preventDefault()
    closeMenu()
    if (!onHome) {
      navigate({ pathname: '/', hash: `#${section.id}` })
      return
    }
    setActiveKey(section.key)
    defilerVers(section.id)
    window.history.pushState(window.history.state, '', `#${section.id}`)
    window.setTimeout(refresh, 600)
  }

  // Arrivée sur l'accueil par une ancre (depuis un autre écran ou un lien) :
  // on attend que la page ait pris sa place avant de défiler.
  useEffect(() => {
    if (!spyEnabled) return undefined
    const cible = sectionDuHash(hash)
    let defilement
    if (cible) {
      setActiveKey(cible.key)
      defilement = window.setTimeout(() => defilerVers(cible.id), 450)
    }
    const timers = [100, 450, 1000].map(ms => window.setTimeout(refresh, ms))
    return () => {
      timers.forEach(clearTimeout)
      window.clearTimeout(defilement)
    }
  }, [hash, spyEnabled, refresh, setActiveKey])

  const brandClick = spyEnabled
    ? (e) => {
        e.preventDefault()
        setActiveKey(null)
        defilerVers('')
        window.history.pushState(window.history.state, '', '/')
        closeMenu()
      }
    : undefined

  async function handleLogout() {
    // La deconnexion efface tout de l'appareil : ce qui attend part d'abord
    // (comptes rendus, appels deja en route), et ce qui n'a pas pu partir
    // n'est perdu qu'apres accord. Un module qui ne se charge pas (reseau)
    // n'empeche pas de se deconnecter.
    try {
      const [envois, appels] = await Promise.all([
        import('../../utils/brouillonsCompteRendu'),
        import('../../utils/appelQuotidien'),
      ])
      if (envois.saisiesEnAttente().comptesRendus.length) await envois.envoyerCeQuiAttend()
      await appels.attendreTousLesEnvois()
      const reste = envois.saisiesEnAttente()
      if ((reste.comptesRendus.length || reste.appels) && !await confirmer(confirmationDeconnexion(reste))) return
    } catch { /* rien a envoyer d'ici : la deconnexion se fait */ }
    const fermee = await logout()
    navigate('/connexion', { replace: true, state: fermee ? undefined : { avis: AVIS_DECONNEXION } })
    closeMenu()
  }

  useEffect(() => {
    closeMenu()
  }, [pathname, closeMenu])

  useEffect(() => {
    if (!menuOpen) return undefined

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // Le tiroir part du bas réel de la barre (plus basse que --nav-h sur mobile).
    setHautTiroir(navRef.current?.getBoundingClientRect().bottom ?? null)

    const onKeyDown = (e) => {
      // Menu du compte ouvert par-dessus le tiroir : Échap ne ferme que lui.
      if (e.key === 'Escape' && !navRef.current?.querySelector('.nav-user-dropdown')) {
        e.preventDefault()
        closeMenu()
        toggleRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)

    // Le reste de la page, masqué par le fond du tiroir, sort de l'ordre du
    // focus : les voisins de la barre deviennent inertes, à chaque niveau.
    const inertes = []
    for (let el = navRef.current; el && el !== document.body; el = el.parentElement) {
      for (const voisin of el.parentElement?.children ?? []) {
        if (voisin !== el && !voisin.inert) {
          voisin.inert = true
          inertes.push(voisin)
        }
      }
    }

    const focusTimer = window.setTimeout(() => {
      panelRef.current?.querySelector('a, button:not([tabindex="-1"])')?.focus()
    }, 0)

    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      window.clearTimeout(focusTimer)
      inertes.forEach(el => { el.inert = false })
    }
  }, [menuOpen, closeMenu])

  const navClass = [
    'nav',
    onLogin ? 'nav--login' : '',
    onPortal ? 'nav--portal nav--wide' : '',
    menuOpen ? 'nav--menu-open' : '',
  ].filter(Boolean).join(' ')

  return (
    <nav ref={navRef} className={navClass} aria-label="Navigation principale">
      <div className="nav-shell">
        <Link to="/" className="brand nav-brand" style={{ textDecoration: 'none' }} onClick={brandClick}>
          <img src={adresse('/assets/logo-cfao-mobility.jpg')} alt="cfao mobility" className="brand-mark" />
          <div className="brand-label">Academy<span>.</span></div>
        </Link>

        {onPortal && (
          <button
            ref={toggleRef}
            type="button"
            className="nav-toggle"
            aria-expanded={menuOpen}
            aria-controls={mobileMenuId}
            aria-label="Menu"
            onClick={() => setMenuOpen(v => !v)}
          >
            <span className="nav-toggle-bars" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
          </button>
        )}

        {onPortal && <NavLinkList variant="desktop" activeKey={activeKey} onSection={onSection} />}

        <div className="nav-actions">
          {onPortal && PORTAIL_URL && (
            <>
              <span className="nav-actions-sep nav-actions-sep--account" aria-hidden="true" />
              <a href={PORTAIL_URL} className="nav-cta nav-cta--ghost nav-home-btn">Retour au portail</a>
            </>
          )}

          {onPortal ? (
            <UserMenu user={user} onLogout={handleLogout} />
          ) : (
            <Link
              to="/connexion"
              className={`nav-cta${onLogin ? ' nav-cta--primary' : ' nav-cta--ghost'}`}
              aria-current={onLogin ? 'page' : undefined}
            >
              Se connecter
            </Link>
          )}
        </div>
      </div>

      {onPortal && (
        <div
          id={mobileMenuId}
          ref={panelRef}
          className="nav-mobile-panel"
          hidden={!menuOpen}
          style={menuOpen && hautTiroir != null ? { top: hautTiroir } : undefined}
        >
          <button
            type="button"
            className="nav-mobile-backdrop"
            tabIndex={-1}
            aria-hidden="true"
            onClick={closeMenu}
          />
          <div className="nav-mobile-drawer">
            <div className="nav-mobile-user-card">
              <span className="nav-mobile-user-avatar" aria-hidden="true">{initiales(user)}</span>
              <div className="nav-mobile-user-info">
                <span className="nav-mobile-user-name">{user.firstName} {user.lastName}</span>
                <div className="nav-mobile-user-badges">
                  <BadgesCompte user={user} />
                </div>
              </div>
            </div>

            <NavLinkList variant="mobile" activeKey={activeKey} onSection={onSection} />

            <div className="nav-mobile-foot">
              {PORTAIL_URL && (
                <a href={PORTAIL_URL} className="nav-mobile-foot-link" onClick={closeMenu}>
                  Retour au portail
                </a>
              )}
              {administre(user) && (
                <Link to="/portail/administration" className="nav-mobile-foot-link" onClick={closeMenu} {...surApproche('Administration')}>
                  Administration
                </Link>
              )}
              {rolesDe(user).includes('superadmin') && (
                <Link to="/portail/journal-erreurs" className="nav-mobile-foot-link" onClick={closeMenu} {...surApproche('JournalErreurs')}>
                  Journal des erreurs
                </Link>
              )}
              <button type="button" className="nav-mobile-foot-link nav-mobile-logout" onClick={handleLogout}>
                <IconeSortie size={16} />
                <span>Se déconnecter</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {fenetre.titre && <Suspense fallback={null}><Confirmer {...fenetre} /></Suspense>}
    </nav>
  )
}
