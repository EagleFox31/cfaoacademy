import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ecrireVisite, lireVisite, oublierVisite, surOubli } from './memoireVisite'
import { CLE_PROFIL } from './roles'

// Un sessionStorage minimal : les tests tournent sous Node.
function magasin() {
  const m = new Map()
  return {
    get length() { return m.size },
    key: i => [...m.keys()][i] ?? null,
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)) },
    removeItem: k => { m.delete(k) },
  }
}

beforeEach(() => vi.stubGlobal('sessionStorage', magasin()))

describe('memoireVisite', () => {
  it('rend ce qui a ete retenu, pour le meme compte seulement', () => {
    ecrireVisite('sessions', { sessions: [{ id: '1' }] }, 'u1')
    expect(lireVisite('sessions', 'u1')).toEqual({ sessions: [{ id: '1' }] })
    expect(lireVisite('sessions', 'u2')).toBeNull()
  })
  it('sans compte precise : celui du profil retenu ; sans profil, rien', () => {
    ecrireVisite('x', 1)
    expect(lireVisite('x')).toBeNull()
    sessionStorage.setItem(CLE_PROFIL, JSON.stringify({ id: 'u7' }))
    ecrireVisite('x', 2)
    expect(lireVisite('x', 'u7')).toBe(2)
  })
  it('la deconnexion efface tous les comptes, rien d autre', () => {
    sessionStorage.setItem('autre', 'garde')
    ecrireVisite('a', 1, 'u1'); ecrireVisite('b', 2, 'u2')
    oublierVisite()
    expect(lireVisite('a', 'u1')).toBeNull()
    expect(lireVisite('b', 'u2')).toBeNull()
    expect(sessionStorage.getItem('autre')).toBe('garde')
  })
  it('stockage indisponible : ni lecture ni ecriture ne cassent la page', () => {
    vi.stubGlobal('sessionStorage', { getItem() { throw new Error('bloque') }, setItem() { throw new Error('plein') } })
    expect(() => ecrireVisite('a', 1, 'u1')).not.toThrow()
    expect(lireVisite('a', 'u1')).toBeNull()
    expect(() => oublierVisite()).not.toThrow()
  })
  it('la deconnexion vide aussi les memoires inscrites, meme si l une echoue', () => {
    const videe = vi.fn()
    surOubli(() => { throw new Error('resiste') })
    surOubli(videe)
    ecrireVisite('a', 1, 'u1')
    oublierVisite()
    expect(videe).toHaveBeenCalledTimes(1)
    expect(lireVisite('a', 'u1')).toBeNull()
  })
  it('une valeur illisible vaut rien', () => {
    sessionStorage.setItem('cfao.cr.visite.u1.y', '{abime')
    expect(lireVisite('y', 'u1')).toBeNull()
  })
})
