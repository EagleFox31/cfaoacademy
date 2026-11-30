import Nav from './portail/Nav'
import { useAuth } from '../lib/auth'
import usePortalBackground from '../hooks/usePortalBackground'

/**
 * Les pages du module sous la barre du portail (l'accueil a la sienne), sur la
 * même photo de fond que l'accueil.
 */
export default function AppShell({ children }) {
  const { user } = useAuth()
  usePortalBackground(user)
  return (
    <>
      <Nav />
      {children}
    </>
  )
}
