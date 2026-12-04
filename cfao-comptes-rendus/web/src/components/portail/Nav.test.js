import { describe, expect, it } from 'vitest'
import { libelleRole } from './Nav.jsx'

describe('barre du haut', () => {
  it("affiche le premier rôle de la liste (administration avant animation)", () => {
    expect(libelleRole({ roles: ['trainer', 'superadmin'] })).toBe('Super Admin')
    expect(libelleRole({ roles: ['ki'] })).toBe('Key Instructor')
    expect(libelleRole({ roles: ['lecteur_cr'] })).toBe('Lecteur des comptes rendus')
    expect(libelleRole({})).toBeNull()
  })
})
