import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  basculer, creerCompte, estMoi, lireComptes, modifierCompte, nomComplet, nouveauMotDePasse, texteTrace,
} from './comptesLocaux'

const reponse = (status, corps) => ({ status, ok: status < 400, json: async () => corps })
afterEach(() => vi.unstubAllGlobals())

describe('comptes locaux (superadmin)', () => {
  it('un refus (403) ou des comptes gérés ailleurs (409) masquent l’écran', async () => {
    for (const s of [403, 409]) {
      vi.stubGlobal('fetch', vi.fn(async () => reponse(s, {})))
      expect(await lireComptes()).toBeNull()
    }
  })
  it('une autre erreur remonte le message du service', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reponse(409, { erreur: 'identifiant deja pris' })))
    await expect(creerCompte({ identifiant: 'f.a' })).rejects.toThrow('identifiant deja pris')
    vi.stubGlobal('fetch', vi.fn(async () => ({ status: 500, ok: false, json: async () => { throw new Error() } })))
    await expect(lireComptes()).rejects.toThrow('500')
  })
  it('chaque action appelle sa route, identifiant encodé', async () => {
    const f = vi.fn(async () => reponse(200, { ok: 1 }))
    vi.stubGlobal('fetch', f)
    await modifierCompte('a b', { actif: false })
    await nouveauMotDePasse('f.a')
    expect(f.mock.calls[0][0]).toMatch(/\/cr-donnees\/administration\/comptes\/a%20b$/)
    expect(f.mock.calls[0][1]).toMatchObject({ method: 'PATCH', body: '{"actif":false}' })
    expect(f.mock.calls[1][0]).toMatch(/\/comptes\/f\.a\/mot-de-passe$/)
    expect(f.mock.calls[1][1].method).toBe('POST')
  })
  it('nom, trace, compte de la personne connectée', () => {
    expect(nomComplet({ firstName: 'Marie', lastName: 'Fictive' })).toBe('Marie Fictive')
    expect(nomComplet({ identifiant: 'x.y' })).toBe('x.y')
    expect(texteTrace({ le: '2026-12-01T13:05:00Z', auteur: 'tech', auteurNom: 'Equipe Technique', action: 'nouveau mot de passe', cible: 'f.b' }))
      .toMatch(/^\d{2}\/12\/2026 \d{2}:\d{2} · Equipe Technique · nouveau mot de passe · f\.b$/)
    expect(estMoi({ id: 'tech', identifiant: 'tech' }, { id: 'tech' })).toBe(true)
    expect(estMoi({ id: 'f-a', identifiant: 'f.a' }, { id: 'tech' })).toBe(false)
    expect(estMoi({ id: 'f-a' }, null)).toBe(false)
  })
  it('les rôles cochés gardent l’ordre du service', () => {
    const ordre = ['trainer', 'lecteur_cr', 'superadmin']
    expect(basculer(['superadmin'], 'trainer', true, ordre)).toEqual(['trainer', 'superadmin'])
    expect(basculer(['trainer', 'superadmin'], 'trainer', false, ordre)).toEqual(['superadmin'])
  })
})
