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

  it("efface tout ce que le portail garde sur l'appareil, tous comptes confondus", async () => {
    await import('./brouillonsCompteRendu')
    const { oublierAppareil } = await import('./memoireVisite')
    const effacer = ['cfao.comptes-rendus.f-demo', 'cfao.comptes-rendus.f-demo.copies', 'cfao-appel:12:2026-01-05',
      'cfao.comptes-rendus.f-demo.consultation', 'cfao.comptes-rendus.f-autre.formateurs', 'cfao.comptes-rendus']
    const garder = ['autre-application']
    for (const k of [...garder, ...effacer]) localStorage.setItem(k, '{}')
    oublierAppareil()
    expect(effacer.filter(k => localStorage.getItem(k) !== null)).toEqual([])
    expect(garder.filter(k => localStorage.getItem(k) === null)).toEqual([])
  })

  it("compte les appels en attente, puis plus rien apres l'oubli", async () => {
    const { saisiesEnAttente } = await import('./brouillonsCompteRendu')
    const { oublierAppareil } = await import('./memoireVisite')
    localStorage.setItem('cfao-appel:12:2026-01-05', '{"s1":"absent"}')
    localStorage.setItem('cfao-appel:12:2026-01-06', '{"s1":"present"}')
    expect(saisiesEnAttente()).toEqual({ comptesRendus: [], appels: 2 })
    oublierAppareil()
    expect(saisiesEnAttente()).toEqual({ comptesRendus: [], appels: 0 })
  })

  it("une visite oubliee sans deconnexion (session expiree) garde les saisies de l'appareil", async () => {
    const { oublierVisite } = await import('./memoireVisite')
    localStorage.setItem('cfao.comptes-rendus.f-demo', '{}')
    localStorage.setItem('cfao-appel:12:2026-01-05', '{}')
    oublierVisite()
    expect(localStorage.length).toBe(2)
  })

  it("annonce ce qui sera perdu", async () => {
    const { confirmationDeconnexion } = await import('./textesConfirmation')
    const t = confirmationDeconnexion({ comptesRendus: ['a', 'b'], appels: 1 })
    expect(t.texte).toContain('2 comptes rendus et 1 appel')
    expect(t.texte).toContain('seront perdues')
  })
})
