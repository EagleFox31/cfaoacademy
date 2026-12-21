import { useRef, useState } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import VersConnexion from '../../components/VersConnexion.jsx'
import Nav from '../../components/Nav'
import Footer from '../../components/Footer'
import PortalDemoBar from '../../components/PortalDemoBar'
import PageCloseButton from '../../components/PageCloseButton.jsx'
import PortalSectionEyebrow from '../../components/PortalSectionEyebrow.jsx'
import DetailHeaderLogos from '../../components/DetailHeaderLogos.jsx'
import PortalBrandLogo from '../../components/PortalBrandLogo.jsx'
import useSiteEffects from '../../hooks/useSiteEffects'
import usePortalReveal from '../../hooks/usePortalReveal'
import useAuth from '../../hooks/useAuth'
import useLocale from '../../hooks/useLocale'
import usePortalBackground from '../../hooks/usePortalBackground'
import useBrandDetailEntrance, { animateBrandDetailExit } from '../../hooks/useBrandDetailEntrance.js'
import useCatalogueNeeds from '../../hooks/useCatalogueNeeds.js'
import { LOGO_CFAO_MOBILITY } from '../../utils/resolveDetailCfaoLogo.js'
import { domaineDeFamille, peutVoirOffresCentre, poleOffres, regrouperParPole, tableauxParMarque } from '../../utils/polesOffres.js'

const RETOUR = '/portail#offres'

/** Un tableau : les formations d'une marque (ou communes à toutes les marques) dans un pôle. */
function TableauMarque({ groupe, avecDomaine, locale, t }) {
  const id = `offres-marque-${groupe.marque ?? 'toutes'}`
  return (
    <div role="group" className="portal-dps-tier-block" aria-labelledby={id} data-testid={id}>
      <h2 id={id} className="portal-dps-tier-section-title portal-portails-groupe-titre">
        {groupe.marque && <PortalBrandLogo brand={groupe.marque} title={groupe.libelle} />}
        {groupe.marque ? groupe.libelle : t.dir_offres_toutes_marques}
        <span className="mes-prop-nb">{groupe.lignes.length}</span>
      </h2>
      <div className="portal-table-wrap">
        <table className="portal-table offres-pole-table">
          <thead>
            <tr>
              <th scope="col">{t.dir_offres_col_code}</th>
              <th scope="col">{t.dir_offres_col_formation}</th>
              {avecDomaine && <th scope="col">{t.dir_offres_col_domaine}</th>}
              <th scope="col">{t.dir_offres_col_niveau}</th>
            </tr>
          </thead>
          <tbody>
            {groupe.lignes.map(l => (
              <tr key={l.id ?? l.code} data-testid="offres-ligne">
                <td className="offres-pole-code">{l.code}</td>
                <td>{(locale === 'en' && l.title_en) || l.title}</td>
                {avecDomaine && <td>{t[`dir_offres_domaine_${domaineDeFamille(l.family_key)}`] ?? '—'}</td>}
                <td>{l.level_label || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** Directeur du centre : les formations d'un pôle au catalogue de cfao-needs, un tableau par marque. */
export default function CenterOffresPoleDetail() {
  useSiteEffects()
  usePortalReveal()
  const { user, status } = useAuth()
  usePortalBackground(user)
  const location = useLocation()
  const navigate = useNavigate()
  const { pole: idPole } = useParams()
  const { t, locale } = useLocale('centerHome')
  const shellRef = useRef(null)
  const closingRef = useRef(false)
  const [isClosing, setIsClosing] = useState(false)
  const originRect = location.state?.originRect ?? null
  const pole = poleOffres(idPole)
  const autorise = Boolean(pole) && peutVoirOffresCentre(user?.roles)
  const { statut, annee, lignes } = useCatalogueNeeds(Boolean(user && autorise))

  useBrandDetailEntrance(shellRef, originRect, Boolean(user && autorise))

  if (status === 'loading') return null
  if (!user) return <VersConnexion />
  if (!autorise) return <Navigate to="/portail" replace />

  const duPole = regrouperParPole(lignes)[pole.id]
  const groupes = tableauxParMarque(duPole)
  const avecDomaine = pole.familles.some(f => domaineDeFamille(f))
  const titre = t[`dir_offres_pole_${pole.id}`]

  async function fermer() {
    if (closingRef.current) return
    closingRef.current = true
    setIsClosing(true)
    await animateBrandDetailExit(shellRef.current, originRect)
    navigate(RETOUR)
  }

  return (
    <>
      <Nav notifications={[]} />
      <main
        className={[
          'article-page',
          'portal-brand-detail-page',
          isClosing && 'portal-brand-detail-page--closing',
        ].filter(Boolean).join(' ')}
      >
        <div ref={shellRef} className="portal-brand-detail-shell">
          <div className="container article-shell portal-dps-brand-shell portal-portails-shell">
            <PageCloseButton onClick={fermer} ariaLabel={t.dir_offres_fermer} />
            <div className="article-main">
              <article className="article-sheet portal-dps-brand-sheet" data-testid="offres-pole">
                <header className="article-header portal-dps-brand-header portal-portails-header">
                  <DetailHeaderLogos cfaoLogo={LOGO_CFAO_MOBILITY} />
                  <div className="portal-dps-brand-header-intro">
                    <PortalSectionEyebrow icon="graduationcap" label={t.dir_offres_title} />
                    <h1>{titre}</h1>
                    {statut === 'pret' && (
                      <p className="article-lead portal-dps-brand-detail-sub">
                        {t.dir_offres_lead
                          .replace('{n}', duPole.length)
                          .replace('{year}', annee)
                          .replace('{m}', groupes.length)}
                      </p>
                    )}
                  </div>
                </header>
                <div className="portal-dps-brand-sheet-body">
                  {statut === 'chargement' && <p className="mes-prop-vide">{t.loading_cards}</p>}
                  {statut === 'erreur' && <p className="mes-prop-vide" role="alert">{t.dir_offres_erreur}</p>}
                  {statut === 'vide' && <p className="mes-prop-vide">{t.dir_offres_catalogue_vide}</p>}
                  {statut === 'pret' && !duPole.length && (
                    <p className="mes-prop-vide" data-testid="offres-aucune">{t.dir_offres_aucune.replace('{year}', annee)}</p>
                  )}
                  {statut === 'pret' && duPole.length > 0 && (
                    <div className="portal-dps-tier-sections">
                      {groupes.map(g => (
                        <TableauMarque key={g.marque ?? 'toutes'} groupe={g} avecDomaine={avecDomaine} locale={locale} t={t} />
                      ))}
                    </div>
                  )}
                </div>
              </article>
            </div>
          </div>
        </div>
      </main>
      <Footer />
      <PortalDemoBar />
    </>
  )
}
