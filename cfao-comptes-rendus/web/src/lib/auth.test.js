import { beforeEach, describe, expect, it, vi } from 'vitest'

// Le fournisseur est appele comme une fonction : ses effets s'executent tout
// de suite et `setUser` est observe (les tests tournent sous Node, sans DOM).
const etat = vi.hoisted(() => ({ setUser: null, ecouteurs: {} }))
vi.mock('react', async original => {
  const vrai = await original()
  return {
    ...vrai,
    // `verification` (true au depart) vaut deja false : le fournisseur rend son contexte.
    useState: v => [v === true ? false : v, v === null ? etat.setUser : () => {}],
    useEffect: effet => { effet() },
  }
})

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

const BROUILLONS = ['cfao.comptes-rendus.f-demo', 'cfao-appel:12:2026-01-05']
const VISITE = 'cfao.cr.visite.u7.sessions'
const attendre = () => new Promise(fin => setTimeout(fin, 0))

async function demarrer(reponse) {
  vi.stubGlobal('fetch', vi.fn(reponse))
  const { AuthProvider } = await import('./auth')
  const rendu = AuthProvider({ children: null })
  await attendre()
  return rendu.props.value
}

describe('session et appareil (revue securite P2-1, P2-8, P2-9)', () => {
  beforeEach(() => {
    vi.resetModules()
    etat.setUser = vi.fn()
    etat.ecouteurs = {}
    vi.stubGlobal('localStorage', magasin())
    vi.stubGlobal('sessionStorage', magasin())
    vi.stubGlobal('window', {
      addEventListener: (nom, f) => { etat.ecouteurs[nom] = f },
      removeEventListener() {},
    })
    for (const k of BROUILLONS) localStorage.setItem(k, '{"a":1}')
    sessionStorage.setItem(VISITE, '[]')
  })

  const gardes = () => BROUILLONS.filter(k => localStorage.getItem(k) !== null)

  it('une session refusee au demarrage (401) garde les brouillons non envoyes', async () => {
    await demarrer(async () => ({ ok: false, status: 401 }))
    expect(etat.setUser).toHaveBeenCalledWith(null)
    expect(gardes()).toEqual(BROUILLONS)
    expect(sessionStorage.getItem(VISITE)).toBeNull()
  })

  it('un service injoignable ou en panne au demarrage garde aussi les brouillons', async () => {
    await demarrer(async () => { throw new Error('delai depasse') })
    expect(gardes()).toEqual(BROUILLONS)
    vi.resetModules()
    await demarrer(async () => ({ ok: false, status: 502 }))
    expect(gardes()).toEqual(BROUILLONS)
  })

  it('la deconnexion efface l appareil, previent les autres onglets et rend true', async () => {
    const { logout } = await demarrer(async () => ({ ok: true, json: async () => ({ id: 'u7' }) }))
    expect(await logout()).toBe(true)
    expect(gardes()).toEqual([])
    expect(localStorage.getItem('cfao.cr.deconnexion')).toMatch(/^\d+$/)
    expect(etat.setUser).toHaveBeenLastCalledWith(null)
  })

  it('une deconnexion non confirmee par le service efface quand meme et rend false', async () => {
    const { logout } = await demarrer(async () => ({ ok: true, json: async () => ({ id: 'u7' }) }))
    fetch.mockImplementation(async () => { throw new Error('reseau') })
    expect(await logout()).toBe(false)
    expect(gardes()).toEqual([])
  })

  it('un autre onglet qui se deconnecte ferme la visite de celui-ci', async () => {
    await demarrer(async () => ({ ok: true, json: async () => ({ id: 'u7' }) }))
    sessionStorage.setItem(VISITE, '[]')
    etat.setUser.mockClear()
    etat.ecouteurs.storage({ key: 'autre', newValue: '1' })
    expect(etat.setUser).not.toHaveBeenCalled()
    etat.ecouteurs.storage({ key: 'cfao.cr.deconnexion', newValue: '123' })
    expect(etat.setUser).toHaveBeenCalledWith(null)
    expect(sessionStorage.getItem(VISITE)).toBeNull()
  })
})
