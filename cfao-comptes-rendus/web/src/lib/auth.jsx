import { createContext, useContext, useEffect, useState } from 'react'
import { adresse } from './adresse'
import { CLE_PROFIL as CLE } from '../utils/roles'
import { oublierAppareil, oublierVisite } from '../utils/memoireVisite'

const AuthContext = createContext(null)

// Le profil connecté, pour les modules qui le lisent hors de React
// (`brouillonsCompteRendu`). Il vient de la session du service ; on
// ne s'y fie jamais sans l'avoir vérifiée auprès de lui.
const SESSION = adresse('/cr-donnees/session')

// Ecrite a la deconnexion : les autres onglets ouverts l'apprennent par
// l'evenement `storage` et oublient aussi leur visite (revue securite P2-9).
const SIGNAL_DECONNEXION = 'cfao.cr.deconnexion'

/**
 * Retient le profil, ou oublie la visite sans profil. Sans profil, les
 * saisies gardees sur l'appareil restent : seule `logout` les efface.
 */
function retenir(profil) {
  try {
    if (profil) sessionStorage.setItem(CLE, JSON.stringify(profil))
    else sessionStorage.removeItem(CLE)
  } catch { /* stockage indisponible : la session du service suffit */ }
  if (!profil) oublierVisite()
}

async function appeler(chemin, options = {}) {
  const controle = new AbortController()
  const minuterie = setTimeout(() => controle.abort(), 5000)
  try {
    return await fetch(chemin, { credentials: 'same-origin', signal: controle.signal, ...options })
  } finally {
    clearTimeout(minuterie)
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  // Le temps de demander au service si une session est ouverte : sans
  // cette attente, un formateur connecté serait renvoyé vers la connexion.
  const [verification, setVerification] = useState(true)

  useEffect(() => {
    let actif = true
    appeler(SESSION)
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null)
      .then(profil => {
        if (!actif) return
        retenir(profil)
        setUser(profil)
        setVerification(false)
      })
    return () => { actif = false }
  }, [])

  useEffect(() => {
    const ailleurs = e => {
      if (e.key !== SIGNAL_DECONNEXION || !e.newValue) return
      retenir(null)
      setUser(null)
    }
    window.addEventListener('storage', ailleurs)
    return () => window.removeEventListener('storage', ailleurs)
  }, [])

  /** Connexion par le formulaire : renvoie null, ou le motif du refus. */
  async function connexion(identifiant, motDePasse, seSouvenir) {
    let r
    try {
      r = await appeler(adresse('/cr-donnees/connexion'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifiant: identifiant.trim(), motDePasse, seSouvenir }),
      })
    } catch {
      return 'NETWORK'
    }
    if (r.status === 401) return 'INVALID_CREDENTIALS'
    if (!r.ok) return 'GENERIC'
    const profil = await r.json()
    retenir(profil)
    setUser(profil)
    return null
  }

  /**
   * Deconnexion de cet appareil : tout ce que le portail y garde est efface,
   * dans cet onglet comme dans les autres. Rend `false` si le service n'a
   * pas confirme la fermeture de la session (a signaler a l'utilisateur).
   */
  async function logout() {
    let fermee = false
    try {
      const r = await appeler(adresse('/cr-donnees/deconnexion'), { method: 'POST' })
      fermee = r.ok
    } catch { /* service injoignable : l'appareil est oublie quand meme */ }
    retenir(null)
    oublierAppareil()
    try { localStorage.setItem(SIGNAL_DECONNEXION, String(Date.now())) } catch { /* stockage bloque */ }
    setUser(null)
    return fermee
  }

  if (verification) return null

  return (
    <AuthContext.Provider value={{ user, connexion, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
