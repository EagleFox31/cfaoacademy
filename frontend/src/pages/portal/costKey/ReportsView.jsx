/**
 * Rapports de formation : chaque formation de l'année, telle que la liste des
 * participants la connaît, reliée à ses dates du calendrier des formateurs.
 * Rien n'est caché : une formation hors calendrier, un créneau sans liste ou un
 * rapprochement incertain sont montrés tels quels, avec leur état.
 *
 * Contrat : GET /years/{y}/session-reports → { summary, reports[] } ;
 * GET /years/{y}/session-reports/{ref} → { report, trainees[] } (droit `report_trainees`).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import DataSheet from '../../../components/sheet/DataSheet'
import { getCopy } from '../../../i18n/index.js'
import { planningApi } from '../../../lib/planningApi'
import { Banner, BrandMark, CountryName, FilterBar, Kpis, SheetSkeleton, TrainerAvatar, errText } from './costKeyViews'
import { FacetFilter, applyFacets, buildFacets, byOrder } from './FacetFilter'
import PortalModal from '../../../components/PortalModal.jsx'

/** États d'un rapport, dans l'ordre de lecture du coordinateur. */
export const ETATS = ['done', 'ongoing', 'upcoming', 'list_missing', 'off_calendar']

/**
 * État lisible d'un rapport :
 * - créneau sans liste : « Liste non reçue » une fois passé, « À venir » avant ;
 * - formation de la liste sans créneau : « Hors calendrier » ;
 * - sinon la phase (réalisée, en cours, à venir).
 */
export function etatRapport(r) {
  if (r.source === 'calendar_only') return r.phase === 'done' ? 'list_missing' : r.phase
  if (r.source === 'list_only') return 'off_calendar'
  return r.phase
}

/** Le compte rendu déclaré dans la liste des participants : oui, non, inconnu. */
export const declaration = r => (r.declared === true ? 'yes' : r.declared === false ? 'no' : 'unknown')

/** Type de formation : celles des filiales, les partenariats (« Autre »), celles données aux formateurs par la marque. */
export const TYPES = ['brand', 'other', 'maker']
const typeRapport = r => r.category ?? 'brand'
/** Partenariats et formations constructeur : visibles dans la liste, hors du total prévu et du taux. */
export const horsFiliales = r => typeRapport(r) !== 'brand'

/**
 * Chiffres clés des rapports affichés, même règle que le serveur :
 * - réalisées = formations reliées au calendrier et terminées ;
 * - prévues = créneaux du calendrier (reliés ou sans liste), formations des filiales seules ;
 * - stagiaires formés = présents des formations terminées de la liste, hors calendrier compris.
 */
export function chiffresRapports(reports = []) {
  const n = pred => reports.filter(pred).length
  const filiale = r => !horsFiliales(r)
  return {
    realisees: n(r => filiale(r) && r.source === 'matched' && r.phase === 'done'),
    prevues: n(r => filiale(r) && r.source !== 'list_only'),
    horsCalendrier: n(r => r.source === 'list_only' && r.phase === 'done'),
    horsFiliales: n(horsFiliales),
    listeNonRecue: n(r => filiale(r) && etatRapport(r) === 'list_missing'),
    aVerifier: n(r => r.match === 'probable'),
    stagiaires: reports.reduce((s, r) => s + (r.source !== 'calendar_only' && r.phase === 'done' ? (r.trainees?.present ?? 0) : 0), 0),
  }
}

/** Date courte, sans l'année quand elle est celle de la vue. */
function useDates(locale, year) {
  return useMemo(() => {
    const court = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' })
    const long = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' })
    const jour = v => {
      const d = new Date(`${v}T00:00:00`)
      return (d.getFullYear() === Number(year) ? court : long).format(d)
    }
    return r => {
      if (!r.start) return '—'
      const plages = r.ranges?.length ? r.ranges : [{ start: r.start, end: r.end }]
      return plages.map(p => (p.end && p.end !== p.start ? `${jour(p.start)} – ${jour(p.end)}` : jour(p.start))).join(' · ')
    }
  }, [locale, year])
}

function useRapports(year) {
  const [state, setState] = useState({ loading: true })
  useEffect(() => {
    let alive = true
    setState({ loading: true })
    planningApi.sessionReports(year)
      .then(data => alive && setState({ loading: false, data }))
      .catch(error => alive && setState({ loading: false, error }))
    return () => { alive = false }
  }, [year])
  return state
}

const fill = (s, vars) => Object.entries(vars).reduce((out, [k, v]) => out.replaceAll(`{${k}}`, v), s ?? '')

function EtatChip({ t, r }) {
  const etat = etatRapport(r)
  return (
    <span className="rp-state">
      <span className={`rp-chip rp-chip--${etat}`}>{t[`rep_state_${etat}`]}</span>
      {r.match === 'probable' && <span className="rp-chip rp-chip--check" title={t.rep_check_hint}>{t.rep_check}</span>}
    </span>
  )
}

function Formateurs({ trainers = [] }) {
  if (!trainers.length) return '—'
  return (
    <span className="rp-trainers">
      {trainers.map(f => <span key={f.name} className="rp-trainer"><TrainerAvatar name={f.name} />{f.name}</span>)}
    </span>
  )
}

/** Liste des rapports de l'année, filtrable comme le Devis. */
export default function ReportsView({ t, locale, year, pole = 'ALL', slots, selected = null, onSelect, canSeeTrainees = false }) {
  const state = useRapports(year)
  const [filters, setFilters] = useState({})
  const [filtersHost, setFiltersHost] = useState(null)
  const [sheetRows, setSheetRows] = useState(null)
  useEffect(() => { setFilters({}) }, [year])
  const num = useMemo(() => new Intl.NumberFormat(locale).format, [locale])
  const dates = useDates(locale, year)

  const reports = useMemo(() => {
    const all = state.data?.reports ?? []
    const dupole = pole === 'ALL' ? all : all.filter(r => r.pole === pole)
    // Par date, les formations sans date en fin.
    return [...dupole].sort((a, b) => (a.start ? 0 : 1) - (b.start ? 0 : 1)
      || String(a.start ?? '').localeCompare(String(b.start ?? '')) || String(a.number ?? '').localeCompare(String(b.number ?? '')))
  }, [state.data, pole])

  const defs = useMemo(() => {
    const pays = new Map(reports.filter(r => r.country).map(r => [r.country.code, r.country.label]))
    const mois = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
    const libMois = month => ym => {
      const [y, m] = ym.split('-').map(Number)
      return new Date(y, m - 1, 1).toLocaleDateString(locale, y === Number(year) ? { month } : { month, year: 'numeric' })
    }
    return [
      { id: 'country', label: t.rep_filter_country, get: r => r.country?.code, text: v => pays.get(v) ?? v,
        render: v => <CountryName code={v} label={pays.get(v) ?? v} /> },
      { id: 'brand', label: t.rep_filter_brand, get: r => r.brand?.label ?? null, render: v => <BrandMark brand={v} /> },
      { id: 'trainer', label: t.rep_filter_trainer, get: r => (r.trainers ?? []).map(f => f.name) },
      { id: 'month', label: t.rep_filter_month, get: r => r.start?.slice(0, 7), layout: 'months', year: Number(year),
        text: libMois('long'), short: libMois('short'), values: mois, compare: (x, y) => x.value.localeCompare(y.value) },
      { id: 'type', label: t.rep_filter_type, get: typeRapport, text: v => t[`rep_type_${v}`],
        values: TYPES, compare: byOrder(TYPES) },
      { id: 'state', label: t.rep_filter_state, get: r => etatRapport(r), text: v => t[`rep_state_${v}`],
        values: ETATS, compare: byOrder(ETATS) },
    ]
  }, [t, locale, year, reports])

  const shown = useMemo(() => applyFacets(reports, defs, filters), [reports, defs, filters])
  const facets = useMemo(() => buildFacets(reports, defs, filters), [reports, defs, filters])
  const k = chiffresRapports(sheetRows ?? shown)
  const filtre = Object.values(filters).some(l => l?.length) || (sheetRows != null && sheetRows.length < shown.length)
  const people = state.data?.summary?.people

  const columns = useMemo(() => [
    { id: 'training', header: t.rep_col_training, width: 320,
      value: r => [r.number, r.code, r.title].filter(Boolean).join(' '),
      render: (_, r) => (
        <span className="rp-training">
          <span className="rp-training-id">{[r.number, r.code].filter(Boolean).join(' · ') || '—'}</span>
          <span className="rp-training-title">{r.title || '—'}</span>
          {horsFiliales(r) && <span className="rp-type" title={t.rep_type_hint}>{t[`rep_type_${typeRapport(r)}`]}</span>}
        </span>
      ) },
    { id: 'brand', header: t.rep_col_brand, width: 120, value: r => r.brand?.label ?? r.brand_raw ?? null,
      render: (_, r) => (r.brand ? <BrandMark brand={r.brand.label} /> : (r.brand_raw || '—')) },
    { id: 'trainers', header: t.rep_col_trainers, width: 220, value: r => (r.trainers ?? []).map(f => f.name).join(', ') || null,
      render: (_, r) => <Formateurs trainers={r.trainers} /> },
    { id: 'country', header: t.rep_col_country, width: 170, value: r => r.country?.label ?? null,
      render: (_, r) => (r.country
        ? <CountryName code={r.country.code} label={r.country.label}>{r.site && <span className="rp-site">{t[`rep_site_${r.site}`]}</span>}</CountryName>
        : '—') },
    { id: 'dates', header: t.rep_col_dates, width: 190, value: r => r.start ?? null, render: (_, r) => dates(r) },
    { id: 'trainees', header: t.rep_col_trainees, type: 'int', width: 110, value: r => (r.source === 'calendar_only' ? null : r.trainees?.present ?? 0),
      render: (_, r) => (r.source === 'calendar_only' ? '—' : `${num(r.trainees?.present ?? 0)} / ${num(r.trainees?.enrolled ?? 0)}`) },
    { id: 'declared', header: t.rep_col_report, width: 130, value: r => t[`rep_declared_${declaration(r)}`] },
    { id: 'state', header: t.rep_col_state, width: 200, value: r => t[`rep_state_${etatRapport(r)}`],
      render: (_, r) => <EtatChip t={t} r={r} /> },
  ], [t, num, dates])

  if (state.loading) return <SheetSkeleton label={t.loading} kpis />
  if (state.error) return <Banner tone="warn">{state.error.status === 403 ? t.rep_no_access : errText(t, state.error)}</Banner>
  if (!reports.length) return <Banner tone="info">{fill(t.rep_empty, { year })}</Banner>

  return (
    <section className="ck-view rp" data-testid="reports">
      <FilterBar hostRef={setFiltersHost} slots={slots}
        note={filtre ? fill(t.rep_filter_count, { n: num((sheetRows ?? shown).length), total: num(reports.length) }) : null} />
      {filtersHost && createPortal(
        <div className="sheet-toolbar" role="toolbar" aria-label={getCopy('sheet', locale).filters}>
          {facets.map(f => (
            <FacetFilter key={f.id} t={t} facet={f} selected={filters[f.id] ?? []}
              onChange={list => setFilters(cur => ({ ...cur, [f.id]: list }))} />
          ))}
        </div>, filtersHost)}
      <Kpis large items={[
        { label: t.rep_kpi_done, value: `${num(k.realisees)} / ${num(k.prevues)}`,
          note: [k.horsCalendrier ? fill(t.rep_kpi_done_note, { n: num(k.horsCalendrier) }) : null,
            k.horsFiliales ? fill(t.rep_kpi_outside_note, { n: num(k.horsFiliales) }) : null].filter(Boolean).join(' · ') || null },
        { label: t.rep_kpi_trainees, value: num(k.stagiaires),
          note: !filtre && people != null ? fill(t.rep_kpi_people, { n: num(people) }) : null },
        { label: t.rep_kpi_list_missing, value: num(k.listeNonRecue), note: t.rep_kpi_list_missing_note },
        { label: t.rep_kpi_check, value: num(k.aVerifier), note: t.rep_kpi_check_note },
      ]} />
      <DataSheet id="ck-reports" columns={columns} rows={shown} rowKey={r => r.ref} frozen={1}
        onViewChange={setSheetRows} filtersTarget={filtersHost} exportName={`rapports-${year}`}
        onRowOpen={onSelect ? r => onSelect(r.ref) : undefined} openHint={t.rep_open_hint}
        emptyText={t.rep_none} hideSearch={false}
        controlsActive={Object.values(filters).some(l => l?.length)} onClearControls={() => setFilters({})} />
      {selected && (
        <ReportDetail t={t} locale={locale} year={year} reportRef={selected} canSeeTrainees={canSeeTrainees}
          known={state.data?.reports?.find(r => r.ref === selected)} onClose={() => onSelect?.(null)} />
      )}
    </section>
  )
}

/** Détail d'une formation : en-tête, comptes, puis la liste des stagiaires (sans export). */
export function ReportDetail({ t, locale, year, reportRef, canSeeTrainees, known = null, onClose }) {
  const [state, setState] = useState({ loading: true })
  const noExport = useRef(null)
  const num = useMemo(() => new Intl.NumberFormat(locale).format, [locale])
  const dates = useDates(locale, year)

  useEffect(() => {
    let alive = true
    setState({ loading: true })
    // Sans droit nominatif : la liste de l'année donne l'en-tête et les comptes.
    const load = canSeeTrainees
      ? planningApi.sessionReport(year, reportRef)
      : (known ? Promise.resolve({ report: known, trainees: null })
        : Promise.reject(Object.assign(new Error('not found'), { status: 404 })))
    load.then(data => alive && setState({ loading: false, data }))
      .catch(error => alive && setState({ loading: false, error }))
    return () => { alive = false }
  }, [year, reportRef, canSeeTrainees]) // eslint-disable-line react-hooks/exhaustive-deps

  const columns = useMemo(() => [
    { id: 'last', header: t.rep_tr_last, width: 180, value: s => s.last_name || null },
    { id: 'first', header: t.rep_tr_first, width: 180, value: s => s.first_name || null },
    { id: 'company', header: t.rep_tr_company, width: 220, value: s => s.company || null },
    { id: 'country', header: t.rep_tr_country, width: 160, value: s => s.country?.label ?? null,
      render: (_, s) => (s.country ? <CountryName code={s.country.code} label={s.country.label} /> : '—') },
    { id: 'presence', header: t.rep_tr_presence, width: 140, value: s => t[`rep_presence_${s.presence}`] },
  ], [t])

  const titre = known ? [known.number, known.title].filter(Boolean).join(' · ') : t.nav_reports
  const cadre = contenu => <PortalModal title={titre} onClose={onClose}>{contenu}</PortalModal>
  if (state.loading) return cadre(<SheetSkeleton label={t.loading} kpis rows={4} />)
  if (state.error) {
    const msg = state.error.status === 404 ? t.rep_not_found : state.error.status === 403 ? t.rep_no_access : errText(t, state.error)
    return cadre(<Banner tone="warn">{msg}</Banner>)
  }
  const { report: r, trainees } = state.data
  const c = r.trainees ?? {}
  return cadre(
    <div className="rp rp-detail" data-testid="report-detail">
      <header className="rp-head">
        <p className="rp-head-id">{[r.number, r.code].filter(Boolean).join(' · ')}</p>
        <h2 className="rp-head-title">{r.title || '—'}</h2>
        <p className="rp-head-meta">
          {r.brand && <BrandMark brand={r.brand.label} />}
          {r.country && <CountryName code={r.country.code} label={r.country.label} />}
          <span>{dates(r)}</span>
          <Formateurs trainers={r.trainers} />
          <EtatChip t={t} r={r} />
        </p>
      </header>
      {r.source === 'calendar_only'
        ? <Banner tone="info">{t.rep_detail_no_list}</Banner>
        : (
          <Kpis large items={[
            { label: t.rep_kpi_enrolled, value: num(c.enrolled ?? 0) },
            { label: t.rep_kpi_present, value: num(c.present ?? 0) },
            { label: t.rep_kpi_absent, value: num(c.absent ?? 0) },
            { label: t.rep_kpi_unknown, value: num(c.unknown ?? 0) },
          ]} />
        )}
      {trainees && (
        <DataSheet id="ck-report-trainees" columns={columns} rows={trainees} rowKey={(s, i) => `${i}`} frozen={1}
          exportRef={noExport} exportName="stagiaires" emptyText={t.rep_tr_none} />
      )}
    </div>,
  )
}
