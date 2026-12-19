// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getCopy } from '../../../i18n/index.js'

vi.mock('../../../hooks/useLocale', () => ({ default: s => ({ t: getCopy(s, 'fr'), locale: 'fr' }) }))
vi.mock('../../../lib/planningApi', () => ({ planningApi: { sessionReports: vi.fn(), sessionReport: vi.fn() } }))

const { planningApi } = await import('../../../lib/planningApi')
const { default: ReportsView, chiffresRapports, etatRapport } = await import('./ReportsView.jsx')

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const T = getCopy('costKey', 'fr')

const rapport = (ref, extra) => ({
  ref, number: null, code: null, title: 'Formation', pole: 'MOTORS', brand: null, brand_raw: '', trainers: [],
  country: { code: 'CM', label: 'Cameroun' }, site: 'academy', start: '2026-03-02', end: '2026-03-06', ranges: [],
  phase: 'done', source: 'matched', match: 'sure', trainees: { enrolled: 10, present: 9, absent: 0, unknown: 1 },
  report: { status: 'unlinked' }, declared: null, ...extra,
})
const RAPPORTS = [
  rapport('t1', { number: 'M01-2026', code: 'TS05', title: 'Diagnostic moteur', brand: { code: 'TOYOTA', label: 'Toyota' }, declared: true }),
  rapport('t2', { number: 'M02-2026', start: '2026-01-12', end: '2026-01-14', match: 'probable', declared: false }),
  rapport('t3', { number: 'E05-2026', pole: 'EQUIPMENT', source: 'list_only', match: null, trainees: { enrolled: 4, present: 4, absent: 0, unknown: 0 } }),
  rapport('g1', { start: '2026-02-02', end: '2026-02-03', source: 'calendar_only', match: null, trainees: null }),
  rapport('g2', { start: '2026-12-07', end: '2026-12-09', source: 'calendar_only', phase: 'upcoming', match: null, trainees: null }),
]
const DATA = { year: 2026, summary: { people: 17 }, reports: RAPPORTS }

describe('rapports : états et chiffres', () => {
  it('état lisible de chaque cas, rien de caché', () => {
    expect(RAPPORTS.map(etatRapport)).toEqual(['done', 'done', 'off_calendar', 'list_missing', 'upcoming'])
    // En cours sans liste : pas encore « liste non reçue » (la synthèse la compte à venir).
    expect(etatRapport({ source: 'calendar_only', phase: 'ongoing' })).toBe('ongoing')
  })

  it('réalisées / prévues, hors calendrier, listes non reçues, stagiaires des formations terminées', () => {
    expect(chiffresRapports(RAPPORTS)).toEqual({
      realisees: 2, prevues: 4, horsCalendrier: 1, horsFiliales: 0, listeNonRecue: 1, aVerifier: 1, stagiaires: 22,
    })
  })

  it('partenariat et formation constructeur : hors du total prévu et du taux, comptés à part', () => {
    const avec = [...RAPPORTS,
      rapport('t9', { number: 'M09-2026', category: 'other' }),
      rapport('g9', { source: 'calendar_only', category: 'maker', match: null, trainees: null })]
    expect(chiffresRapports(avec)).toMatchObject({ realisees: 2, prevues: 4, horsFiliales: 2, listeNonRecue: 1 })
  })
})

let host, root
async function show(props = {}) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => { root.render(<ReportsView t={T} locale="fr" year={2026} {...props} />) })
}
const texte = sel => [...host.querySelectorAll(sel)].map(n => n.textContent.trim())

beforeEach(() => { planningApi.sessionReports.mockReset(); planningApi.sessionReport.mockReset() })
afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  host = root = null
})

describe('liste des rapports', () => {
  it('colonnes métier, tri par date, états et chiffres clés', async () => {
    planningApi.sessionReports.mockResolvedValue(DATA)
    await show()
    expect(planningApi.sessionReports).toHaveBeenCalledWith(2026)
    expect(texte('.sheet-head .sheet-h-label')).toEqual([
      T.rep_col_training, T.rep_col_brand, T.rep_col_trainers, T.rep_col_country, T.rep_col_dates,
      T.rep_col_trainees, T.rep_col_report, T.rep_col_state,
    ])
    const lignes = [...host.querySelectorAll('.sheet-table tbody tr')]
    expect(lignes.map(l => l.querySelector('.rp-chip')?.textContent)).toEqual([
      // Même jour : le N° départage (E05 avant M01).
      T.rep_state_done, T.rep_state_list_missing, T.rep_state_off_calendar, T.rep_state_done, T.rep_state_upcoming,
    ])
    expect(host.textContent).toContain(T.rep_check)
    expect(host.textContent).toContain(T.rep_declared_yes)
    expect(host.textContent).toContain(T.rep_declared_no)
    expect(texte('.ck-kpi dd:first-of-type').map(s => s.replace(/\s/g, ''))).toEqual(['2/4', '22', '1', '1'])
    expect(host.textContent).toContain('17')
    // Aucun identifiant technique à l'écran.
    expect(host.textContent).not.toMatch(/\bt1\b|\bg1\b|[0-9a-f]{8}-[0-9a-f]{4}/)
  }, 30000)

  it('partenariat visible dans la liste avec son type, et noté hors total', async () => {
    planningApi.sessionReports.mockResolvedValue({ ...DATA, reports: [...RAPPORTS, rapport('t9', { number: 'M09-2026', category: 'other' })] })
    await show()
    expect(host.querySelectorAll('.sheet-table tbody tr')).toHaveLength(6)
    expect(texte('.rp-type')).toEqual([T.rep_type_other])
    expect(host.textContent).toContain(T.rep_kpi_outside_note.replace('{n}', '1'))
    expect(texte('.ck-kpi dd:first-of-type')[0].replace(/\s/g, '')).toBe('2/4')
  }, 30000)

  it('pôle choisi : seules ses formations', async () => {
    planningApi.sessionReports.mockResolvedValue(DATA)
    await show({ pole: 'EQUIPMENT' })
    expect(host.querySelectorAll('.sheet-table tbody tr')).toHaveLength(1)
  })

  it('formation choisie : fiche en modale avec ses stagiaires', async () => {
    planningApi.sessionReports.mockResolvedValue(DATA)
    planningApi.sessionReport.mockResolvedValue({
      report: RAPPORTS[0],
      trainees: [{ last_name: 'Stagiaire', first_name: 'Un', company: 'CFAO Motors', country: { code: 'CM', label: 'Cameroun' }, presence: 'present' }],
    })
    await show({ selected: 't1', canSeeTrainees: true, onSelect: () => {} })
    expect(planningApi.sessionReport).toHaveBeenCalledWith(2026, 't1')
    const fiche = document.querySelector('[data-testid="report-detail"]')
    expect(fiche).not.toBeNull()
    expect(fiche.textContent).toContain('Diagnostic moteur')
    expect(fiche.textContent).toContain(T.rep_presence_present)
  })

  it('sans droit nominatif : les comptes seuls, aucun appel nominatif', async () => {
    planningApi.sessionReports.mockResolvedValue(DATA)
    await show({ selected: 't1', canSeeTrainees: false, onSelect: () => {} })
    expect(planningApi.sessionReport).not.toHaveBeenCalled()
    const fiche = document.querySelector('[data-testid="report-detail"]')
    expect(fiche.textContent).toContain(T.rep_kpi_enrolled)
    expect(fiche.querySelector('.sheet-table')).toBeNull()
  })

  it('refus : bandeau réservé au centre', async () => {
    planningApi.sessionReports.mockRejectedValue({ status: 403 })
    await show()
    expect(host.querySelector('.ck-banner--warn').textContent).toBe(T.rep_no_access)
  })
})
