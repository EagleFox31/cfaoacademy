import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DIFFERE_APERCU, convertirPage } from './ApercuReel'

// Un service de conversion qui ne repond pas tant qu'on ne le lui dit pas.
let demandes
beforeEach(() => {
  vi.useFakeTimers()
  demandes = []
  vi.stubGlobal('fetch', vi.fn((url, options) => new Promise((fin, refus) => {
    demandes.push({ url, options, repondre: () => fin({ ok: true, blob: async () => 'image' }) })
    options.signal.addEventListener('abort', () => refus(new DOMException('abandon', 'AbortError')))
  })))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const DEMANDE = { diapo: 'jour', valeurs: { titre: 'Jour 1' } }

describe("la conversion d'une page", () => {
  it('part apres le differe de frappe et rend son image', async () => {
    const pret = vi.fn()
    convertirPage(DEMANDE, { pret, echec: vi.fn() })
    await vi.advanceTimersByTimeAsync(DIFFERE_APERCU - 1)
    expect(demandes).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(JSON.parse(demandes[0].options.body)).toEqual({ ...DEMANDE, voisines: [] })
    demandes[0].repondre()
    await vi.advanceTimersByTimeAsync(0)
    expect(pret).toHaveBeenCalledWith('image')
  })

  it('changee avant le differe (autre page, frappe), elle ne part pas', async () => {
    const annuler = convertirPage(DEMANDE, { pret: vi.fn(), echec: vi.fn() })
    annuler()
    await vi.advanceTimersByTimeAsync(DIFFERE_APERCU)
    expect(demandes).toHaveLength(0)
  })

  it('depassee en vol (changement de diapo ou demontage), la requete est abandonnee, sans erreur affichee', async () => {
    const pret = vi.fn()
    const echec = vi.fn()
    const annuler = convertirPage(DEMANDE, { pret, echec })
    await vi.advanceTimersByTimeAsync(DIFFERE_APERCU)
    const { signal } = demandes[0].options
    expect(signal.aborted).toBe(false)
    annuler()
    expect(signal.aborted).toBe(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(pret).not.toHaveBeenCalled()
    expect(echec).not.toHaveBeenCalled()
  })

  it('un service qui refuse est signale', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503 })))
    const echec = vi.fn()
    convertirPage(DEMANDE, { pret: vi.fn(), echec })
    await vi.advanceTimersByTimeAsync(DIFFERE_APERCU)
    expect(echec.mock.calls[0][0].message).toBe('503')
  })
})
