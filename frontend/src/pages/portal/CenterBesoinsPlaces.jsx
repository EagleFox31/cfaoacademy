import { useEffect, useMemo, useState } from 'react'
import DataSheet from '../../components/sheet/DataSheet'
import { coverageTone } from '../../components/sheet/sheetMath'
import { makeFormatter } from '../../components/sheet/sheetExport'
import useLocale from '../../hooks/useLocale'
import { planningApi } from '../../lib/planningApi.js'
import { baseBesoins } from '../../utils/urlBesoins.js'
import {
  AbcView, Banner, FilterBar, Kpis, NeedsStaleBanner, Segmented, SheetSkeleton, brandLogo, countryColumn, errText, needsStatus, ratio, sumOf,
} from './costKey/costKeyViews.jsx'

/** Places restant à placer dans un pays : demandées moins attribuées, jamais négatif ; inconnu sans demande. */
export const resteAPlacer = r => (r.b == null ? null : Math.max(r.b - (Number(r.a) || 0), 0))

/** Lignes du tableau, « reste à placer » décroissant (le travail du coordinateur), inconnus en bas. */
export function lignesPlaces(rows = []) {
  return rows
    .map(r => ({ ...r, reste: resteAPlacer(r) }))
    .sort((x, y) => (y.reste ?? -1) - (x.reste ?? -1) || String(x.label).localeCompare(String(y.label)))
}

/** Chiffres clés des lignes affichées : demandées, attribuées, reste (somme des restes par pays). */
export function totauxPlaces(rows = []) {
  return {
    demandees: sumOf(rows, r => r.b),
    attribuees: sumOf(rows, r => r.a),
    reste: sumOf(rows, r => r.reste ?? resteAPlacer(r)),
  }
}

/**
 * Places par pays et par marque, tous pôles : la feuille « MOTORS GLOBAL » du
 * classeur de la clé, réduite aux places (ni montant, ni part, ni techniciens).
 * A = places attribuées, B = places demandées, lues dans la vue ABC de l'année.
 */
export default function CenterBesoinsPlaces({ t, annees = [], enAttente = [] }) {
  const { t: tCle, locale } = useLocale('costKey')
  const fmt = useMemo(() => makeFormatter(locale), [locale])
  const [annee, setAnnee] = useState(annees[0] ?? null)
  // « Places » (demandées / attribuées) ou « A · B · C » (les trois bases de répartition).
  // Les années en attente du contractuel par pays s'ouvrent en A · B · C : C y vaut le total du contrat.
  const [affichage, setAffichage] = useState('places')
  const abc = affichage === 'abc'
  const anneesVues = useMemo(
    () => (abc ? [...new Set([...annees, ...enAttente])].sort((x, y) => y - x) : annees),
    [abc, annees, enAttente])
  const [etat, setEtat] = useState({ chargement: true })
  const [vues, setVues] = useState(null)
  const [hoteFiltres, setHoteFiltres] = useState(null)
  const fiches = baseBesoins()

  // Le résumé des années arrive après le premier rendu : la plus récente par défaut.
  // Retour en « Places » depuis une année en attente : la plus récente des années ouvertes.
  useEffect(() => {
    if ((annee == null || !anneesVues.includes(annee)) && anneesVues.length) setAnnee(anneesVues[0])
  }, [annee, anneesVues])

  const ouverte = annees.includes(annee)
  useEffect(() => {
    if (annee == null || abc || !ouverte) return undefined
    let actif = true
    setEtat({ chargement: true })
    planningApi.yearAbc(annee)
      .then(data => actif && setEtat({ chargement: false, data }))
      .catch(erreur => actif && setEtat({ chargement: false, erreur }))
    return () => { actif = false }
  }, [annee, abc, ouverte])

  const data = etat.data
  const lignes = useMemo(() => lignesPlaces(data?.rows), [data])
  const colonnes = useMemo(() => {
    if (!data) return []
    const marques = data.brands.filter(b => data.rows.some(r => r.cells?.[b.code]?.a || r.cells?.[b.code]?.b))
    return [
      countryColumn({ col_country: t.besoins_places_col_country }),
      { id: 'b', header: t.besoins_places_col_requested, type: 'int', total: 'sum', value: r => r.b },
      { id: 'a', header: t.besoins_places_col_allocated, type: 'int', total: 'sum', value: r => r.a },
      { id: 'reste', header: t.besoins_places_col_remaining, type: 'int', total: 'sum', value: r => r.reste },
      { id: 'couverture', header: t.besoins_places_col_coverage, type: 'percent', width: 110, bar: true,
        value: r => ratio(r.a, r.b), total: rs => ratio(sumOf(rs, r => r.a), sumOf(rs, r => r.b)),
        tone: v => coverageTone(v) },
      ...marques.flatMap(b => ['b', 'a'].map(x => ({
        id: `${b.code}_${x}`, header: t[x === 'b' ? 'besoins_places_brand_requested' : 'besoins_places_brand_allocated'],
        group: b.label, groupIcon: brandLogo(b), type: 'int', width: 104, total: 'sum',
        value: r => r.cells?.[b.code]?.[x] ?? null,
      }))),
    ]
  }, [data, t])

  // Années verrouillées (données attendues) : signalées en « Places », jamais ouvertes.
  const attente = abc ? null : enAttente.map(a => (
    <p key={a} className="ck-lead cd-places-waiting">{t.besoins_places_waiting.replace('{year}', a)}</p>
  ))
  const choixAnnee = (
    <>
      <div className="ck-viewbar">
        <span className="ck-viewbar-label">{t.besoins_places_mode}</span>
        <Segmented value={affichage} onChange={setAffichage} label={t.besoins_places_mode}
          options={[{ value: 'places', label: t.besoins_places_mode_places }, { value: 'abc', label: t.besoins_places_mode_abc }]} />
        {anneesVues.length > 1 && (
          <>
            <span className="ck-viewbar-label">{t.besoins_places_year}</span>
            <Segmented value={annee} onChange={setAnnee} label={t.besoins_places_year}
              options={anneesVues.map(a => ({ value: a, label: String(a) }))} />
          </>
        )}
      </div>
      {attente}
    </>
  )
  const lien = fiches && (
    <p className="cd-places-link"><a className="btn btn-ghost" href={fiches}>{t.besoins_places_open}</a></p>
  )

  if (abc && annee != null && anneesVues.includes(annee)) {
    return (
      <section className="ck-view cd-places" data-testid="besoins-abc">
        {choixAnnee}
        <AbcView key={annee} t={tCle} locale={locale} fmt={fmt} scope={{ id: null, year: annee, pole: 'ALL', status: null }}
          ckey={null} wholeYear />
        {lien}
      </section>
    )
  }
  if (!anneesVues.length) return <section className="ck-view cd-places">{choixAnnee}</section>
  if (annee == null || etat.chargement) {
    return <section className="ck-view cd-places">{choixAnnee}<SheetSkeleton label={t.besoins_places_loading} kpis /></section>
  }
  if (etat.erreur) {
    return <section className="ck-view cd-places">{choixAnnee}<Banner tone="warn">{errText(tCle, etat.erreur)}</Banner>{lien}</section>
  }

  const { missing, staleAt } = needsStatus(data)
  const totaux = totauxPlaces(vues ?? lignes)
  return (
    <section className="ck-view cd-places" data-testid="besoins-places">
      {choixAnnee}
      <p className="ck-lead">{t.besoins_places_lead.replace('{year}', data.year)}</p>
      {/* Comme le Devis : recherche et filtres au-dessus, les chiffres clés suivent les lignes filtrées. */}
      <FilterBar hostRef={setHoteFiltres} />
      <Kpis large items={[
        { label: t.besoins_places_col_requested, value: fmt(totaux.demandees, 'int') },
        { label: t.besoins_places_col_allocated, value: fmt(totaux.attribuees, 'int') },
        { label: t.besoins_places_col_remaining, value: fmt(totaux.reste, 'int') },
        // « Taux de couverture » du classeur : attribuées / demandées.
        { label: t.besoins_places_col_coverage, value: fmt(ratio(totaux.attribuees, totaux.demandees), 'percent') },
      ]} />
      {missing && <Banner tone="warn">{tCle.needs_missing}</Banner>}
      {!missing && <NeedsStaleBanner t={tCle} locale={locale} at={staleAt} />}
      <DataSheet id="cd-besoins-places" columns={colonnes} rows={lignes} rowKey={r => r.country} frozen={1}
        onViewChange={setVues} filtersTarget={hoteFiltres} exportName={`places-${data.year}`} emptyText={t.besoins_places_empty} />
      {lien}
    </section>
  )
}
