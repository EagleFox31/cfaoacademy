import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import useEnHautDePage from '../hooks/useEnHautDePage'
import useFocusDeRepli from '../hooks/useFocusDeRepli'
import useCompteRendu from '../hooks/useCompteRendu'
import useEtapesCompteRendu from '../hooks/useEtapesCompteRendu'
import useJoursAppel, { sessionDAppel } from '../hooks/useJoursAppel'
import CadreModule, { useHauteurSurRacine } from '../components/cr/CadreModule'
import AnnonceChargement from '../components/cr/AnnonceChargement'
import BadgeStatut from '../components/cr/BadgeStatut'
import ErreurOuverture from '../components/cr/ErreurOuverture'
import ConfirmerSuppression from '../components/cr/ConfirmerSuppression'
import { enConsultation, oublier } from '../utils/brouillonsCompteRendu'
import { lecteurSeulement, peutRediger } from '../utils/roles'
import { formateursDeSession } from '../utils/filtresSessions'
import { dateModification, periodeCourte } from '../utils/listeComptesRendus'
import { versEtape } from '../utils/adressesModule'
import { aujourdhuiIso } from '../utils/appelQuotidien'
import { libelleEtatJour } from '../utils/etapeJour'
import {
  actionPrincipale, jourAccessible, resumeBlocs, resumeJournees, resumeObjectifs,
} from '../utils/pageCompteRendu'

const Coche = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
)
const Chevron = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
)
const Corbeille = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
  </svg>
)

const RESUMES = {
  session: () => 'Intitulé, formateurs, stagiaires',
  objectifs: ({ b }) => resumeObjectifs(b) || 'Un objectif par ligne',
  journees: ({ jours }) => resumeJournees(jours),
  resultats: ({ certification }) => (certification ? 'Modules et satisfaction' : 'Notes et satisfaction'),
  rapport: () => 'Relecture, PowerPoint, puis « Marquer comme terminé »',
}

/** Ce que dit une journee sous son titre. */
const sousTitreJour = j => (j.statut === 'a-faire' ? 'Pas commencé' : j.manque === 'photos' ? libelleEtatJour(j) : resumeBlocs(j))

/**
 * La page d'un compte rendu : ou il en est, et ou reprendre. Elle ne fait
 * que montrer : l'ouvrir ne commence pas le compte rendu et ne prend pas
 * la main sur un compte rendu partage. Chaque etape s'ouvre, pour l'instant,
 * dans l'assistant (tranches suivantes : pages d'etape).
 */
export default function CompteRendu() {
  const { id } = useParams()
  const { user } = useAuth()
  const naviguer = useNavigate()
  const cr = useCompteRendu({ sessionDemandee: id, user, consultation: true })
  const { brouillon: b, session, synthese, certification, ouvert, erreurOuverture } = cr

  // Avant la lecture du serveur, l'identifiant brut ne s'affiche pas.
  const code = !ouvert ? 'Compte rendu'
    : session?.codeSession || b.codeSession || session?.codeFormation || b.codeFormation
      || (b.manuel ? 'Saisie libre' : id)
  const titre = session?.moduleFormation || b.intitule || 'Compte rendu'
  useEnHautDePage(ouvert ? `${code} · Compte rendu` : 'Compte rendu')

  const joursAppel = useJoursAppel(b)
  const { etapes, jours, commence } = useEtapesCompteRendu(b, session, synthese, joursAppel)
  const statut = b.termine ? 'termine' : commence ? 'en_cours' : 'a_rediger'
  // Seul qui peut rediger est invite a reprendre ; les autres consultent.
  const auteur = peutRediger(user) && !lecteurSeulement(user) && !enConsultation(id)
  const action = actionPrincipale({ etapes, termine: !!b.termine, commence, auteur })
  const reprise = b.termine || !auteur ? -1 : action.etape - 1
  const repriseAuxJournees = etapes[reprise]?.cle === 'journees'

  // L'assistant revient ici par son bouton de retour.
  const depuis = { chemin: `/compte-rendu/${encodeURIComponent(id)}`, libelle: code }
  const vers = etape => versEtape(id, etape)
  // Un jour commence s'ouvre avant que l'etape 3 soit atteinte (appel du jour).
  const referentiel = Boolean(sessionDAppel(b))
  const aujourdhui = aujourdhuiIso()

  // A l'ouverture et au retour d'une etape, le lecteur d'ecran part du titre.
  const h1 = useRef(null)
  useEffect(() => { if (ouvert && !erreurOuverture) h1.current?.focus() }, [ouvert, erreurOuverture])
  useFocusDeRepli(h1)
  // L'en-tete collant : sa hauteur decale le defilement vers un focus (cr.css).
  const entete = useHauteurSurRacine('--crp-entete-h')

  const [confirmer, setConfirmer] = useState(false)
  const [suppression, setSuppression] = useState({ enCours: false, refus: null })
  const boutonSupprimer = useRef(null)
  const enCours = useRef(false)
  async function supprimer() {
    if (enCours.current) return
    enCours.current = true
    setSuppression({ enCours: true, refus: null })
    const refus = await oublier(id)
    enCours.current = false
    if (refus) {
      setSuppression({ enCours: false, refus })
      setConfirmer(false)
      return
    }
    naviguer('/', { replace: true, state: { annonce: 'Brouillon supprimé.' } })
  }

  const fil = [{ libelle: 'Tous les comptes rendus', vers: '/' }, { libelle: code }]

  if (erreurOuverture) return <ErreurOuverture fil={fil} message={erreurOuverture} />

  const formateurs = b.formateurs?.length ? b.formateurs.map(f => f.nom).filter(Boolean) : formateursDeSession(session)
  const nbStagiaires = b.participants?.length || 0
  const infos = [
    periodeCourte(session?.debut || b.debut, session?.fin || b.fin),
    session?.lieu || b.lieu,
    formateurs.join(', '),
    nbStagiaires ? `${nbStagiaires} stagiaire${nbStagiaires > 1 ? 's' : ''}` : '',
  ].filter(v => v && v !== '—')

  return (
    <CadreModule fil={fil} className="crp">
      <section className="crm-carte crp-carte" aria-labelledby="crp-titre">
        <AnnonceChargement enCours={!ouvert} texte="Chargement du compte rendu…" />
        <header className="crp-entete" ref={entete}>
          <p className="crp-surtitre">{ouvert ? `Compte rendu · ${code}` : 'Compte rendu'}</p>
          <div className="crp-ligne">
            <h1 id="crp-titre" ref={h1} tabIndex={-1}>{titre}</h1>
            {ouvert && <BadgeStatut statut={statut} />}
            {ouvert && (
              <Link className="crm-btn crm-btn--p crp-action" to={vers(action.etape)} state={{ depuis }}>
                {action.libelle}
              </Link>
            )}
          </div>
          <div className="crp-ligne crp-infos">
            <p>{infos.map((v, i) => <span key={i}>{v}</span>)}</p>
            {commence && (
              <p className="crp-enregistre"><Coche /> Enregistré le {dateModification(b.modifieLe)}</p>
            )}
          </div>
        </header>

        {suppression.refus && <p className="crm-erreur crp-refus" role="alert">{suppression.refus}</p>}

        {!ouvert && (
          <div className="crp-attente">
            {[0, 1, 2].map(i => <span key={i} className="crm-squelette" />)}
          </div>
        )}
        {ouvert && <ol className="crp-etapes" aria-label="Les étapes du compte rendu">
          {etapes.map((e, i) => {
            const contenu = (
              <>
                <span className={`crp-num crp-num--${e.statut}${i === reprise ? ' crp-num--ici' : ''}`} aria-hidden="true">
                  {e.statut === 'fait' ? <Coche /> : i + 1}
                </span>
                <span className="crp-texte">
                  <span className="crp-titre">{i + 1} · {e.titre}</span>
                  <span className="crp-resume">{RESUMES[e.cle]({ b, jours, certification })}</span>
                </span>
                <span className={e.disponible ? 'crm-vh' : 'crp-etat'}>{e.libelle}</span>
                {e.disponible && <span className="crp-chevron"><Chevron /></span>}
              </>
            )
            return (
              <li key={e.cle} className={`crp-etape${i === reprise ? ' crp-etape--ici' : ''}`}
                aria-current={i === reprise ? 'step' : undefined}>
                {e.disponible
                  ? <Link className="crp-lien" to={vers(i + 1)} state={{ depuis }}>{contenu}</Link>
                  : <div className="crp-lien crp-lien--off">{contenu}</div>}
                {e.cle === 'journees' && jours.length > 0 && (
                  <ol className="crp-jours" aria-label="Les journées">
                    {jours.map(j => {
                      // Le jour ou reprendre, seulement quand on reprend aux journees.
                      const ici = j.courant && repriseAuxJournees && e.disponible
                      const corps = (
                        <>
                          <span className={`crp-point crp-point--${ici ? 'courant' : j.statut}`} aria-hidden="true" />
                          <span className="crp-texte">
                            <span className="crp-titre crp-titre--jour">{j.libelle}</span>
                            <span className="crp-resume">{sousTitreJour(j)}</span>
                          </span>
                          {j.statut === 'fait' && <span className="crp-etat crp-etat--ok">Terminé</span>}
                          {j.statut === 'en-cours' && !ici && <span className="crp-etat crp-etat--cours">En cours</span>}
                          {ici && <span className="crp-etat crp-etat--ici">À reprendre ici</span>}
                        </>
                      )
                      const ouvre = jourAccessible(j, { etapeDisponible: e.disponible, referentiel, aujourdhui })
                      return (
                        <li key={j.n} className={`crp-jour${ici ? ' crp-jour--courant' : ''}`}
                          aria-current={ici ? 'true' : undefined}>
                          {ouvre
                            ? <Link className="crp-lien crp-lien--jour" to={versEtape(id, 3, j.n)} state={{ depuis }}>{corps}</Link>
                            : <div className="crp-lien crp-lien--jour crp-lien--off">{corps}</div>}
                        </li>
                      )
                    })}
                  </ol>
                )}
              </li>
            )
          })}
        </ol>}

        {auteur && commence && !b.termine && (
          <footer className="crp-pied">
            <button type="button" ref={boutonSupprimer} className="crp-supprimer" onClick={() => setConfirmer(true)}>
              <Corbeille /> Supprimer le brouillon
            </button>
          </footer>
        )}
      </section>

      <ConfirmerSuppression
        ouvert={confirmer}
        nom={`${code} · ${titre}`}
        enCours={suppression.enCours}
        onConfirmer={supprimer}
        onAnnuler={() => setConfirmer(false)}
        retour={boutonSupprimer}
      />
    </CadreModule>
  )
}
