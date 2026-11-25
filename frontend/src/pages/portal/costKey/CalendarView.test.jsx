// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getCopy } from '../../../i18n/index.js'

vi.mock('../../../lib/planningApi', () => ({ planningApi: {} }))

const { planningApi } = await import('../../../lib/planningApi')
const { default: CalendarView, backToBack, bandStatus, brandParts, calendarFacetDefs, calendarKpis, lanes, lineLabel,
  monthRows, HEADER_FACETS, LEGEND } = await import('./CalendarView.jsx')
const { applyFacets, NO_VALUE } = await import('./FacetFilter.jsx')

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const T = getCopy('costKey', 'fr')

const flush = async () => {
  for (let i = 0; i < 5; i += 1) await act(async () => { await new Promise(r => setTimeout(r, 0)) })
}

describe('briques du calendrier', () => {
  it('lit les marques écrites : un logo par marque reconnue, le reste en texte', () => {
    const parts = brandParts('TOYOTA CARROSSERIE')
    expect(parts[0]).toEqual({ brand: 'TOYOTA' })
    expect(parts[1]).toEqual({ text: 'CARROSSERIE' })
    expect(brandParts('SUZUKI BYD OMODA & JAECOO').filter(p => p.brand)).toHaveLength(3)
    expect(brandParts('PROCESS & PARTS')).toEqual([{ text: 'PROCESS & PARTS' }])
  })

  it('range deux bandes qui se chevauchent sur deux couloirs', () => {
    const a = { from: 1, to: 5 }, b = { from: 4, to: 8 }, c = { from: 10, to: 12 }
    expect(lanes([b, a, c])).toEqual([[a, c], [b]])
    expect(lanes([])).toEqual([[]])
  })

  it('libellés de ligne : reportées en rouge sur deux colonnes, formateur sinon', () => {
    expect(lineLabel({ section: 'FORMATIONS REPORTEES', brands: '', trainer: '' }, T))
      .toEqual({ wide: true, tail: true, text: T.cal_postponed })
    expect(lineLabel({ section: 'TOYOTA', brands: 'TOYOTA', trainer: 'Formateur A' }, T))
      .toEqual({ brands: 'TOYOTA', trainer: 'Formateur A' })
  })

  it('KPI : réalisées et à venir, reportées et annulées à part, jours à Douala et en filiale, modules', () => {
    const line = (key, trainer, section = 'TOYOTA') => ({ key, section, brands: section, trainer })
    const band = (l, start, end, kind, text = 'X', extra = {}) => ({ line: l, start, end, kind, text, title: '', ...extra })
    const kpis = calendarKpis({
      holidays: ['2027-01-01'],
      today: '2027-03-10',
      lines: [line('a', 'Formateur A'), line('a2', 'Formateur A', 'LEXUS'), line('b', 'Formateur B'),
        line('c', 'Formateur C'), line('r', '', 'FORMATIONS REPORTEES'), line('x', '', 'FORMATIONS ANNULEES')],
      bands: [
        band('a', '2027-01-01', '2027-01-08', 'academy', 'S1', { module: 'TS07-G3' }), // ven. férié + 5 jours ouvrés
        band('a2', '2027-01-18', '2027-01-22', 'subsidiary', 'S2', { module: 'TS07-G3' }), // 10 jours après S1 : rapprochées
        band('b', '2027-03-01', '2027-03-05', 'client', 'X', { title: 'Client' }), // ni Douala ni filiale
        band('b', '2027-04-05', '2027-04-07', 'subsidiary'), // 31 jours après : pas rapprochées, à venir
        band('c', '2027-05-03', '2027-05-07', 'leave'), // congés : pas une formation
        band('r', '2027-06-07', '2027-06-11', 'academy'), // reportée
        band('x', '2027-02-01', '2027-02-05', 'subsidiary'), // annulée
      ],
    })
    expect(kpis.sessions).toBe(4)
    expect(kpis.status).toEqual({ done: 3, planned: 1, postponed: 1, cancelled: 1 })
    expect(kpis.where).toEqual({ academy: 5, subsidiary: 8 })
    expect(kpis.days).toBe(13)
    expect(kpis.modules).toBe(3) // TS07-G3 deux fois, « Client », « X »
    expect([...kpis.closeBands].sort()).toEqual(['a2|2027-01-18|S2', 'a|2027-01-01|S1'])
  })

  it('statut d’une bande : réalisée dès sa fin passée, reportée ou annulée selon sa ligne', () => {
    const b = (end, kind = 'academy') => ({ start: '2027-03-01', end, kind })
    expect(bandStatus(b('2027-03-05'), { section: 'TOYOTA' }, '2027-03-06')).toBe('done')
    expect(bandStatus(b('2027-03-05'), { section: 'TOYOTA' }, '2027-03-05')).toBe('planned')
    expect(bandStatus(b('2027-03-05', 'leave'), { section: 'TOYOTA' }, '2027-03-06')).toBeNull()
    expect(bandStatus(b('2027-03-05'), { section: 'FORMATIONS REPORTEES' }, '2027-01-01')).toBe('postponed')
    expect(bandStatus(b('2027-03-05'), { section: 'FORMATIONS ANNULEES' }, '2027-01-01')).toBe('cancelled')
  })

  it('formation sur deux semaines enchaînées : la pause se compte après la fin', () => {
    const lines = [{ key: 'a', section: 'TOYOTA', brands: 'TOYOTA', trainer: 'Formateur A' }]
    const band = (start, end, text) => ({ line: 'a', start, end, kind: 'subsidiary', text, title: '' })
    const twoWeeks = [band('2027-03-01', '2027-03-05', 'SS01'), band('2027-03-08', '2027-03-12', 'SS02')]
    expect(calendarKpis({ holidays: [], lines, bands: twoWeeks }).closeBands.size).toBe(0)
    // Lundi férié entre les deux semaines : toujours la même formation.
    const easter = [band('2027-03-22', '2027-03-26', 'SS03'), band('2027-03-30', '2027-04-02', 'SS04')]
    expect(calendarKpis({ holidays: ['2027-03-29'], lines, bands: easter }).closeBands.size).toBe(0)
    // Reprise 10 jours après la fin de la 2e semaine : seules la fin et la reprise sont encadrées.
    const k = calendarKpis({ holidays: [], lines, bands: [...twoWeeks, band('2027-03-22', '2027-03-24', 'BT01')] })
    expect([...k.closeBands].sort()).toEqual(['a|2027-03-08|SS02', 'a|2027-03-22|BT01'])
    expect(backToBack('2027-03-04', '2027-03-08', new Set())).toBe(false) // vendredi libre
  })

  it('KPI traduits en fr, en, pt', () => {
    const keys = ['cal_kpi_sessions', 'cal_kpi_sessions_note', 'cal_kpi_done', 'cal_kpi_upcoming', 'cal_kpi_where',
      'cal_where_academy', 'cal_where_subsidiary', 'cal_where_note', 'cal_kpi_modules', 'cal_kpi_modules_note',
      'cal_kpi_close_note', 'cal_legend_close', 'cal_filter_status', 'cal_status_planned', 'cal_status_done',
      'cal_status_postponed', 'cal_status_cancelled', 'cal_brand_none']
    for (const lang of ['fr', 'en', 'pt']) {
      const t = getCopy('costKey', lang)
      keys.forEach(k => expect(t[k], `${lang}.${k}`).toBeTruthy())
    }
  })

  it('filtres filiale, statut, type, mois, marque, formateur : les bandes retenues, nom complet du formateur', () => {
    const lines = [
      { key: 'a', section: 'TOYOTA', brands: 'SUZUKI BYD', trainer: 'Lucien', trainer_name: 'Lucien GAGNE' },
      { key: 'b', section: 'TOYOTA', brands: 'TOYOTA', trainer: 'Idris', trainer_name: '' },
      { key: 'x', section: 'FORMATIONS ANNULEES', brands: '', trainer: '', trainer_name: '' },
    ]
    const bands = [
      { line: 'a', start: '2027-01-04', end: '2027-01-08', kind: 'subsidiary', country: 'ci', country_label: "Côte d'Ivoire", brand: null, text: 'X' },
      { line: 'a', start: '2027-03-01', end: '2027-03-05', kind: 'academy', country: null, brand: 'TOYOTA', text: 'TS07' },
      { line: 'b', start: '2027-03-08', end: '2027-03-12', kind: 'client', country: 'sn', country_label: 'Sénégal', brand: null, text: 'Y' },
      { line: 'x', start: '2027-04-05', end: '2027-04-09', kind: 'subsidiary', country: null, brand: null,
        text: 'SUZUKI Swift - Douala Cédric', trainer_name: 'Cédric NOM' },
    ]
    const defs = calendarFacetDefs({ t: T, locale: 'fr', year: 2027, lines, bands, today: '2027-03-06' })
    expect(defs.map(d => d.id)).toEqual(['country', 'status', 'kind', 'month', 'brand', 'trainer'])
    expect(HEADER_FACETS).toEqual(['month', 'brand', 'trainer'])
    const pick = filters => applyFacets(bands, defs, filters)
    expect(pick({ trainer: ['Lucien GAGNE'] })).toHaveLength(2)
    expect(pick({ trainer: ['Idris'] })).toEqual([bands[2]]) // pas de nom complet : le prénom de la grille
    expect(pick({ trainer: ['Cédric NOM'] })).toEqual([bands[3]]) // annulée : le formateur nommé dans la bande
    // Marque stricte : une ligne à deux marques ne prête aucune marque à une bande muette.
    expect(pick({ brand: ['BYD'] })).toEqual([])
    expect(pick({ brand: [NO_VALUE] })).toEqual([bands[0]])
    expect(pick({ brand: ['TOYOTA'] })).toEqual([bands[1], bands[2]])
    expect(pick({ brand: ['SUZUKI'] })).toEqual([bands[3]]) // écrite dans la bande
    expect(pick({ status: ['done'] })).toEqual([bands[0], bands[1]])
    expect(pick({ status: ['planned'] })).toEqual([bands[2]])
    expect(pick({ status: ['cancelled'] })).toEqual([bands[3]])
    expect(pick({ country: ['ci'], month: ['2027-01'] })).toEqual([bands[0]])
    expect(pick({ kind: ['academy', 'client'] })).toHaveLength(2)
    const byLine = new Map([['a', [{ ...bands[0], month: 0, from: 4, to: 8 }]]])
    expect(monthRows(lines, byLine, 0, true).map(r => r.line.key)).toEqual(['a'])
    expect(monthRows(lines, byLine, 1, true)).toEqual([])
    expect(monthRows(lines, byLine, 1, false)).toHaveLength(3) // sans filtre : la grille entière
    for (const lang of ['fr', 'en', 'pt']) {
      const t = getCopy('costKey', lang)
      ;['cal_filter_trainer', 'cal_filter_kind', 'cal_filter_empty', 'filter_country', 'filter_brand', 'filter_month']
        .forEach(k => expect(t[k], `${lang}.${k}`).toBeTruthy())
    }
  })

  it('légende dans l’ordre de la grille Excel, chaque couleur traduite', () => {
    expect(LEGEND).toEqual(['academy', 'subsidiary', 'support', 'trainers', 'client', 'leave', 'holiday'])
    for (const lang of ['fr', 'en', 'pt']) {
      const t = getCopy('costKey', lang)
      LEGEND.forEach(k => expect(t[`cal_kind_${k}`]).toBeTruthy())
    }
  })
})

describe('CalendarView', () => {
  let host, root
  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  const DATA = {
    year: 2027, pole: 'MOTORS', empty: false, holidays: ['2027-01-01'],
    lines: [
      { key: 'toyota|formateur a', section: 'TOYOTA', brands: 'TOYOTA', trainer: 'Formateur A', trainer_name: 'Formateur ALPHA' },
      { key: 'lexus|formateur b', section: 'LEXUS', brands: 'LEXUS', trainer: 'Formateur B', trainer_name: '' },
      { key: 'formations reportees|', section: 'FORMATIONS REPORTEES', brands: '', trainer: '', trainer_name: '' },
    ],
    bands: [
      { line: 'toyota|formateur a', start: '2027-01-05', end: '2027-01-09', text: 'TS07 - SENEGAL',
        title: 'Moteur', kind: 'subsidiary' },
      { line: 'lexus|formateur b', start: '2027-02-01', end: '2027-02-05', text: 'LX01', title: '', kind: 'academy', brand: 'LEXUS' },
      // Légende recopiée dans le bas de bloc par un import ancien : pas une bande.
      { line: 'formations reportees|', start: '2027-12-06', end: '2027-12-10', text: 'Congés', title: '', kind: 'leave' },
    ],
  }

  it('montre la grille : bande fusionnée sur ses jours, férié en violet, week-end gris', async () => {
    planningApi.calendar = vi.fn().mockResolvedValue(DATA)
    act(() => root.render(<CalendarView t={T} locale="fr" year={2027} pole="MOTORS" />))
    await flush()
    expect(planningApi.calendar).toHaveBeenCalledWith(2027, 'MOTORS', { draft: 'mine' })
    expect(host.querySelector('.tc-edits')).toBeNull() // planning sans édition : rien en plus
    const january = host.querySelector('tbody.tc-month-block')
    const band = january.querySelector('td.tc-band.tc-subsidiary')
    expect(band.textContent).toBe('TS07 - SENEGAL')
    expect(band.getAttribute('colspan')).toBe('5')
    expect(january.querySelector('td.tc-band.tc-subsidiary.is-title').textContent).toBe('Moteur')
    const firstRow = january.querySelector('tr').querySelectorAll('td')
    expect(firstRow[0].className).toContain('is-holiday') // 1er janvier
    expect(firstRow[1].className).toContain('is-weekend') // samedi 2 janvier 2027
    expect(january.querySelector('.tc-label.is-tail').textContent).toBe(T.cal_postponed)
    expect(host.querySelectorAll('tbody.tc-month-block')).toHaveLength(12)
    const kpis = [...host.querySelectorAll('.ck-kpi')].map(k => k.querySelector('dt').textContent)
    expect(kpis).toEqual([T.cal_kpi_sessions, T.cal_kpi_where, T.cal_kpi_modules])
    expect(host.querySelector('.ck-kpi dd').textContent).toBe('2')
    expect(january.querySelector('.tc-trainer-cell').textContent).toContain('Formateur ALPHA')
    expect(host.querySelector('td.tc-band.tc-leave')).toBeNull()
    expect(host.querySelector('.tc-legend').textContent).toContain(T.cal_legend_close)
    // Barre de filtres au-dessus des KPI : filiale, statut, type.
    const bar = host.querySelector('.ck-filterbar').textContent
    const order = [T.filter_country, T.cal_filter_status, T.cal_filter_kind]
    order.forEach(label => expect(bar).toContain(label))
    expect(order.map(label => bar.indexOf(label))).toEqual(order.map(label => bar.indexOf(label)).sort((a, b) => a - b))
    // Mois, Marques, Formateurs : filtres dans les en-têtes de la grille.
    const heads = [...host.querySelectorAll('thead .tc-h .ck-facet-btn')].map(b => b.textContent)
    expect(heads).toEqual([T.cal_month, T.cal_brands, T.cal_trainers])
  })

  it('en-tête Marques : filtre comme Excel, seule la marque choisie reste dans la grille', async () => {
    planningApi.calendar = vi.fn().mockResolvedValue(DATA)
    act(() => root.render(<CalendarView t={T} locale="fr" year={2027} pole="MOTORS" />))
    await flush()
    act(() => host.querySelector('thead .tc-h-brands .ck-facet-btn').click())
    const option = host.querySelector('.tc-h-brands li[data-value="LEXUS"]')
    act(() => option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    await flush()
    expect(host.querySelector('.tc-h-brands .ck-facet').className).toContain('is-on')
    expect(host.querySelectorAll('tbody.tc-month-block')).toHaveLength(1)
    expect(host.querySelector('tbody.tc-month-block').textContent).toContain('LX01')
    expect(host.querySelector('.tc-grid').textContent).not.toContain('TS07 - SENEGAL')
    expect(host.querySelector('.ck-kpi dd').textContent).toBe('1')
  })

  it('sans grille importée : message, pas de tableau vide', async () => {
    planningApi.calendar = vi.fn().mockResolvedValue({ ...DATA, empty: true, lines: [], bands: [] })
    act(() => root.render(<CalendarView t={T} locale="fr" year={2027} pole="MOTORS" />))
    await flush()
    expect(host.querySelector('table')).toBeNull()
    expect(host.textContent).toContain('2027')
  })

  it('sans droit : message dédié', async () => {
    planningApi.calendar = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { status: 403 }))
    act(() => root.render(<CalendarView t={T} locale="fr" year={2027} pole="MOTORS" />))
    await flush()
    expect(host.textContent).toContain(T.cal_no_access)
  })
})

describe('CalendarView : déplacer les formations', () => {
  let host, root
  const EDIT_API = ['calendarEditing', 'calendarTake', 'calendarRelease', 'calendarMove', 'calendarPutBack',
    'calendarAbandon', 'calendarPublish']
  beforeEach(() => {
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    EDIT_API.forEach(name => { delete planningApi[name] })
    document.querySelectorAll('.portal-modal-overlay').forEach(el => el.remove())
  })

  const A = 'toyota|formateur a', B = 'lexus|formateur b'
  const DATA = {
    year: 2027, pole: 'MOTORS', empty: false, holidays: [],
    lines: [
      { key: A, section: 'TOYOTA', brands: 'TOYOTA', trainer: 'Formateur A', trainer_name: 'Formateur ALPHA' },
      { key: B, section: 'LEXUS', brands: 'LEXUS', trainer: 'Formateur B', trainer_name: '' },
    ],
    bands: [
      { id: 'b-1', line: A, start: '2027-01-11', end: '2027-01-15', text: 'TS07', title: 'Moteur', kind: 'academy',
        movable: true, moved: false, draft: false, grid: null },
      { id: 'b-2', line: B, start: '2027-01-04', end: '2027-01-08', text: 'CONGES', title: '', kind: 'leave',
        movable: false, moved: false, draft: false, grid: null },
    ],
  }
  const STATUS = { year: 2027, pole: 'MOTORS', version: 3, editor: null, draft: null, can_edit: true, can_take_over: false }
  const mount = async (status = STATUS) => {
    planningApi.calendar = vi.fn().mockResolvedValue(DATA)
    planningApi.calendarEditing = vi.fn().mockResolvedValue(status)
    planningApi.calendarRelease = vi.fn().mockResolvedValue({ ...status, editor: null })
    act(() => root.render(<CalendarView t={T} locale="fr" year={2027} pole="MOTORS" />))
    await flush()
  }
  const button = label => [...document.querySelectorAll('button')].find(b => b.textContent === label)
  const mineEditor = { name: 'Moi', since: '2027-01-02T08:00:00Z', mine: true }

  it('prendre la main : barre d’édition, bandes déplaçables au clavier, case fixe sans poignée', async () => {
    await mount()
    planningApi.calendarTake = vi.fn().mockResolvedValue({ ...STATUS, editor: mineEditor })
    act(() => button(T.cal_edit_start).click())
    await flush()
    expect(planningApi.calendarTake).toHaveBeenCalledWith(2027, 'MOTORS')
    expect(host.querySelector('.tc-edit.is-editing').textContent).toContain(T.cal_edit_hint)
    expect(button(T.cal_edit_publish).disabled).toBe(true)
    const band = host.querySelector('td.tc-band[data-band="b-1"]')
    expect(band.dataset.movable).toBe('true')
    expect(band.getAttribute('role')).toBe('button')
    expect(band.tabIndex).toBe(0)
    expect(host.querySelector('td.tc-band[data-band="b-2"]').dataset.movable).toBeUndefined()
    // Les jours portent leur ligne et leur date : c'est là qu'on lâche.
    expect(host.querySelector(`td.tc-day[data-line="${B}"][data-date="2027-01-20"]`)).not.toBeNull()
    // Quitter la vue rend la main.
    act(() => root.unmount())
    root = createRoot(host)
    expect(planningApi.calendarRelease).toHaveBeenCalledWith(2027, 'MOTORS')
  })

  it('fenêtre « Déplacer » (clavier) : autre formateur, autre jour, même durée ; refus affiché dedans', async () => {
    await mount({ ...STATUS, editor: mineEditor })
    act(() => host.querySelector('td.tc-band[data-band="b-1"]')
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    const dialog = document.querySelector('.portal-modal')
    expect(dialog.textContent).toContain('TS07')
    const select = dialog.querySelector('select')
    const date = dialog.querySelector('input[type="date"]')
    const setValue = (el, value) => {
      const proto = Object.getPrototypeOf(el)
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
    }
    act(() => setValue(select, B))
    act(() => setValue(date, '2027-02-01'))
    expect(dialog.textContent).toContain('5 février')
    planningApi.calendarMove = vi.fn().mockRejectedValueOnce(Object.assign(new Error('x'), {
      status: 400, payload: { error: { code: 'OVERLAP', details: { with: { text: 'LX01' } } } } }))
    act(() => dialog.querySelector('button[type="submit"]').click())
    await flush()
    expect(planningApi.calendarMove).toHaveBeenCalledWith(2027, 'MOTORS', { band: 'b-1', line: B, start: '2027-02-01' })
    expect(dialog.querySelector('[role="alert"]').textContent).toBe(T.cal_edit_err_OVERLAP.replace('{with}', 'LX01'))

    const draft = { base_version: 3, stale: false, count: 1, moves: [] }
    planningApi.calendarMove = vi.fn().mockResolvedValue({ band: 'b-1', warnings: [
      { code: 'REST_UNDER_14_DAYS', days: 9, with: { text: 'LX01' } }], draft })
    planningApi.calendarEditing = vi.fn().mockResolvedValue({ ...STATUS, editor: mineEditor, draft })
    const calls = planningApi.calendar.mock.calls.length
    act(() => dialog.querySelector('button[type="submit"]').click())
    await flush()
    expect(document.querySelector('.portal-modal')).toBeNull()
    expect(planningApi.calendar.mock.calls.length).toBeGreaterThan(calls) // grille relue
    expect(host.querySelector('.tc-edit.is-editing').textContent).toContain(T.cal_edit_pending_one)
    expect(host.querySelector('.tc-edits .ck-banner--warn').textContent).toContain('9 jours libres')
  })

  it('glisser : la bande garde le jour saisi sous le pointeur et part au brouillon', async () => {
    await mount({ ...STATUS, editor: mineEditor })
    const band = host.querySelector('td.tc-band[data-band="b-1"]')
    const target = host.querySelector(`td.tc-day[data-line="${B}"][data-date="2027-01-20"]`)
    // Saisie au 2e jour de la bande (12 janvier), lâcher sur le 20 : début le 19.
    band.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, height: 10 })
    const spots = [band, target]
    document.elementFromPoint = vi.fn(() => spots.shift() ?? target)
    planningApi.calendarMove = vi.fn().mockResolvedValue({ band: 'b-1', warnings: [], draft: null })
    const pointer = (el, type, x) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 5 }))
    act(() => pointer(band, 'pointerdown', 25))
    act(() => pointer(window, 'pointermove', 60))
    expect(target.classList.contains('is-drop')).toBe(true)
    act(() => pointer(window, 'pointerup', 60))
    await flush()
    expect(planningApi.calendarMove).toHaveBeenCalledWith(2027, 'MOTORS', { band: 'b-1', line: B, start: '2027-01-19' })
    expect(target.classList.contains('is-drop')).toBe(false)
    expect(document.querySelector('.portal-modal')).toBeNull() // un glisser n'ouvre pas la fenêtre
    delete document.elementFromPoint
  })

  it('un autre édite : lecture seule avec son nom, « Reprendre la main » selon le droit', async () => {
    const other = { name: 'Laurent', since: '2027-01-02T08:00:00Z', mine: false }
    await mount({ ...STATUS, editor: other })
    expect(host.querySelector('.tc-edit.is-readonly').textContent).toContain('Laurent modifie le calendrier')
    expect(button(T.cal_edit_take_over)).toBeUndefined()
    expect(button(T.cal_edit_start)).toBeUndefined()
    expect(host.querySelector('td.tc-band[data-movable]')).toBeNull()
    act(() => root.unmount())
    root = createRoot(host)
    await mount({ ...STATUS, editor: other, can_take_over: true })
    planningApi.calendarTake = vi.fn().mockResolvedValue({ ...STATUS, editor: mineEditor })
    act(() => button(T.cal_edit_take_over).click())
    await flush()
    expect(planningApi.calendarTake).toHaveBeenCalledWith(2027, 'MOTORS', true)
  })

  it('brouillon laissé : bandeau au retour ; conflit à l’enregistrement, garder la version enregistrée', async () => {
    const draft = { base_version: 2, stale: true, count: 2, moves: [] }
    await mount({ ...STATUS, draft })
    const banner = host.querySelector('.tc-edit.is-draft').textContent
    expect(banner).toContain(T.cal_edit_draft_many.replace('{n}', '2'))
    expect(banner).toContain(T.cal_edit_draft_stale)
    planningApi.calendarPublish = vi.fn().mockRejectedValue(Object.assign(new Error('x'), {
      status: 409, payload: { error: { code: 'CALENDAR_CHANGED', details: { conflicts: [
        { band: 'b-1', code: 'CHANGED', text: 'TS07' }] } } } }))
    act(() => button(T.cal_edit_publish).click())
    await flush()
    const conflict = host.querySelector('.tc-edit.is-conflict')
    expect(conflict.textContent).toContain('TS07')
    expect(conflict.textContent).toContain(T.cal_edit_err_CHANGED)
    planningApi.calendarPutBack = vi.fn().mockResolvedValue({ ...STATUS, draft: { ...draft, count: 1 } })
    act(() => button(T.cal_edit_keep_saved).click())
    await flush()
    expect(planningApi.calendarPutBack).toHaveBeenCalledWith(2027, 'MOTORS', 'b-1')
    expect(host.querySelector('.tc-edit.is-conflict')).toBeNull()
  })

  it('libellés : chaque refus et avertissement du planning a son texte dans les trois langues', () => {
    const codes = ['OUT_OF_YEAR', 'CROSSES_MONTH', 'UNKNOWN_LINE', 'OVERLAP', 'TRAINER_ABSENT', 'BAND_GONE',
      'BAND_SPLIT', 'BAND_NOT_MOVABLE', 'KEY_FROZEN', 'CALENDAR_LOCKED', 'INVALID_MOVE', 'CHANGED', 'generic']
    ;['fr', 'en', 'pt'].forEach(lang => {
      const copy = getCopy('costKey', lang)
      codes.forEach(code => expect(copy[`cal_edit_err_${code}`], `${lang} ${code}`).toBeTruthy())
      expect(copy.cal_edit_warn_rest).toContain('{days}')
    })
  })
})
