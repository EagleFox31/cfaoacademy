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
import { REDIRECTIONS, versAssistant } from './utils/adressesModule'

/** Tout sauf la connexion demande un compte ouvert ; on y revient ensuite. */
function Protege({ avecBarre = true }) {
  const { user } = useAuth()
  const lieu = useLocation()
  if (!user) {
    const retour = `${lieu.pathname}${lieu.search}${lieu.hash}`
    return <Navigate to="/connexion" replace state={{ retour }} />
  }
  // L'accueil porte sa propre barre, comme l'accueil formateur du portail.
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

/** Pont (tranches 1 a 5) : la page d'un compte rendu ouvre l'assistant actuel. */
function PontCompteRendu() {
  const { id } = useParams()
  const lieu = useLocation()
  return <Navigate to={versAssistant(id, lieu.search)} replace state={lieu.state} />
}

// Les chemins sont ceux de l'ancien portail (`/portail/compte-rendu/*`) :
// les anciens liens et favoris redirigés vers ce module restent valables.
export default function App() {
  return (
    <AuthProvider>
      <AnnonceSelonRole />
      <Routes>
        <Route path="/connexion" element={<Connexion />} />
        <Route element={<Protege avecBarre={false} />}>
          <Route path="/" element={<ListeComptesRendus />} />
        </Route>
        <Route element={<Protege />}>
          <Route path="/portail/compte-rendu/nouveau" element={<TrainerReportNew />} />
          <Route path="/compte-rendu/:id" element={<PontCompteRendu />} />
          <Route path="/portail/journal-erreurs" element={<JournalErreurs />} />
          <Route path="/portail/administration" element={<Administration />} />
          <Route path="/portail/appel/:session" element={<AppelQuotidien />} />
          <Route path="/portail/appel/:session/:jour" element={<AppelQuotidien />} />
          {Object.entries(REDIRECTIONS).map(([ancienne, nouvelle]) => (
            <Route key={ancienne} path={ancienne} element={<Navigate to={nouvelle} replace />} />
          ))}
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  )
}
