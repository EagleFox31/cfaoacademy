/**
 * Calendrier annuel de formation : la grille Excel « Plannings formateurs » relue telle
 * quelle, mêmes couleurs, même disposition (un bloc par mois, Marques · Formateurs · 1 à 31,
 * code de session sur une ligne, intitulé plus clair dessous) pour ne pas perdre ses habitués.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { getCopy } from '../../../i18n/index.js'
import { planningApi } from '../../../lib/planningApi'
import { resolveCardBrandBadge } from '../../../utils/cardBrandBadge'
import { EditBar, MoveDialog, editErrorText, useBandDrag, useCalendarEditing, warningText } from './CalendarEditing'
import { Banner, BrandMark, CountryName, FilterBar, Kpis, SheetSkeleton, TrainerAvatar } from './costKeyViews'
import { FacetFilter, NO_VALUE, applyFacets, buildFacets, byOrder, fold } from './FacetFilter'
import '../../../styles/training-calendar.css'

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1)
const MONTHS = Array.from({ length: 12 }, (_, i) => i)
// Ordre de la légende de la grille Excel.
export const LEGEND = ['academy', 'subsidiary', 'support', 'trainers', 'client', 'leave', 'holiday']
const TAILS = { 'FORMATIONS REPORTEES': 'cal_postponed', 'FORMATIONS ANNULEES': 'cal_cancelled' }
const TAIL_STATUS = { 'FORMATIONS REPORTEES': 'postponed', 'FORMATIONS ANNULEES': 'cancelled' }
export const STATUSES = ['planned', 'done', 'postponed', 'cancelled']
// Légende peinte sous le dernier bloc de la grille, que l'import range dans « annulées » (planning ≤ 0.2.8).
const LEGEND_TEXTS = new Set(['formations interne cfr', 'formations internes cfr', 'formations interne filiales',
  'formations internes filiales', 'support technique', 'formations formateurs', 'formation client', 'conges'])
const WIDE = new Set(['FORMATIONS CONSTRUCTEUR', ...Object.keys(TAILS)])

const fill = (texte, valeurs) =>
  Object.entries(valeurs).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, v), texte ?? '')
const iso = (year, month, day) =>
  `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`

/** Marques écrites d'un bloc (« SUZUKI BYD OMODA & JAECOO ») : un logo par marque reconnue. */
export function brandParts(raw = '') {
  const words = raw.split(/\s+/).filter(Boolean)
  const parts = []
  const logo = (i, n) => resolveCardBrandBadge(words.slice(i, i + n).join(' ')).logo
  for (let i = 0; i < words.length;) {
    // Le résolveur retombe sur le premier mot : un nom à plusieurs mots ne compte que s'il a son propre logo.
    const len = [3, 2, 1].find(n => i + n <= words.length && logo(i, n) && (n === 1 || logo(i, n) !== logo(i, 1)))
    if (!len && words[i] === '&' && parts[parts.length - 1]?.brand) {
      i += 1
      continue
    }
    if (len) {
      parts.push({ brand: words.slice(i, i + len).join(' ') })
      i += len
    } else {
      const last = parts[parts.length - 1]
      if (last?.text) last.text += ` ${words[i]}`
      else parts.push({ text: words[i] })
      i += 1
    }
  }
  return parts
}

// Couleurs qui sont des formations (support, congés et fériés n'en sont pas).
const TRAINING = new Set(['academy', 'subsidiary', 'trainers', 'client'])
// Même règle que le planning (`trainer_load.MIN_GAP_DAYS`) : 2 semaines entre deux formations.
const MIN_GAP_DAYS = 14
const DAY_MS = 86_400_000
const toDate = value => new Date(`${value}T00:00:00Z`)
// Identifiant du planning quand il le donne (stable quand la bande se déplace).
export const bandKey = b => b.id || `${b.line}|${b.start}|${b.text}`
// La grille ne donne souvent que le prénom : le planning renvoie le nom complet du référentiel.
export const trainerName = line => line?.trainer_name || line?.trainer || ''

function workingDays(start, end, holidays) {
  let n = 0
  for (let d = toDate(start); d <= toDate(end); d = new Date(d.getTime() + DAY_MS)) {
    const wd = d.getUTCDay()
    if (wd !== 0 && wd !== 6 && !holidays.has(d.toISOString().slice(0, 10))) n += 1
  }
  return n
}

/**
 * Vrai quand `start` suit `end` sans aucun jour ouvré entre les deux (week-end, fériés) :
 * c'est la même formation qui continue (une formation de deux semaines, par exemple).
 * Même règle que le planning (`trainer_load.back_to_back`).
 */
export function backToBack(end, start, holidays) {
  if (start <= end) return false
  const iso = ms => new Date(ms).toISOString().slice(0, 10)
  return workingDays(iso(toDate(end).getTime() + DAY_MS), iso(toDate(start).getTime() - DAY_MS), holidays) === 0
}

/**
 * Statut d'une bande : reportée ou annulée selon sa ligne de bas de bloc ; sinon une formation
 * est réalisée dès que sa dernière date est passée, planifiée avant. Support, congés : aucun.
 */
export function bandStatus(band, line, today) {
  if (TAIL_STATUS[line?.section]) return TAIL_STATUS[line.section]
  if (!TRAINING.has(band.kind)) return null
  return band.end < today ? 'done' : 'planned'
}

/** Ligne de légende recopiée dans « annulées » par un import ancien : pas une formation. */
const isLegendBand = (band, line) => Boolean(TAILS[line?.section]) && LEGEND_TEXTS.has(fold(band.text).trim())

/**
 * Chiffres de la grille d'un pôle sur l'année : formations réalisées et à venir (reportées et
 * annulées à part), jours ouvrés hors fériés à Douala et en filiale, modules différents, et
 * les bandes d'un formateur à moins de 2 semaines de la précédente (les deux semaines se
 * comptent après la fin d'une formation, semaines enchaînées comprises). Un formateur
 * présent sur plusieurs lignes (plusieurs marques) compte pour une personne.
 */
export function calendarKpis({ lines, bands, holidays, today }) {
  const off = new Set(holidays)
  const lineOf = new Map(lines.map(l => [l.key, l]))
  const status = { planned: 0, done: 0, postponed: 0, cancelled: 0 }
  const where = { academy: 0, subsidiary: 0 }
  const modules = new Set()
  const byTrainer = new Map()
  bands.forEach(b => {
    const line = lineOf.get(b.line)
    const s = line && bandStatus(b, line, today)
    if (!s) return
    status[s] += 1
    if (TAILS[line.section]) return
    if (b.kind in where) where[b.kind] += workingDays(b.start, b.end, off)
    modules.add(b.module || fold(b.title || b.text).trim())
    const who = trainerName(line)
    if (!who) return
    if (!byTrainer.has(who)) byTrainer.set(who, [])
    byTrainer.get(who).push(b)
  })
  const closeBands = new Set()
  byTrainer.forEach(list => {
    const sorted = [...list].sort((a, b) => a.start.localeCompare(b.start))
    let last = null // bande qui termine la formation en cours
    sorted.forEach(next => {
      if (last && !backToBack(last.end, next.start, off)
        && (toDate(next.start) - toDate(last.end)) / DAY_MS < MIN_GAP_DAYS) {
        closeBands.add(bandKey(last))
        closeBands.add(bandKey(next))
      }
      if (!last || next.end >= last.end) last = next
    })
  })
  return {
    sessions: status.planned + status.done, status, where, days: where.academy + where.subsidiary,
    modules: modules.size, closeBands,
  }
}

/** Bandes d'une ligne sur un mois, réparties en couloirs quand deux se chevauchent. */
export function lanes(bands) {
  const out = []
  ;[...bands].sort((a, b) => a.from - b.from).forEach(band => {
    const lane = out.find(l => l[l.length - 1].to < band.from)
    if (lane) lane.push(band)
    else out.push([band])
  })
  return out.length ? out : [[]]
}

/** Grille du pôle, mon brouillon posé dessus ; `reload` la relit sans repasser par le squelette. */
function useCalendar(year, pole) {
  const [state, setState] = useState({ loading: true })
  const [tick, setTick] = useState(0)
  const scope = useRef('')
  useEffect(() => {
    if (!year || !pole) return undefined
    let alive = true
    if (scope.current !== `${year}|${pole}`) setState({ loading: true })
    scope.current = `${year}|${pole}`
    planningApi.calendar(year, pole, { draft: 'mine' })
      .then(data => alive && setState({ loading: false, data }))
      .catch(error => alive && setState(cur => (cur.data ? cur : { loading: false, error })))
    return () => { alive = false }
  }, [year, pole, tick])
  return [state, useCallback(() => setTick(n => n + 1), [])]
}

/** Libellé d'une ligne : marques + formateur, ou une seule case sur deux colonnes (bas de bloc). */
export function lineLabel(line, t) {
  if (TAILS[line.section]) return { wide: true, tail: true, text: t[TAILS[line.section]] }
  if (WIDE.has(line.section) && !line.trainer) return { wide: true, text: line.brands }
  return { brands: line.brands, trainer: trainerName(line) || (!line.section ? t.cal_line_manufacturer : '') }
}

function Brands({ raw }) {
  return (
    <span className="tc-brands">
      {brandParts(raw).map((p, i) => (p.brand
        ? <span key={i} className="tc-brand"><BrandMark brand={p.brand} /></span>
        : <span key={i}>{p.text}</span>))}
    </span>
  )
}

/**
 * Une rangée de jours : bandes fusionnées sur leurs jours, cases vides colorées sinon. Chaque
 * case porte sa ligne et son jour (`data-line`, `data-date`) : c'est là qu'on lâche une bande.
 */
function DayRow({ lane, lineKey, dateOf, dayClass, part, t, fmtDay, closeBands, edit }) {
  const cells = []
  for (let d = 1; d <= 31;) {
    const band = lane.find(b => b.from === d)
    if (band) {
      const span = band.to - band.from + 1
      const text = part === 'code' ? band.text : band.title
      const close = closeBands.has(bandKey(band))
      const dates = fill(t.cal_band_dates, { start: fmtDay(band.start), end: fmtDay(band.end) })
      const tip = [band.text, band.title, dates, band.status && t[`cal_status_${band.status}`],
        close && t.cal_kpi_close_note, band.draft && t.cal_edit_draft_note,
        band.grid && fill(t.cal_edit_moved_note, { start: fmtDay(band.grid.start), end: fmtDay(band.grid.end) })]
        .filter(Boolean).join('\n')
      const movable = Boolean(edit?.on && band.movable && band.id)
      const open = movable ? () => edit.open(band) : undefined
      cells.push(
        <td key={d} colSpan={span} title={tip} data-band={band.id} data-line={lineKey} data-date={band.start}
          data-end={band.end} data-movable={movable ? 'true' : undefined}
          className={`tc-band tc-${band.kind}${part === 'title' ? ' is-title' : ''}${close ? ' is-close' : ''}`
            + `${band.draft ? ' is-draft' : ''}${band.moved ? ' is-moved' : ''}${movable ? ' is-movable' : ''}`}
          {...(movable && part === 'code' ? {
            tabIndex: 0, role: 'button', 'aria-label': fill(t.cal_edit_band_label, { text: band.text, dates }),
            onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() } },
          } : {})}
          onClick={open}>
          {text}
        </td>,
      )
      d += span
    } else {
      const date = dateOf(d)
      cells.push(<td key={d} className={dayClass(d)} data-line={date ? lineKey : undefined} data-date={date ?? undefined} />)
      d += 1
    }
  }
  return cells
}

/** Lignes d'un mois : toutes sans filtre (comme l'Excel), seulement celles qui ont une bande sinon. */
export function monthRows(lines, bandsByLine, month, filtered) {
  return lines.map(line => {
    const mine = (bandsByLine.get(line.key) ?? []).filter(b => b.month === month)
    return { line, mine }
  }).filter(r => !filtered || r.mine.length).map(r => ({ line: r.line, lanes: lanes(r.mine) }))
}

function MonthBlock({ year, month, rows, holidays, t, locale, fmtDay, today, closeBands, edit }) {
  const last = new Date(year, month + 1, 0).getDate()
  const dateOf = d => (d > last ? null : iso(year, month, d))
  const dayClass = d => {
    if (d > last) return 'tc-day is-out'
    if (holidays.has(iso(year, month, d))) return 'tc-day is-holiday'
    const wd = new Date(year, month, d).getDay()
    return wd === 0 || wd === 6 ? 'tc-day is-weekend' : 'tc-day'
  }
  const total = rows.reduce((n, r) => n + r.lanes.length * 2, 0)
  const name = new Date(year, month, 1).toLocaleDateString(locale, { month: 'long' })
  const out = []
  rows.forEach(({ line, lanes: ls }, li) => {
    const label = lineLabel(line, t)
    ls.forEach((lane, k) => {
      ['code', 'title'].forEach(part => {
        const first = k === 0 && part === 'code'
        out.push(
          <tr key={`${line.key}-${k}-${part}`} className={`tc-row is-${part}${first && li ? ' is-line-start' : ''}`}>
            {li === 0 && first && (
              <th scope="rowgroup" rowSpan={total} className="tc-month" id={`tc-m-${month}`}>
                <span>{name.toUpperCase()}</span>
              </th>
            )}
            {first && (label.wide
              ? (
                <th scope="row" colSpan={2} rowSpan={ls.length * 2} className={`tc-label is-wide${label.tail ? ' is-tail' : ''}`}>
                  {label.text}
                </th>
              )
              : (
                <>
                  <th scope="row" rowSpan={ls.length * 2} className="tc-label tc-brands-cell"><Brands raw={label.brands} /></th>
                  <th scope="row" rowSpan={ls.length * 2} className="tc-label tc-trainer-cell">
                    {line.trainer && <TrainerAvatar name={trainerName(line)} />}
                    <span>{label.trainer}</span>
                  </th>
                </>
              ))}
            <DayRow lane={lane} lineKey={line.key} dateOf={dateOf} part={part} t={t} fmtDay={fmtDay}
              closeBands={closeBands} edit={edit}
              dayClass={d => `${dayClass(d)}${today === iso(year, month, d) ? ' is-today' : ''}`} />
          </tr>,
        )
      })
    })
  })
  return <tbody className="tc-month-block">{out}</tbody>
}

const NO_FILTERS = {}
const KINDS = LEGEND.filter(k => k !== 'holiday')

const brandsIn = raw => brandParts(raw).filter(p => p.brand).map(p => p.brand)

/**
 * Marque d'une bande, stricte : celle que le planning a lue (texte ou code du module), sinon la
 * marque de la ligne quand elle n'en porte qu'une, sinon celles écrites dans la bande. Une ligne
 * à plusieurs marques ne prête aucune marque à une bande muette : « Marque non précisée ».
 */
export function bandBrands(band, line) {
  if (band.brand) return [band.brand]
  const own = brandsIn(line?.brands)
  if (own.length === 1) return own
  const named = brandsIn(`${band.text ?? ''} ${band.title ?? ''}`.replace(/[-,()/]+/g, ' '))
  return named.length ? [...new Set(named)] : [NO_VALUE]
}

// Filtres portés par les en-têtes de colonnes de la grille, comme les filtres d'Excel.
export const HEADER_FACETS = ['month', 'brand', 'trainer']

/**
 * Filtres du calendrier : filiale, statut et type au-dessus des KPI ; mois, marque et formateur
 * dans les en-têtes de la grille. Ils portent sur les bandes ; une bande sans filiale lue
 * (Douala, congés) sort dès qu'on en choisit une.
 */
export function calendarFacetDefs({ t, locale, year, lines, bands, today }) {
  const lineOf = new Map(lines.map(l => [l.key, l]))
  const labels = new Map(bands.filter(b => b.country).map(b => [b.country, b.country_label]))
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
  const monthText = month => ym => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1)
    .toLocaleDateString(locale, { month })
  const brandText = v => (v === NO_VALUE ? t.cal_brand_none : v)
  return [
    { id: 'country', label: t.filter_country, get: b => b.country,
      text: v => labels.get(v) ?? v, render: v => <CountryName code={v} label={labels.get(v) ?? v} /> },
    { id: 'status', label: t.cal_filter_status, get: b => bandStatus(b, lineOf.get(b.line), today),
      values: STATUSES, compare: byOrder(STATUSES), text: v => t[`cal_status_${v}`] ?? v },
    { id: 'kind', label: t.cal_filter_kind, get: b => b.kind, values: KINDS, compare: byOrder(KINDS),
      text: v => t[`cal_kind_${v}`] ?? v,
      render: v => <span className="tc-filter-kind"><span className={`tc-swatch tc-${v}`} aria-hidden="true" />{t[`cal_kind_${v}`] ?? v}</span> },
    { id: 'month', label: t.cal_month, get: b => b.start.slice(0, 7), layout: 'months', year: Number(year),
      text: monthText('long'), short: monthText('short'), values: months,
      compare: (x, y) => x.value.localeCompare(y.value) },
    { id: 'brand', label: t.cal_brands, get: b => bandBrands(b, lineOf.get(b.line)), text: brandText,
      render: v => (v === NO_VALUE ? brandText(v) : <BrandMark brand={v} />),
      compare: (x, y) => (x.value === NO_VALUE) - (y.value === NO_VALUE) || x.label.localeCompare(y.label) },
    // Reportées et annulées : le formateur nommé dans la bande, lu par le planning.
    { id: 'trainer', label: t.cal_trainers, get: b => b.trainer_name || trainerName(lineOf.get(b.line)) || null,
      render: v => <span className="tc-filter-trainer"><TrainerAvatar name={v} />{v}</span> },
  ]
}

export default function CalendarView({ t, locale, year, pole, slots }) {
  const [state, reload] = useCalendar(year, pole)
  const edit = useCalendarEditing(year, pole, reload)
  const scroller = useRef(null)
  const [filters, setFilters] = useState(NO_FILTERS)
  const [filtersHost, setFiltersHost] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const [conflicts, setConflicts] = useState([])
  const [moving, setMoving] = useState(null)
  useEffect(() => {
    setFilters(NO_FILTERS)
    setNotice(null)
    setConflicts([])
    setMoving(null)
  }, [year, pole])
  const fmtDay = useMemo(() => {
    const f = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' })
    return value => f.format(new Date(`${value}T00:00:00`))
  }, [locale])
  const fmtTime = useMemo(() => {
    const f = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' })
    return value => (value ? f.format(new Date(value)) : '')
  }, [locale])

  // ── édition : chaque déplacement part tout de suite dans mon brouillon ──
  async function guarded(run) {
    setBusy(true)
    try {
      await run()
    } catch (err) {
      setNotice({ tone: 'warn', text: editErrorText(t, err) })
      edit.refresh()
    } finally {
      setBusy(false)
    }
  }
  async function moveBand(id, line, start) {
    const res = await planningApi.calendarMove(year, pole, { band: id, line, start })
    edit.apply({ draft: res.draft })
    edit.refresh()
    reload()
    const warns = (res.warnings ?? []).map(w => warningText(t, w, fmtDay)).filter(Boolean)
    setNotice(warns.length ? { tone: 'warn', text: warns.join(' ') } : null)
  }
  async function putBack(id) {
    edit.apply(await planningApi.calendarPutBack(year, pole, id))
    setConflicts(list => list.filter(c => c.band !== id))
    reload()
  }
  const actions = {
    start: () => guarded(async () => edit.apply(await planningApi.calendarTake(year, pole))),
    takeOver: () => guarded(async () => edit.apply(await planningApi.calendarTake(year, pole, true))),
    stop: () => guarded(async () => edit.apply(await planningApi.calendarRelease(year, pole))),
    keepSaved: id => guarded(() => putBack(id)),
    abandon: () => {
      if (!window.confirm(t.cal_edit_abandon_confirm)) return
      guarded(async () => {
        edit.apply(await planningApi.calendarAbandon(year, pole))
        setConflicts([])
        setNotice(null)
        reload()
      })
    },
    publish: () => guarded(async () => {
      try {
        const res = await planningApi.calendarPublish(year, pole)
        setConflicts([])
        setNotice({ tone: 'ok', text: res.published === 1 ? t.cal_edit_published_one
          : fill(t.cal_edit_published_many, { n: res.published }) })
        await edit.refresh()
        reload()
      } catch (err) {
        const error = err?.payload?.error
        if (error?.code !== 'CALENDAR_CHANGED') throw err
        setConflicts(error.details?.conflicts ?? [])
        setNotice(null)
        edit.refresh()
      }
    }),
  }
  const drag = useBandDrag({
    enabled: edit.editing && !busy,
    onDrop: (id, line, start) => guarded(() => moveBand(id, line, start)),
  })
  const gridEdit = edit.editing ? { on: true, open: setMoving } : null
  const lineText = line => {
    const label = lineLabel(line, t)
    return label.wide ? label.text : [label.trainer, label.brands].filter(Boolean).join(' — ')
  }
  const now = new Date()
  const today = iso(now.getFullYear(), now.getMonth(), now.getDate())

  const base = useMemo(() => {
    const data = state.data
    if (!data || data.empty) return null
    const lineOf = new Map(data.lines.map(l => [l.key, l]))
    const bands = data.bands.filter(b => !isLegendBand(b, lineOf.get(b.line))).map(b => ({
      ...b, month: Number(b.start.slice(5, 7)) - 1, from: Number(b.start.slice(8, 10)), to: Number(b.end.slice(8, 10)),
      status: bandStatus(b, lineOf.get(b.line), today),
    }))
    return { lines: data.lines, bands, holidays: data.holidays }
  }, [state.data, today])
  const defs = useMemo(() => base && calendarFacetDefs({ t, locale, year, lines: base.lines, bands: base.bands, today }),
    [base, t, locale, year, today])

  // KPI et grille suivent les mêmes filtres.
  const model = useMemo(() => {
    if (!base) return null
    const filtered = Object.values(filters).some(list => list.length > 0)
    const bands = applyFacets(base.bands, defs, filters)
    const byLine = new Map()
    bands.forEach(b => {
      if (!byLine.has(b.line)) byLine.set(b.line, [])
      byLine.get(b.line).push(b)
    })
    const kpis = calendarKpis({ lines: base.lines, bands, holidays: base.holidays, today })
    return {
      lines: base.lines, byLine, filtered, holidays: new Set(base.holidays), kpis,
      facets: buildFacets(base.bands, defs, filters),
    }
  }, [base, defs, filters, today])

  // L'année en cours s'ouvre sur le mois en cours, comme on reprend la feuille Excel.
  useEffect(() => {
    if (!base || Number(year) !== now.getFullYear()) return
    goTo(now.getMonth(), 'auto')
  }, [base]) // eslint-disable-line react-hooks/exhaustive-deps

  function goTo(month, behavior = 'smooth') {
    const box = scroller.current
    const target = box?.querySelector(`#tc-m-${month}`)
    const head = box?.querySelector('thead')
    if (box && target) box.scrollTo({ top: target.offsetTop - (head?.offsetHeight ?? 0), behavior })
  }

  if (state.loading) return <SheetSkeleton label={t.loading} />
  if (state.error) return <Banner tone="warn">{state.error.status === 403 ? t.cal_no_access : t.error}</Banner>
  if (!model) return <Banner tone="info">{fill(t.cal_empty, { year, pole: t[`pole_${pole}`] || pole })}</Banner>

  const k = model.kpis
  const num = new Intl.NumberFormat(locale).format
  const blocks = MONTHS.map(m => ({ m, rows: monthRows(model.lines, model.byLine, m, model.filtered) }))
    .filter(b => b.rows.length)
  const facetFilter = (f, compact = false) => (
    <FacetFilter key={f.id} t={t} facet={f} selected={filters[f.id] ?? []} compact={compact}
      onChange={list => setFilters(cur => ({ ...cur, [f.id]: list }))} />
  )
  const head = id => facetFilter(model.facets.find(f => f.id === id), true)
  return (
    <section className={`tc${edit.editing ? ' is-editing' : ''}`} aria-labelledby="tc-title">
      <FilterBar hostRef={setFiltersHost} slots={slots} />
      {filtersHost && createPortal(
        <div className="sheet-toolbar" role="toolbar" aria-label={getCopy('sheet', locale).filters}>
          {model.facets.filter(f => !HEADER_FACETS.includes(f.id)).map(f => facetFilter(f))}
        </div>, filtersHost)}
      <Kpis large items={[
        {
          label: t.cal_kpi_sessions, value: num(k.sessions),
          split: [
            { key: 'done', tone: 'cal-done', label: t.cal_kpi_done, value: num(k.status.done) },
            { key: 'planned', tone: 'cal-planned', label: t.cal_kpi_upcoming, value: num(k.status.planned) },
          ],
          splitNote: fill(t.cal_kpi_sessions_note, { postponed: num(k.status.postponed), cancelled: num(k.status.cancelled) }),
        },
        {
          label: t.cal_kpi_where, value: num(k.days),
          split: ['academy', 'subsidiary'].map(key => ({
            key, tone: `cal-${key}`, label: t[`cal_where_${key}`], value: num(k.where[key]),
          })),
          splitNote: t.cal_where_note,
        },
        { label: t.cal_kpi_modules, value: num(k.modules), note: t.cal_kpi_modules_note },
      ]} />
      <div className="tc-bar">
        <ul className="tc-legend" aria-label={t.cal_legend}>
          {LEGEND.map(kind => (
            <li key={kind}><span className={`tc-swatch tc-${kind}`} aria-hidden="true" />{t[`cal_kind_${kind}`]}</li>
          ))}
          <li><span className="tc-swatch tc-close" aria-hidden="true" />{t.cal_legend_close}</li>
        </ul>
      </div>
      <EditBar t={t} status={edit.status} editing={edit.editing} busy={busy} notice={notice}
        conflicts={conflicts} fmtTime={fmtTime} actions={actions} />
      <div className="tc-scroll" ref={scroller} onPointerDown={drag.onPointerDown} onClickCapture={drag.onClickCapture}>
        <table className="tc-grid">
          <caption id="tc-title" className="tc-caption">
            <span className="tc-caption-service">{fill(t.cal_service, { pole: (t[`pole_${pole}`] || pole).toUpperCase(), year })}</span>
            <span className="tc-caption-sub">{t.cal_subtitle}</span>
          </caption>
          <thead>
            <tr>
              <th scope="col" className="tc-h tc-h-month">{head('month')}</th>
              <th scope="col" className="tc-h tc-h-brands">{head('brand')}</th>
              <th scope="col" className="tc-h tc-h-trainer">{head('trainer')}</th>
              {DAYS.map(d => <th key={d} scope="col" className="tc-h tc-h-day">{d}</th>)}
            </tr>
          </thead>
          {blocks.map(({ m, rows }) => (
            <MonthBlock key={m} year={Number(year)} month={m} rows={rows}
              holidays={model.holidays} t={t} locale={locale} fmtDay={fmtDay} today={today} closeBands={k.closeBands}
              edit={gridEdit} />
          ))}
        </table>
        {!blocks.length && <Banner tone="info">{t.cal_filter_empty}</Banner>}
      </div>
      {moving && (
        <MoveDialog t={t} band={moving} lines={base.lines} lineText={lineText} year={Number(year)} fmtDay={fmtDay}
          onMove={moveBand} onPutBack={putBack} onClose={() => setMoving(null)} />
      )}
    </section>
  )
}
