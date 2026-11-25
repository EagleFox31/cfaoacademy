// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getCopy } from '../../i18n/index.js'

vi.mock('../../hooks/useLocale', () => ({ default: s => ({ t: getCopy(s, 'fr'), locale: 'fr' }) }))
vi.mock('../../lib/planningApi.js', () => ({ planningApi: { yearAbc: vi.fn(), yearSummary: vi.fn() } }))

const { planningApi } = await import('../../lib/planningApi.js')
const { default: CenterBesoinsPlaces, lignesPlaces, resteAPlacer, totauxPlaces } = await import('./CenterBesoinsPlaces.jsx')

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const T = getCopy('centerHome', 'fr')
const TCLE = getCopy('costKey', 'fr')

// Données factices calquées sur la feuille « MOTORS GLOBAL » 2026 : mêmes totaux par marque et pour Togo / Côte d'Ivoire.
const MARQUES = [
  ['TOYOTA', 'Toyota'], ['SUZUKI', 'Suzuki'], ['STELLANTIS', 'Stellantis'], ['MERCEDES', 'Mercedes'],
  ['BYD', 'BYD'], ['OMODA', 'Omoda & Jaecoo'], ['MITSUBISHI', 'Mitsubishi'], ['JCB', 'JCB'],
].map(([code, label]) => ({ code, label }))
const pays = (country, label, cellules) => {
  const cells = Object.fromEntries(Object.entries(cellules).map(([m, [b, a]]) => [m, { a, b, c: 999 }]))
  const b = Object.values(cellules).reduce((s, [x]) => s + x, 0)
  const a = Object.values(cellules).reduce((s, [, y]) => s + y, 0)
  return { country, label, a, b, c: 4321, a_b: b ? a / b : null, amount_a: 7777777, share_a: 0.42, cells }
}
const ABC = {
  year: 2026, pole: 'ALL', needs_source: 'needs_api', warnings: [], budget: 1000000, brands: MARQUES,
  rows: [
    pays('TG', 'Togo', { TOYOTA: [150, 100], SUZUKI: [100, 64], MITSUBISHI: [14, 0] }),
    pays('CI', "Côte d'Ivoire", { TOYOTA: [100, 80], SUZUKI: [60, 43], OMODA: [15, 5], BYD: [3, 0] }),
    pays('CM', 'Cameroun', { TOYOTA: [373, 322], MERCEDES: [40, 0], MITSUBISHI: [65, 0] }),
    pays('SN', 'Sénégal', { SUZUKI: [287, 271], STELLANTIS: [53, 53], BYD: [61, 46] }),
    // Pays sans demande connue : reste inconnu, rangé en bas.
    { country: 'ML', label: 'Mali', a: 0, b: null, c: 12, a_b: null, cells: {} },
  ],
}

describe('places à placer : calculs', () => {
  it('reste à placer = demandées − attribuées, jamais négatif, inconnu sans demande', () => {
    expect(resteAPlacer({ a: 164, b: 264 })).toBe(100)
    expect(resteAPlacer({ a: 8, b: 5 })).toBe(0)
    expect(resteAPlacer({ a: 3, b: null })).toBeNull()
  })

  it('reproduit les totaux Motors 2026 (1 321 demandées, 984 attribuées) et trie par reste décroissant', () => {
    const lignes = lignesPlaces(ABC.rows)
    expect(lignes.map(l => l.country)).toEqual(['CM', 'TG', 'CI', 'SN', 'ML'])
    expect(totauxPlaces(lignes)).toEqual({ demandees: 1321, attribuees: 984, reste: 337 })
    const marque = (code, x) => ABC.rows.reduce((s, r) => s + (r.cells[code]?.[x] ?? 0), 0)
    const attendu = { TOYOTA: [623, 502], SUZUKI: [447, 378], STELLANTIS: [53, 53], MERCEDES: [40, 0], BYD: [64, 46], OMODA: [15, 5], MITSUBISHI: [79, 0] }
    for (const [code, [b, a]] of Object.entries(attendu)) expect([marque(code, 'b'), marque(code, 'a')]).toEqual([b, a])
    expect(lignes.find(l => l.country === 'TG')).toMatchObject({ b: 264, a: 164 })
    expect(lignes.find(l => l.country === 'CI')).toMatchObject({ b: 178, a: 128 })
  })
})

let host, root
async function show(props = {}) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => { root.render(<CenterBesoinsPlaces t={T} annees={[2026]} {...props} />) })
}
const texte = sel => [...host.querySelectorAll(sel)].map(n => n.textContent.trim())

beforeEach(() => { planningApi.yearAbc.mockReset() })
afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  host = root = null
})

describe('tableau des places du coordinateur', () => {
  it('une année en attente (2027) est signalée, jamais chargée ni proposée', async () => {
    planningApi.yearAbc.mockResolvedValue(ABC)
    await show({ annees: [2026], enAttente: [2027] })
    expect(planningApi.yearAbc).toHaveBeenCalledTimes(1)
    expect(planningApi.yearAbc).toHaveBeenCalledWith(2026)
    expect(texte('.cd-places-waiting')).toEqual([T.besoins_places_waiting.replace('{year}', 2027)])
    expect(host.textContent).toContain('en attente du contractuel par pays')
  }, 20000) // premier rendu du tableau du fichier : chargement à froid de DataSheet

  it('bascule A · B · C : l’année en attente s’ouvre, C = total du contrat ; retour en Places sur 2026', async () => {
    planningApi.yearAbc.mockImplementation(y => Promise.resolve({ ...ABC, year: y, rows: ABC.rows.map(r => ({ ...r, c: null })) }))
    planningApi.yearSummary.mockResolvedValue({ years: [{ year: 2027, contractual: 1656 }] })
    await show({ annees: [2026], enAttente: [2027] })
    const bouton = txt => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === txt)
    await act(async () => { bouton(T.besoins_places_mode_abc).click() })
    await act(async () => { bouton('2027').click() })
    await act(async () => { await new Promise(r => setTimeout(r, 400)) })
    expect(planningApi.yearAbc).toHaveBeenLastCalledWith(2027)
    expect(host.querySelector('[data-testid="besoins-abc"]')).not.toBeNull()
    expect(texte('.cd-places-waiting')).toEqual([])
    expect(host.textContent).toContain(TCLE.abc_c_total_only)
    expect(host.textContent).toMatch(/1\s656/)
    await act(async () => { bouton(T.besoins_places_mode_places).click() })
    expect(planningApi.yearAbc).toHaveBeenLastCalledWith(2026)
    expect(host.querySelector('[data-testid="besoins-abc"]')).toBeNull()
    expect(texte('.cd-places-waiting')).toHaveLength(1)
  }, 30000)

  it('seule une année en attente : le message, sans tableau ni appel', async () => {
    await show({ annees: [], enAttente: [2027] })
    expect(planningApi.yearAbc).not.toHaveBeenCalled()
    expect(texte('.cd-places-waiting')).toHaveLength(1)
    expect(host.querySelector('[data-testid="besoins-places"]')).toBeNull()
  })

  it('colonnes de places seulement, groupes par marque, total et tri par reste à placer', async () => {
    planningApi.yearAbc.mockResolvedValue(ABC)
    await show()
    expect(planningApi.yearAbc).toHaveBeenCalledWith(2026)

    const entetes = texte('.sheet-head .sheet-h-label')
    expect(entetes.slice(0, 5)).toEqual([
      T.besoins_places_col_country, T.besoins_places_col_requested, T.besoins_places_col_allocated,
      T.besoins_places_col_remaining, T.besoins_places_col_coverage,
    ])
    // Deux colonnes par marque ayant une valeur : 7 marques, JCB (vide) absent.
    expect(entetes.slice(5)).toEqual(Array(7).fill([T.besoins_places_brand_requested, T.besoins_places_brand_allocated]).flat())
    const groupes = [...host.querySelectorAll('.sheet-group.has-group')].map(g => g.textContent.trim())
    expect(groupes).toEqual(['Toyota', 'Suzuki', 'Stellantis', 'Mercedes', 'BYD', 'Omoda & Jaecoo', 'Mitsubishi'])

    // Ni techniciens, ni montant, ni part.
    for (const interdit of [TCLE.col_c, TCLE.col_amount, TCLE.col_share, TCLE.col_a_c]) expect(entetes).not.toContain(interdit)
    const corps = host.querySelector('.sheet-table tbody').textContent
    expect(corps).not.toMatch(/4\s?321|7\s?777\s?777|999/)

    // Tri par défaut : reste à placer décroissant, pays sans demande en bas.
    const lignes = [...host.querySelectorAll('.sheet-table tbody tr')]
    expect(lignes.map(l => l.querySelector('.ck-country-label')?.textContent)).toEqual(['Cameroun', 'Togo', "Côte d'Ivoire", 'Sénégal', 'Mali'])
    const togo = lignes[1].querySelectorAll('td')
    const nombres = [...togo].map(td => td.textContent.replace(/\s/g, ''))
    expect(nombres).toEqual(expect.arrayContaining(['264', '164', '100']))

    // Total : sommes, couverture = 984 / 1 321.
    const total = texte('.sheet-table tfoot td').map(s => s.replace(/\s/g, ''))
    expect(total).toEqual(expect.arrayContaining(['1321', '984', '337', '74,5%']))

    // Chiffres clés : demandées, attribuées, reste.
    expect(texte('.ck-kpi dt')).toEqual([T.besoins_places_col_requested, T.besoins_places_col_allocated, T.besoins_places_col_remaining, T.besoins_places_col_coverage])
    // Couverture du classeur : 984 / 1321 = 74,5 %.
    expect(texte('.ck-kpi dd').map(s => s.replace(/\s/g, ''))).toEqual(['1321', '984', '337', '74,5%'])
  })

  it('besoins absents : bandeau d’avertissement', async () => {
    planningApi.yearAbc.mockResolvedValue({ ...ABC, needs_source: 'none' })
    await show()
    expect(host.querySelector('.ck-banner--warn').textContent).toBe(TCLE.needs_missing)
  })

  it('erreur : bandeau d’avertissement, aucun tableau', async () => {
    planningApi.yearAbc.mockRejectedValue({ code: 'generic_unknown', message: 'Accès refusé' })
    await show()
    expect(host.querySelector('.ck-banner--warn').textContent).toBe('Accès refusé')
    expect(host.querySelector('.sheet-table')).toBeNull()
  })

  it('chargement : squelette', async () => {
    planningApi.yearAbc.mockReturnValue(new Promise(() => {}))
    await show()
    expect(host.querySelector('.ck-skel[aria-busy="true"]').getAttribute('aria-label')).toBe(T.besoins_places_loading)
  })
})
