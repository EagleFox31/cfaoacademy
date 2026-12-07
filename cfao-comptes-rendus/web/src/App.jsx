import { Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom'

import AnnonceMaintenance from './components/AnnonceMaintenance'
import AppShell from './components/AppShell'
import { AuthProvider, useAuth } from './lib/auth'
import ListeComptesRendus from './pages/ListeComptesRendus'
import Connexion from './pages/Connexion'
import JournalErreurs from './pages/JournalErreurs'
import Administration from './pages/Administration'
import AppelQuotidien from './pages/AppelQuotidien'
import TrainerReportNew from './pages/TrainerReportNew'
import CompteRendu from './pages/CompteRendu'
import EtapeFormation from './pages/EtapeFormation'
import EtapeObjectifs from './pages/EtapeObjectifs'
import EtapeJour from './pages/EtapeJour'
import { REDIRECTIONS, versAssistant, versPageCompteRendu } from './utils/adressesModule'

/** Tout sauf la connexion demande un compte ouvert ; on y revient ensuite. */
function Protege({ avecBarre = true }) {
  const { user } = useAuth()
  const lieu = useLocation()
  if (!user) {
    const retour = `${lieu.pathname}${lieu.search}${lieu.hash}`
    return <Navigate to="/connexion" replace state={{ retour }} />
  }
  // La liste porte sa propre barre (cadre du module), comme l'accueil formateur du portail.
  if (!avecBarre) return <Outlet />
  return (
    <AppShell>
      <Outlet />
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
 * favori) : la page du compte rendu le remplace. Avec `?etape=N` ou
 * `?telecharger=1`, l'assistant reste servi (pont des pages du module).
 */
export function AssistantOuPage() {
  const lieu = useLocation()
  const page = versPageCompteRendu(lieu.search)
  return page ? <Navigate to={page} replace state={lieu.state} /> : <TrainerReportNew />
}

/**
 * `/compte-rendu/:id` : la page du compte rendu ; avec `?etape=N` ou
 * `?telecharger=1` (actions de la liste, liens des etapes), le pont vers
 * l'assistant, tant que les pages d'etape ne sont pas refaites.
 */
export function PontCompteRendu() {
  const { id } = useParams()
  const lieu = useLocation()
  const p = new URLSearchParams(lieu.search)
  if (!p.has('etape') && p.get('telecharger') !== '1') return <CompteRendu />
  return <Navigate to={versAssistant(id, lieu.search)} replace state={lieu.state} />
}

/** Les pages du module, qui portent leur propre barre (`CadreModule`). */
export const ROUTES_MODULE = [
  { path: '/', element: <ListeComptesRendus /> },
  { path: '/compte-rendu/:id', element: <PontCompteRendu /> },
  { path: '/compte-rendu/:id/formation', element: <EtapeFormation /> },
  { path: '/compte-rendu/:id/objectifs', element: <EtapeObjectifs /> },
  { path: '/compte-rendu/:id/jour', element: <EtapeJour /> },
  { path: '/compte-rendu/:id/jour/:n', element: <EtapeJour /> },
]

/** Les pages sous la barre du module, anciennes adresses comprises. */
export const ROUTES_PROTEGEES = [
  { path: '/portail/compte-rendu/nouveau', element: <AssistantOuPage /> },
  { path: '/portail/journal-erreurs', element: <JournalErreurs /> },
  { path: '/portail/administration', element: <Administration /> },
  { path: '/portail/appel/:session', element: <AppelQuotidien /> },
  { path: '/portail/appel/:session/:jour', element: <AppelQuotidien /> },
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
