import { afterEach, describe, expect, it, vi } from 'vitest'
import { CHARGEURS, ETAPES, precharger, prechargerEtapesAuRepos, surApproche } from './pagesALaDemande'

afterEach(() => { vi.useRealTimers() })

describe('pages a la demande', () => {
  it('chaque page chargee a la demande a son chargeur, les pages des cinq etapes comprises', () => {
    expect(ETAPES).toHaveLength(6)
    for (const nom of [...ETAPES, 'Administration', 'JournalErreurs']) expect(typeof CHARGEURS[nom]).toBe('function')
  })

  it('precharger appelle les chargeurs demandes et ignore un echec (hors connexion)', async () => {
    const a = vi.fn(() => Promise.resolve({}))
    const b = vi.fn(() => Promise.reject(new Error('hors connexion')))
    expect(() => precharger(['a', 'b', 'inconnue'], { a, b })).not.toThrow()
    await Promise.resolve()
    expect(a).toHaveBeenCalledOnce()
    expect(b).toHaveBeenCalledOnce()
  })

  it('au repos : passe par requestIdleCallback et peut etre annule', () => {
    const fenetre = { requestIdleCallback: vi.fn(() => 7), cancelIdleCallback: vi.fn() }
    const annuler = prechargerEtapesAuRepos(fenetre)
    expect(fenetre.requestIdleCallback).toHaveBeenCalledOnce()
    annuler()
    expect(fenetre.cancelIdleCallback).toHaveBeenCalledWith(7)
  })

  it('sans requestIdleCallback : un minuteur, annule sans rien charger', () => {
    vi.useFakeTimers()
    const annuler = prechargerEtapesAuRepos({})
    expect(vi.getTimerCount()).toBe(1)
    annuler()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('surApproche donne survol, focus et toucher', () => {
    expect(Object.keys(surApproche('Administration')).sort()).toEqual(['onFocus', 'onMouseEnter', 'onTouchStart'])
  })
})
