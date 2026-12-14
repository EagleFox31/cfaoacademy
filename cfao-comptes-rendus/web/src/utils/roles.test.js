import { describe, expect, it } from 'vitest'
import { accedeAuModule, administre, lecteurSeulement, peutRediger, rolesDe } from './roles'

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

describe('administre / peutRediger', () => {
  it("l'administration est ouverte a admin_referentiel et au superadmin seulement", () => {
    expect(administre({ roles: ['admin_referentiel'] })).toBe(true)
    expect(administre({ roles: ['superadmin'] })).toBe(true)
    for (const r of ['trainer', 'ki', 'pic', 'lecteur_cr', 'inconnu']) expect(administre({ roles: [r] })).toBe(false)
    expect(administre(null)).toBe(false)
  })
  it("admin_referentiel ne redige pas", () => {
    expect(peutRediger({ roles: ['admin_referentiel'] })).toBe(false)
    expect(peutRediger({ roles: ['admin_referentiel', 'lecteur_cr'] })).toBe(false)
    expect(peutRediger({ roles: ['trainer'] })).toBe(true)
  })
})

describe('accedeAuModule', () => {
  it('redacteurs, lecteur et administrateurs du referentiel', () => {
    for (const r of ['trainer', 'formateur', 'ki', 'pic', 'superadmin', 'lecteur_cr', 'admin_referentiel']) {
      expect(accedeAuModule({ roles: [r] })).toBe(true)
    }
  })
  it('refuse un apprenant ou un compte sans role', () => {
    expect(accedeAuModule({ roles: ['learner'] })).toBe(false)
    expect(accedeAuModule({ roles: [] })).toBe(false)
    expect(accedeAuModule(null)).toBe(false)
  })
})
