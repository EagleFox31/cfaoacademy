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

/**
 * Le module sert ceux qui redigent, lisent ou administrent les comptes
 * rendus ; le service refuse leurs donnees aux autres (un apprenant, par exemple).
 */
export const accedeAuModule = user =>
  peutRediger(user) || rolesDe(user).some(r => r === 'lecteur_cr' || r === 'admin_referentiel')

/** Correction des sessions (T4) : l'administrateur du referentiel seul (Cerbos `referentiel:modifier`). */
export const corrigeSessions = user => rolesDe(user).includes('admin_referentiel')

/** Le compte est superadmin : lui seul gere les comptes (D4). */
export const estSuperadmin = user => rolesDe(user).includes('superadmin')

/**
 * Libelle de chaque role, des droits d'administration a l'animation des
 * sessions : le menu du compte affiche le premier que porte le compte,
 * l'ecran des comptes les affiche tous.
 */
export const LIBELLES_ROLES = [
  ['superadmin', 'Super Admin'],
  ['admin_referentiel', 'Administrateur du référentiel'],
  ['ki', 'Key Instructor'],
  ['pic', 'PIC'],
  ['trainer', 'Formateur'],
  ['formateur', 'Formateur'],
  ['lecteur_cr', 'Lecteur des comptes rendus'],
]

/** Le libelle d'un role, ou le role lui-meme s'il n'est pas connu. */
export const libelleDe = role => LIBELLES_ROLES.find(([r]) => r === role)?.[1] ?? role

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
