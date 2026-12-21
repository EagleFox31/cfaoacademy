// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getCopy } from '../../../i18n/index.js'

vi.mock('../../../hooks/useLocale', () => ({ default: s => ({ t: getCopy(s, 'fr'), locale: 'fr' }) }))
vi.mock('../../../lib/planningApi.js', () => ({ planningApi: { yearAbc: vi.fn(), abc: vi.fn(), yearSummary: vi.fn() } }))

const { planningApi } = await import('../../../lib/planningApi.js')
const { AbcView, cTotal } = await import('./costKeyViews.jsx')

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const T = getCopy('costKey', 'fr')
const fmt = v => (v == null ? '—' : String(v))

const row = (country, a, c) => ({ country, label: country, enrolled: true, a, b: a * 2, c, cells: {} })
const ABC = (rows) => ({ year: 2027, pole: 'ALL', needs_source: 'needs_api', warnings: [], budget: 0, brands: [], rows })

describe('vue A/B/C : total du contrat sans détail par filiale', () => {
  it('cTotal : le total du contrat sur la liste entière, la somme dès qu’un filtre réduit la liste', () => {
    const rows = [row('CM', 300, null), row('CI', 151, null)]
    expect(cTotal(rows, rows, 1656)).toBe(1656)
    expect(cTotal(rows.slice(0, 1), rows, 1656)).toBe(0)
    expect(cTotal(rows, rows, null)).toBe(0)
  })

  let host, root
  beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host) })
  afterEach(() => { act(() => root.unmount()); host.remove(); vi.clearAllMocks() })

  async function show(rows, wholeYear = true) {
    planningApi.yearAbc.mockResolvedValue(ABC(rows))
    planningApi.yearSummary.mockResolvedValue({ years: [{ year: 2026, contractual: 1590 }, { year: 2027, contractual: 1656 }] })
    await act(async () => {
      root.render(<AbcView t={T} locale="fr" fmt={fmt} scope={{ pole: 'ALL', year: 2027 }} ckey={null} wholeYear={wholeYear} />)
    })
    await act(async () => { await new Promise(r => setTimeout(r, 0)) })
    return host.querySelector('.ck-kpis').textContent
  }

  it('aucune filiale n’a de C : la carte C affiche le total de l’année et le dit', async () => {
    const kpis = await show([row('CM', 300, null), row('CI', 151, null)])
    expect(kpis).toContain('1656')
    expect(kpis).toContain(T.abc_c_total_only)
  })

  it('le détail par filiale existe : la somme des filiales, sans note', async () => {
    const kpis = await show([row('CM', 300, 900), row('CI', 151, 600)])
    expect(kpis).toContain('1500')
    expect(kpis).not.toContain(T.abc_c_total_only)
  })

  it('un seul pôle choisi : pas de total de l’année (il couvre tous les pôles)', async () => {
    const kpis = await show([row('CM', 300, null)], false)
    expect(planningApi.yearSummary).not.toHaveBeenCalled()
    expect(kpis).not.toContain('1656')
  })
})
