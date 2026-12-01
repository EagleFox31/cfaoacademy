/**
 * Ce que les roles du compte connecte permettent dans le module. Les
 * roles sont ceux du service (`/cr-donnees/session`) : `trainer`, `ki`,
 * `pic`, `lecteur_cr`, `admin_referentiel`, `superadmin`.
 */

/** Roles qui animent des sessions (le portail historique disait `formateur`). */
export const ROLES_FORMATEUR = ['formateur', 'trainer', 'ki', 'pic']

/**
 * Roles qui peuvent ecrire un compte rendu. `admin_referentiel` n'y est
 * pas : Cerbos ne lui donne que `deverrouiller` sur un compte rendu.
 */
const ECRIVAINS = [...ROLES_FORMATEUR, 'superadmin']

export const rolesDe = user => (Array.isArray(user?.roles) ? user.roles : [])

/** Le compte a au moins un role qui ecrit un compte rendu. */
export const peutRediger = user => rolesDe(user).some(r => ECRIVAINS.includes(r))

/**
 * Acces au menu « Administration » (D3) : l'administrateur du referentiel
 * et le superadmin. Le service decide seul de chaque action (Cerbos).
 */
export const administre = user =>
  rolesDe(user).some(r => r === 'admin_referentiel' || r === 'superadmin')

/**
 * Lecteur des comptes rendus, sans autre role qui ecrit : il consulte
 * tous les comptes rendus, les apercoit et les telecharge, sans jamais
 * les modifier ni les supprimer.
 */
export function lecteurSeulement(user) {
  const roles = rolesDe(user)
  return roles.includes('lecteur_cr') && !roles.some(r => ECRIVAINS.includes(r))
}

/** Ou `lib/auth.jsx` retient le profil connecte, pour les modules hors de React. */
export const CLE_PROFIL = 'cfao_mock_user'

/** Le profil retenu a la connexion (voir `lib/auth.jsx`), hors de React. */
export function profilRetenu() {
  try {
    return JSON.parse(sessionStorage.getItem(CLE_PROFIL) || 'null')
  } catch {
    return null
  }
}
