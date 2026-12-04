import Nav from './portail/Nav'
import { useAuth } from '../lib/auth'
import usePortalBackground from '../hooks/usePortalBackground'

/**
 * Les pages du module sous la barre du portail (la liste « Tous les comptes
 * rendus » a la sienne), sur la photo de fond du portail.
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
