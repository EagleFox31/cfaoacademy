import { useEffect, useState } from 'react'
import PortalReveal from '../../components/PortalReveal.jsx'
import PortalStaggerGrid from '../../components/PortalStaggerGrid.jsx'
import PortalSectionSkeleton from '../../components/PortalSectionSkeleton.jsx'
import PvCard from '../../components/PvCard'
import PortalConstructionMedia from '../../components/PortalConstructionMedia.jsx'
import PortalIconMedia from '../../components/PortalIconMedia.jsx'
import PortalCardKpis from '../../components/PortalCardKpis.jsx'
import CenterBesoinsPlaces from './CenterBesoinsPlaces.jsx'
import { planningApi } from '../../lib/planningApi.js'
import { useLocation, useNavigate } from 'react-router-dom'
import { lienPlanning, PAGE_OFFRES_CENTRE, PAGE_PORTAILS_CENTRE } from '../../utils/planningAccess.js'
import useCatalogueNeeds from '../../hooks/useCatalogueNeeds.js'
import { POLES_OFFRES, regrouperParPole, resumePole } from '../../utils/polesOffres.js'
import { versBesoins } from '../../utils/urlBesoins.js'
import cartographie from '../../data/academy/pays-cartographie.json'

/** Pays du périmètre de l'Academy : ceux de la carte de la page d'accueil. */
export const PAYS_ACADEMY = cartographie.regions.reduce((n, r) => n + r.countries.length, 0)

/**
 * Pays attendus pour un pôle : tant que le recueil est ouvert, tous les pays de
 * l'Academy sont sollicités, Motors comme Equipment. Une fois clos, ce sont les
 * pays de la clé du pôle.
 */
export function paysAttendus(a, p, anneeCourante) {
  const clos = statutBesoins({ ...a, repondu: 0, connus: 0 }, anneeCourante).chip === 'closed'
  return clos ? p.connus : Math.max(PAYS_ACADEMY, p.connus)
}

/** Ancres de la page, dans l'ordre : la navigation du directeur s'y aligne. */
export const SECTIONS_DIRECTEUR = ['besoins', 'devis', 'offres', 'calendrier', 'rapports', 'roi', 'plateforme']

/** Le coordinateur : les mêmes rubriques annuelles, puis l'administration des formations. */
export const SECTIONS_COORDINATEUR = ['besoins', 'devis', 'calendrier', 'rapports', 'administration']

// Besoins en formation verrouillés : l'année n'est pas proposée dans le tableau des places.
// 2027 attend le contractuel par pays (seul le total 1 656 est connu). Retirer l'année à réception.
export const BESOINS_EN_ATTENTE = new Set([2027])

export const PLATEFORME = ['portails', 'site', 'support', 'reports']

/** Jaune orangé = fonctionnalité en construction : une carte qui fonctionne et reste ouverte passe en vert. */
export const teinteCarte = chip => (chip === 'progress' ? 'done' : chip)
// Même adresse que celle ouverte par GardeCentre aux comptes du centre.
export const PAGE_PORTAILS = PAGE_PORTAILS_CENTRE


/**
 * Titre d'une carte annuelle. L'année reste de la couleur du titre : la pastille
 * porte seule l'état, pour un seul code couleur par carte.
 */
function titreAnnee(texte, annee) {
  return texte.replace('{year}', annee)
}

/** Pastille d'un état métier : bleu en cours, vert complet, gris clos. Le jaune reste au chantier. */
const PASTILLE_ETAT = { progress: 'open', done: 'done', closed: 'ended' }

/**
 * Une année du résumé serveur (/years/summary), dans les mots de l'écran. Aucun
 * calcul : les chiffres sont écrits côté serveur quand les données changent.
 */
export function anneeDuResume(r) {
  return {
    annee: r.year,
    gelee: r.status === 'FROZEN',
    statut: r.status,
    repondu: r.answered,
    connus: r.known,
    besoins: r.needs,
    places: r.seats,
    offertes: r.seats_offered,
    taux: r.fill_rate,
    contractuel: r.contractual ?? null,
  }
}

/**
 * État du recueil des besoins d'une année. Les besoins de l'année N se
 * recueillent avant N : dès que l'exercice a commencé, ou que la clé est gelée,
 * le recueil est clos, même si des pays n'ont jamais répondu.
 */
export function statutBesoins(a, anneeCourante = new Date().getFullYear()) {
  if (a.gelee || a.annee <= anneeCourante) return { chip: 'closed', cle: 'chip_needs_closed' }
  if (a.connus > 0 && a.repondu >= a.connus) return { chip: 'done', cle: 'chip_complete' }
  return { chip: 'progress', cle: 'chip_ongoing' }
}

/** Les années du résumé serveur, de la plus récente à la plus ancienne : un seul appel. */
function useAnnees() {
  const [etat, setEtat] = useState({ statut: 'chargement', annees: [] })

  useEffect(() => {
    let actif = true
    ;(async () => {
      try {
        const { years = [] } = await planningApi.yearSummary()
        if (!actif) return
        setEtat(years.length
          ? { statut: 'pret', annees: years.map(anneeDuResume) }
          : { statut: 'vide', annees: [] })
      } catch {
        if (actif) setEtat({ statut: 'erreur', annees: [] })
      }
    })()
    return () => { actif = false }
  }, [])

  return etat
}

function Section({ id, t, children }) {
  return (
    <PortalReveal id={id}>
      <div className="container" style={{ padding: '16px 32px' }}>
        <div className="portal-section-head">
          <p className="portal-section-eyebrow">{t[`dir_${id}_eyebrow`]}</p>
          <h2 className="portal-section-title">{t[`dir_${id}_title`]}</h2>
        </div>
        {children}
      </div>
    </PortalReveal>
  )
}

function Etat({ statut, t }) {
  if (statut === 'chargement') return <PortalSectionSkeleton cols={4} count={4} ariaLabel={t.loading_cards} />
  if (statut === 'vide') return <p className="portal-empty-panel">{t.no_key}</p>
  if (statut === 'erreur') return <p className="portal-empty-panel">{t.load_error}</p>
  return null
}

/** Cartes de la largeur des rails d'offres de la même page (4 cartes et demie par ligne). */
export const GRILLE_RAIL = 'pv-grid--rail pv-grid--stretch'

const aSuivre = t =><span className="portal-status-chip todo">{t.chip_follow}</span>

/** Ouvre une page de détail en gardant la carte d'origine pour l'animation d'entrée. */
const ouvrirDetail = (navigate, chemin) => e => {
  const r = e?.currentTarget?.getBoundingClientRect?.()
  navigate(chemin, { state: { originRect: r ? { top: r.top, left: r.left, width: r.width, height: r.height } : null } })
}

/**
 * Offres de formation : une carte par pôle, lue dans le catalogue de cfao-needs
 * (campagne la plus récente). Un pôle sans formation le dit, sans lien.
 */
function OffresParPole({ t }) {
  const navigate = useNavigate()
  const { statut, annee, lignes } = useCatalogueNeeds()
  const poles = regrouperParPole(lignes)
  const catalogue = texte => texte.replace('{year}', annee ?? '')
  return (
    <Section id="offres" t={t}>
      {statut === 'chargement' && <PortalSectionSkeleton cols={4} count={6} ariaLabel={t.loading_cards} />}
      {statut === 'erreur' && <p className="portal-empty-panel" role="alert">{t.dir_offres_erreur}</p>}
      {statut === 'vide' && <p className="portal-empty-panel">{t.dir_offres_catalogue_vide}</p>}
      {statut === 'pret' && (
        <PortalStaggerGrid className={GRILLE_RAIL}>
          {POLES_OFFRES.map(({ id }) => {
            const { formations, marques } = resumePole(poles[id])
            const titre = t[`dir_offres_pole_${id}`]
            return (
              <div key={id} className="portal-card-anchor" data-testid={`offres-${id}`}>
                {formations ? (
                  <PvCard
                    cardMedia={<PortalIconMedia icon="offres" tone="done" />}
                    kicker={<span className="portal-status-chip open">{catalogue(t.dir_offres_catalogue)}</span>}
                    title={titre}
                    meta={
                      <PortalCardKpis
                        items={[
                          { value: formations, label: t.kpi_trainings },
                          ...(marques ? [{ value: marques, label: t.kpi_brands }] : []),
                        ]}
                      />
                    }
                    cta={t.dir_offres_cta}
                    onClick={ouvrirDetail(navigate, `${PAGE_OFFRES_CENTRE}/${id}`)}
                    corner
                  />
                ) : (
                  <PvCard
                    cardMedia={<PortalIconMedia icon="offres" tone="closed" />}
                    title={titre}
                    meta={catalogue(t.dir_offres_aucune)}
                  />
                )}
              </div>
            )
          })}
        </PortalStaggerGrid>
      )}
    </Section>
  )
}

/**
 * Les rubriques annuelles du centre de formation. Directeur : les sept, dans
 * l'ordre de SECTIONS_DIRECTEUR. Coordinateur : SECTIONS_COORDINATEUR.
 * Les rubriques qui lisent une application existante ouvrent un écran ; les
 * autres annoncent ce qui reste à construire, sans lien.
 */
export default function CenterDirectorSections({ t, access, sections = SECTIONS_DIRECTEUR, besoinsEnConstruction = false, besoinsPlaces = false }) {
  const { statut, annees } = useAnnees()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const millesimes = annees.length ? annees.map(a => a.annee) : [new Date().getFullYear()]
  const avec = id => sections.includes(id)
  const derniere = annees[0]?.annee ?? millesimes[0]

  return (
    <>
      {/* Coordinateur : les places par pays et par marque, à placer d'abord. */}
      {avec('besoins') && besoinsPlaces && <Section id="besoins" t={t}>
        {statut === 'pret'
          ? <CenterBesoinsPlaces t={t} annees={millesimes.filter(a => !BESOINS_EN_ATTENTE.has(a))}
              enAttente={millesimes.filter(a => BESOINS_EN_ATTENTE.has(a))} />
          : <Etat statut={statut} t={t} />}
      </Section>}

      {avec('besoins') && !besoinsPlaces && <Section id="besoins" t={t}>
        <Etat statut={statut} t={t} />
        <PortalStaggerGrid className={GRILLE_RAIL}>
          {/* Une carte par année, tous pôles confondus : une filiale qui a répondu
              pour Motors et pour Equipment ne compte qu'une fois. */}
          {annees.map(a => {
            const attendus = paysAttendus(a, a)
            const etat = statutBesoins({ ...a, connus: attendus })
            const kpis = (
              <PortalCardKpis
                items={[
                  { value: a.repondu, total: attendus, label: t.kpi_countries },
                  { value: a.besoins, label: t.kpi_needs },
                ]}
              />
            )
            return (
              <div key={a.annee} className="portal-card-anchor">
                {besoinsEnConstruction ? (
                  // Verrouillée pour l'instant : les chiffres restent lisibles, la carte n'ouvre rien.
                  <PvCard
                    cardMedia={<PortalConstructionMedia label={t.under_construction} />} kicker={aSuivre(t)}
                    title={titreAnnee(t.dir_besoins_card, a.annee)}
                    meta={kpis}
                  />
                ) : (
                  <PvCard
                    cardMedia={<PortalIconMedia icon="besoins" tone={teinteCarte(etat.chip)} />}
                    kicker={
                      <span className={`portal-status-chip ${PASTILLE_ETAT[etat.chip]}`}>{t[etat.cle]}</span>
                    }
                    title={titreAnnee(t.dir_besoins_card, a.annee)}
                    meta={kpis}
                    cta={t.dir_besoins_cta}
                    {...versBesoins(t.under_construction)}
                    corner
                  />
                )}
              </div>
            )
          })}
        </PortalStaggerGrid>
      </Section>}

      {avec('devis') && <Section id="devis" t={t}>
        <Etat statut={statut} t={t} />
        <PortalStaggerGrid className={GRILLE_RAIL}>
          {annees.map(a => (
            <div key={a.annee} className="portal-card-anchor">
              <PvCard
                cardMedia={<PortalIconMedia icon="devis" tone={a.gelee ? 'closed' : 'done'} />}
                kicker={
                  <span className={`portal-status-chip ${a.gelee ? 'ended' : 'open'}`}>
                    {a.gelee ? t.chip_closed : t.chip_ongoing}
                  </span>
                }
                title={titreAnnee(t.dir_devis_card, a.annee)}
                meta={
                  <PortalCardKpis
                    items={[
                      // Périmètre attendu, comme la carte des besoins : 35 pendant le recueil, la clé une fois close.
                      { value: paysAttendus(a, a), label: t.kpi_branches },
                      // Contractuel connu : l'écart au contrat (« 457 / 1 656 » et sa barre) ; sinon les places seules.
                      a.contractuel
                        ? { value: a.places, total: a.contractuel, label: t.kpi_seats_contractual, barre: true }
                        : { value: a.places, label: t.kpi_seats },
                    ]}
                  />
                }
                cta={!a.gelee && access?.edit ? t.dir_devis_cta_edit : t.dir_devis_cta}
                to={lienPlanning('country', { annee: a.annee, pays: 'all' }, pathname)}
                corner
              />
            </div>
          ))}
        </PortalStaggerGrid>
      </Section>}

      {avec('offres') && <OffresParPole t={t} />}

      {['calendrier', 'rapports'].filter(avec).map(id => (
        <Section key={id} id={id} t={t}>
          <PortalStaggerGrid className={GRILLE_RAIL}>
            {millesimes.map(annee => (
              <div key={annee} className="portal-card-anchor">
                {/* Calendrier : la grille « Plannings formateurs » de l'année, mêmes couleurs que l'Excel. */}
                {id === 'calendrier' && access?.calendar ? (
                  <PvCard
                    cardMedia={<PortalIconMedia icon="calendrier" tone="open" />}
                    title={titreAnnee(t.dir_calendrier_card, annee)}
                    meta={t.dir_calendrier_meta}
                    cta={t.dir_calendrier_cta}
                    to={lienPlanning('calendar', { annee }, pathname)}
                    corner
                  />
                ) : id === 'rapports' && access?.reports ? (
                  /* Rapports : la liste des formations de l'année, ouverte dans la clé de répartition. */
                  <PvCard
                    cardMedia={<PortalIconMedia icon="rapports" tone="open" />}
                    title={titreAnnee(t.dir_rapports_card, annee)}
                    meta={t.dir_rapports_meta_open}
                    cta={t.dir_rapports_cta}
                    to={lienPlanning('reports', { annee }, pathname)}
                    corner
                  />
                ) : (
                  <PvCard
                    cardMedia={<PortalConstructionMedia label={t.under_construction} />} kicker={aSuivre(t)}
                    title={titreAnnee(t[`dir_${id}_card`], annee)}
                    meta={t[`dir_${id}_meta`]}
                  />
                )}
              </div>
            ))}
          </PortalStaggerGrid>
        </Section>
      ))}

      {avec('administration') && <Section id="administration" t={t}>
        <PortalStaggerGrid className={GRILLE_RAIL}>
          {/* Voir les offres : le catalogue publié. Les créer : écran à construire. */}
          <div className="portal-card-anchor">
            <PvCard
              cardMedia={<PortalIconMedia icon="offres" tone="open" />}
              kicker={<span className="portal-status-chip open">{t.chip_open}</span>}
              title={t.dir_administration_offers}
              meta={t.dir_administration_offers_meta}
              cta={t.dir_administration_offers_cta}
              to="/formations"
              corner
            />
          </div>
          <div className="portal-card-anchor">
            <PvCard
              cardMedia={<PortalConstructionMedia label={t.under_construction} />} kicker={aSuivre(t)}
              title={t.dir_administration_create}
              meta={t.dir_administration_create_meta}
            />
          </div>
          {/* Tarifs : l'écran « Tarifs et places » de la clé, ouvert à qui peut la gérer. */}
          <div className="portal-card-anchor">
            {access?.manage ? (
              <PvCard
                cardMedia={<PortalIconMedia icon="tarif" tone="open" />}
                kicker={<span className="portal-status-chip open">{t.chip_open}</span>}
                title={t.dir_administration_prices}
                meta={t.tool_settings_meta}
                cta={t.dir_administration_prices_cta}
                to={lienPlanning('settings', { annee: derniere }, pathname)}
                corner
              />
            ) : (
              <PvCard
                cardMedia={<PortalConstructionMedia label={t.under_construction} />} kicker={aSuivre(t)}
                title={t.dir_administration_prices}
                meta={t.tool_settings_meta}
              />
            )}
          </div>
        </PortalStaggerGrid>
      </Section>}

      {avec('roi') && <Section id="roi" t={t}>
        <PortalStaggerGrid className={GRILLE_RAIL}>
          <div className="portal-card-anchor">
            <PvCard cardMedia={<PortalConstructionMedia label={t.under_construction} />} kicker={aSuivre(t)} title={t.dir_roi_card} meta={t.dir_roi_meta} />
          </div>
        </PortalStaggerGrid>
      </Section>}

      {avec('plateforme') && <Section id="plateforme" t={t}>
        <PortalStaggerGrid className={GRILLE_RAIL}>
          {PLATEFORME.map(id => (
            <div key={id} className="portal-card-anchor">
              {id === 'portails' ? (
                // Seule carte ouverte : la page des portails des profils, au format des détails du DPS.
                <PvCard
                  cardMedia={<PortalIconMedia icon="portails" tone="done" />}
                  kicker={<span className="portal-status-chip open">{t.chip_open}</span>}
                  title={t.dir_plateforme_portails}
                  meta={t.dir_plateforme_portails_meta}
                  cta={t.dir_plateforme_portails_cta}
                  onClick={ouvrirDetail(navigate, PAGE_PORTAILS)}
                  corner
                />
              ) : (
                <PvCard
                  cardMedia={<PortalConstructionMedia label={t.under_construction} />} kicker={aSuivre(t)}
                  title={t[`dir_plateforme_${id}`]}
                  meta={t[`dir_plateforme_${id}_meta`]}
                />
              )}
            </div>
          ))}
        </PortalStaggerGrid>
      </Section>}
    </>
  )
}
