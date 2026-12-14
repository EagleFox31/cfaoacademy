import { beforeEach, describe, expect, it, vi } from 'vitest'

// Un stockage de navigateur minimal (les tests tournent sous Node).
function magasin() {
  const m = new Map()
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
    key: i => [...m.keys()][i] ?? null,
    get length() { return m.size },
  }
}

describe('deconnexion (revue securite m3)', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal('localStorage', magasin())
    vi.stubGlobal('sessionStorage', magasin())
    vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} })
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} })
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 503, json: async () => ({}) }))
  })

  it('efface les caches redonnes par le service, garde les saisies et les copies', async () => {
    await import('./brouillonsCompteRendu')
    const { oublierVisite } = await import('./memoireVisite')
    const garder = ['cfao.comptes-rendus.f-demo', 'cfao.comptes-rendus.f-demo.copies', 'cfao-appel:12:2026-01-05']
    const effacer = ['cfao.comptes-rendus.f-demo.consultation', 'cfao.comptes-rendus.f-autre.formateurs']
    for (const k of [...garder, ...effacer]) localStorage.setItem(k, '{}')
    oublierVisite()
    expect(garder.filter(k => localStorage.getItem(k) === null)).toEqual([])
    expect(effacer.filter(k => localStorage.getItem(k) !== null)).toEqual([])
  })
})
