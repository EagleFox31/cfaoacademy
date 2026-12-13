import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// La regle des pages est remplacee par un compteur choisi par chaque test.
let reste = 0
vi.mock('./pagesRapport', () => ({
  pagesARemplir: () => reste,
  compteRenduTermine: b => !!b?.termineLe && reste === 0,
}))

let stockage
beforeEach(() => {
  vi.useFakeTimers()
  stockage = new Map()
  const magasin = m => ({
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
  })
  vi.stubGlobal('localStorage', magasin(stockage))
  vi.stubGlobal('sessionStorage', magasin(new Map([['cfao_mock_user', '{"id":"f1"}']])))
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} })
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} })
  vi.stubGlobal('fetch', async () => ({ ok: false, status: 404, json: async () => ({}) }))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const SAISIE = { sessionId: 'manuel-1', manuel: true, intitule: 'Essai', textes: { a: 'x' }, phase: 4 }

async function module() {
  vi.resetModules()
  return import('./brouillonsCompteRendu')
}

describe('« Terminé » suit termineLe, comme le serveur', () => {
  it('toutes les pages remplies sans PowerPoint produit : reste en cours', async () => {
    reste = 0
    const m = await module()
    m.enregistrer('manuel-1', SAISIE)
    expect(m.brouillonsEnregistres()[0].termine).toBe(false)
  })

  it('produit complet : terminé', async () => {
    reste = 0
    const m = await module()
    m.enregistrer('manuel-1', { ...SAISIE, termineLe: '2026-11-30T10:00:00Z' })
    expect(m.brouillonsEnregistres().filter(m.estTermine).map(b => b.id)).toEqual(['manuel-1'])
  })

  it('une page videe apres coup retire termineLe : le compte rendu redevient en cours', async () => {
    reste = 0
    const m = await module()
    m.enregistrer('manuel-1', { ...SAISIE, termineLe: '2026-11-30T10:00:00Z' })
    reste = 1
    m.enregistrer('manuel-1', { ...SAISIE, textes: { a: '' , b: 'y' }, termineLe: '2026-11-30T10:00:00Z' })
    expect(m.recuperer('manuel-1').termineLe).toBeUndefined()
    expect(m.brouillonsEnregistres().filter(b => !m.estTermine(b)).map(b => b.id)).toEqual(['manuel-1'])
  })
})
