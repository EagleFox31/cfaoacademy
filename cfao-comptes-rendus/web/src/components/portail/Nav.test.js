import { describe, expect, it } from 'vitest'
import { libelleRole, SECTIONS, sectionDuHash } from './Nav.jsx'

describe('barre du haut', () => {
  it("mène aux trois sections de l'accueil, dans leur ordre", () => {
    expect(SECTIONS.map(s => s.libelle)).toEqual(['Priorités', 'Comptes rendus', 'Sessions de formation'])
    expect(SECTIONS.map(s => s.id)).toEqual(['priorites', 'comptes-rendus', 'sessions-a-venir'])
  })

  it("retrouve la section désignée par l'ancre, aucune sinon", () => {
    expect(sectionDuHash('#comptes-rendus').key).toBe('comptes-rendus')
    expect(sectionDuHash('sessions-a-venir').key).toBe('sessions')
    expect(sectionDuHash('#inconnue')).toBeNull()
    expect(sectionDuHash('')).toBeNull()
    expect(sectionDuHash(undefined)).toBeNull()
  })

  it("affiche le premier rôle de la liste (administration avant animation)", () => {
    expect(libelleRole({ roles: ['trainer', 'superadmin'] })).toBe('Super Admin')
    expect(libelleRole({ roles: ['ki'] })).toBe('Key Instructor')
    expect(libelleRole({ roles: ['lecteur_cr'] })).toBe('Lecteur des comptes rendus')
    expect(libelleRole({})).toBeNull()
  })
})
