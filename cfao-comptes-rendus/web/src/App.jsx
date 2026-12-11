import { Suspense, useEffect, useState } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom'

import AnnonceMaintenance from './components/AnnonceMaintenance'
import AnnonceChargement from './components/cr/AnnonceChargement'
import AppShell from './components/AppShell'
import { AuthProvider, useAuth } from './lib/auth'
import Accueil from './pages/Accueil'
import ListeComptesRendus from './pages/ListeComptesRendus'
import Connexion from './pages/Connexion'
import TrainerReportNew from './pages/TrainerReportNew'
import CompteRendu from './pages/CompteRendu'
import { LISTE, REDIRECTIONS, versAssistant, versEtape, versJourDAppel, versPageCompteRendu, versRapport } from './utils/adressesModule'
import { lireJours } from './utils/appelQuotidien'
import { aLaDemande, prechargerEtapesAuRepos } from './utils/pagesALaDemande'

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
  useEffect(() => (user ? prechargerEtapesAuRepos() : undefined), [user])
  if (!user) {
    const retour = `${lieu.pathname}${lieu.search}${lieu.hash}`
    return <Navigate to="/connexion" replace state={{ retour }} />
  }
  // La liste porte sa propre barre (cadre du module), comme l'accueil formateur du portail.
  if (!avecBarre) return <Suspense fallback={OUVERTURE}><Outlet /></Suspense>
  return (
    <AppShell>
      <Suspense fallback={OUVERTURE}><Outlet /></Suspense>
    </AppShell>
  )
}

// Chacun ne voit, dans l'annonce, que les changements qui le concernent.
function AnnonceSelonRole() {
  const { user } = useAuth()
  return <AnnonceMaintenance roles={user?.roles} />
}

/**
 * L'assistant ouvert sur une session sans etape demandee (ancien lien,
 * favori) : la page du compte rendu le remplace ; avec `?telecharger=1`, la
 * page « Le rapport ». Avec `?etape=N`, l'assistant reste servi (pont des
 * pages du module).
 */
export function AssistantOuPage() {
  const lieu = useLocation()
  const page = versPageCompteRendu(lieu.search)
  return page ? <Navigate to={page} replace state={lieu.state} /> : <TrainerReportNew />
}

/**
 * `/compte-rendu/:id` : la page du compte rendu. Avec `?etape=4`, la page
 * des notes ; `?etape=5`, la page « Le rapport » (ouverte sur `page`) ;
 * `?telecharger=1` (anciens liens), la page « Le rapport », qui telecharge ;
 * avec une autre etape, le pont vers l'assistant.
 */
export function PontCompteRendu() {
  const { id } = useParams()
  const lieu = useLocation()
  const p = new URLSearchParams(lieu.search)
  const telecharger = p.get('telecharger') === '1'
  if (!p.has('etape') && !telecharger) return <CompteRendu />
  // Les etapes 4 et 5 et le telechargement ont leur page ; les etapes 1 a 3 passent par l'assistant.
  const etape = Number.parseInt(p.get('etape'), 10)
  if (!telecharger && etape === 4) {
    return <Navigate to={versEtape(id, 4)} replace state={lieu.state} />
  }
  if (telecharger || etape === 5) {
    return <Navigate to={versRapport(id, p.get('page'), { telecharger })} replace state={lieu.state} />
  }
  return <Navigate to={versAssistant(id, lieu.search)} replace state={lieu.state} />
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
