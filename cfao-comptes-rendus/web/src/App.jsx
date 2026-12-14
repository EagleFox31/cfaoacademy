import { Suspense, useEffect, useState } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom'

import AnnonceMaintenance from './components/AnnonceMaintenance'
import AnnonceChargement from './components/cr/AnnonceChargement'
import AppShell from './components/AppShell'
import { AuthProvider, useAuth } from './lib/auth'
import Accueil from './pages/Accueil'
import ListeComptesRendus from './pages/ListeComptesRendus'
import Connexion from './pages/Connexion'
import CompteRendu from './pages/CompteRendu'
import { LISTE, REDIRECTIONS, versJourDAppel, versPageCompteRendu, versPageDEtape } from './utils/adressesModule'
import { lireJours } from './utils/appelQuotidien'
import { aLaDemande, prechargerEtapesAuRepos } from './utils/pagesALaDemande'
import { accedeAuModule } from './utils/roles'

const JournalErreurs = aLaDemande('JournalErreurs')
const Administration = aLaDemande('Administration')
const EtapeFormation = aLaDemande('EtapeFormation')
const EtapeObjectifs = aLaDemande('EtapeObjectifs')
const EtapeJour = aLaDemande('EtapeJour')
const EtapeNotes = aLaDemande('EtapeNotes')
const EtapeAvis = aLaDemande('EtapeAvis')
const EtapeRapport = aLaDemande('EtapeRapport')

/** Pendant l'ouverture d'une page chargee a la demande : rien a l'ecran, une annonce au lecteur d'ecran. */
const OUVERTURE = <AnnonceChargement enCours texte="Ouverture de la page…" />

/** Tout sauf la connexion demande un compte ouvert ; on y revient ensuite. */
function Protege({ avecBarre = true }) {
  const { user } = useAuth()
  const lieu = useLocation()
  // Les etapes se chargent pendant que le formateur lit la page ouverte.
  useEffect(() => (user && accedeAuModule(user) ? prechargerEtapesAuRepos() : undefined), [user])
  if (!user) {
    const retour = `${lieu.pathname}${lieu.search}${lieu.hash}`
    return <Navigate to="/connexion" replace state={{ retour }} />
  }
  // Compte sans role du module (apprenant…) : le service refuserait chaque donnee.
  if (!accedeAuModule(user)) return <AppShell><AccesReserve /></AppShell>
  // La liste porte sa propre barre (cadre du module), comme l'accueil formateur du portail.
  if (!avecBarre) return <Suspense fallback={OUVERTURE}><Outlet /></Suspense>
  return (
    <AppShell>
      <Suspense fallback={OUVERTURE}><Outlet /></Suspense>
    </AppShell>
  )
}

/** Ecran des comptes qui n'ont aucun role du module, au modele de l'administration. */
function AccesReserve() {
  return (
    <main className="portal-page cr-assistant cr-assistant--defile">
      <header className="cr-home-header cr-home-header--slim">
        <div className="container cr-entete-assistant">
          <h1 className="cr-home-title cr-home-title--sm">Comptes rendus de formation</h1>
        </div>
      </header>
      <section className="cr-etape">
        <div className="container cr-admin">
          <div className="cr-panel">
            <p className="cr-panel-hint">Accès réservé aux formateurs, aux lecteurs des comptes rendus et à l’administration.</p>
          </div>
        </div>
      </section>
    </main>
  )
}

// Chacun ne voit, dans l'annonce, que les changements qui le concernent.
function AnnonceSelonRole() {
  const { user } = useAuth()
  return <AnnonceMaintenance roles={user?.roles} />
}

/**
 * `/portail/compte-rendu/nouveau` (ancienne adresse) : ouvert sur une
 * session (ancien lien, favori), la page de l'etape demandee ; sans session,
 * la liste des comptes rendus a rediger : un compte rendu se commence
 * depuis la liste (DECISIONS 11/12).
 */
export function AssistantOuPage() {
  const lieu = useLocation()
  const page = versPageCompteRendu(lieu.search)
  return page ? <Navigate to={page} replace state={lieu.state} />
    : <Navigate to={`${LISTE}?onglet=a-rediger`} replace />
}

/**
 * `/compte-rendu/:id` : la page du compte rendu. Avec `?etape=N` ou
 * `?telecharger=1` (anciens liens), la page de l'etape, ou « Le rapport »,
 * qui telecharge (ouverte sur `page`).
 */
export function PontCompteRendu() {
  const { id } = useParams()
  const lieu = useLocation()
  const p = new URLSearchParams(lieu.search)
  if (!p.has('etape') && p.get('telecharger') !== '1') return <CompteRendu />
  return <Navigate to={versPageDEtape(id, lieu.search)} replace state={lieu.state} />
}

/**
 * Ancienne page d'appel `/portail/appel/:session[/:jour]` : l'appel se fait
 * desormais dans la page du jour du compte rendu. Un jour donne en date est
 * traduit en rang d'apres les jours d'appel de la session.
 */
export function RedirectionAppel() {
  const { session, jour } = useParams()
  const [jours, setJours] = useState()
  const cible = versJourDAppel(session, jour, jours)
  useEffect(() => {
    if (cible) return undefined
    let actif = true
    lireJours(session).then(js => js, () => null).then(js => { if (actif) setJours(js) })
    return () => { actif = false }
  }, [session, jour])
  if (cible) return <Navigate to={cible} replace />
  return <p className="container" role="status">Ouverture de l’appel…</p>
}

/** Les pages du module, qui portent leur propre barre (`CadreModule`). */
export const ROUTES_MODULE = [
  { path: '/', element: <Accueil /> },
  { path: LISTE, element: <ListeComptesRendus /> },
  { path: '/compte-rendu/:id', element: <PontCompteRendu /> },
  { path: '/compte-rendu/:id/formation', element: <EtapeFormation /> },
  { path: '/compte-rendu/:id/objectifs', element: <EtapeObjectifs /> },
  { path: '/compte-rendu/:id/jour', element: <EtapeJour /> },
  { path: '/compte-rendu/:id/jour/:n', element: <EtapeJour /> },
  { path: '/compte-rendu/:id/notes', element: <EtapeNotes /> },
  { path: '/compte-rendu/:id/avis', element: <EtapeAvis /> },
  { path: '/compte-rendu/:id/rapport', element: <EtapeRapport /> },
]

/** Les pages sous la barre du module, anciennes adresses comprises. */
export const ROUTES_PROTEGEES = [
  { path: '/portail/compte-rendu/nouveau', element: <AssistantOuPage /> },
  { path: '/portail/journal-erreurs', element: <JournalErreurs /> },
  { path: '/portail/administration', element: <Administration /> },
  { path: '/portail/appel/:session', element: <RedirectionAppel /> },
  { path: '/portail/appel/:session/:jour', element: <RedirectionAppel /> },
  ...Object.entries(REDIRECTIONS).map(([ancienne, nouvelle]) => (
    { path: ancienne, element: <Navigate to={nouvelle} replace /> })),
]

// Les chemins sont ceux de l'ancien portail (`/portail/compte-rendu/*`) :
// les anciens liens et favoris redirigés vers ce module restent valables.
export default function App() {
  return (
    <AuthProvider>
      <AnnonceSelonRole />
      <Routes>
        <Route path="/connexion" element={<Connexion />} />
        <Route element={<Protege avecBarre={false} />}>
          {ROUTES_MODULE.map(r => <Route key={r.path} path={r.path} element={r.element} />)}
        </Route>
        <Route element={<Protege />}>
          {ROUTES_PROTEGEES.map(r => <Route key={r.path} path={r.path} element={r.element} />)}
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  )
}
