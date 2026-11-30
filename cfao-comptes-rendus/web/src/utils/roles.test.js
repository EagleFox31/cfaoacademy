import { describe, expect, it } from 'vitest'
import { lecteurSeulement, rolesDe } from './roles'

describe('lecteurSeulement', () => {
  it('le role lecteur seul', () => {
    expect(lecteurSeulement({ roles: ['lecteur_cr'] })).toBe(true)
    expect(lecteurSeulement({ roles: ['lecteur_cr', 'learner'] })).toBe(true)
  })
  it('un role qui ecrit l\'emporte', () => {
    for (const r of ['trainer', 'formateur', 'ki', 'pic', 'superadmin']) {
      expect(lecteurSeulement({ roles: ['lecteur_cr', r] })).toBe(false)
    }
  })
  it("admin_referentiel n'ecrit pas de compte rendu : avec le role lecteur, il lit seulement", () => {
    expect(lecteurSeulement({ roles: ['lecteur_cr', 'admin_referentiel'] })).toBe(true)
  })
  it('sans le role lecteur', () => {
    expect(lecteurSeulement(null)).toBe(false)
    expect(lecteurSeulement({ roles: ['trainer'] })).toBe(false)
    expect(rolesDe({ roles: 'trainer' })).toEqual([])
  })
})
