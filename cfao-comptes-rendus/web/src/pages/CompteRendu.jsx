import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import useEnHautDePage from '../hooks/useEnHautDePage'
import useCompteRendu from '../hooks/useCompteRendu'
import CadreModule from '../components/cr/CadreModule'
import BadgeStatut from '../components/cr/BadgeStatut'
import { EtatErreur } from '../components/cr/Etats'
import ConfirmerSuppression from '../components/cr/ConfirmerSuppression'
import { etapeRemplie } from '../components/compte-rendu/PhaseVerification'
import { enConsultation, oublier } from '../utils/brouillonsCompteRendu'
import { lecteurSeulement, peutRediger } from '../utils/roles'
import { formateursDeSession } from '../utils/filtresSessions'
import { dateModification, periodeCourte } from '../utils/listeComptesRendus'
import { statutEtapes } from '../utils/statutEtapes'
import { versAssistant } from '../utils/adressesModule'
import {
  actionPrincipale, journeesDe, resumeBlocs, resumeJournees, resumeObjectifs,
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
const sousTitreJour = j => (j.statut === 'a-faire' ? 'Pas commencé' : resumeBlocs(j))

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

  const code = session?.codeSession || b.codeSession || session?.codeFormation || b.codeFormation
    || (b.manuel ? 'Saisie libre' : id)
  const titre = session?.moduleFormation || b.intitule || 'Compte rendu'
  useEnHautDePage(`${code} · Compte rendu`)

  const commence = Boolean(b.modifieLe)
  const statut = b.termine ? 'termine' : commence ? 'en_cours' : 'a_rediger'
  const jours = useMemo(() => journeesDe(b, session), [b, session])
  const etapes = useMemo(() => statutEtapes(b, {
    remplie: cle => (cle === 'session' ? Boolean(session?.moduleFormation && b.participants?.length)
      : cle === 'resultats' ? !!synthese.complet
        : etapeRemplie(cle, b, session, synthese)),
    entamee: cle => (cle === 'session' ? commence
      : cle === 'objectifs' ? !!resumeObjectifs(b)
        : cle === 'journees' ? jours.some(j => j.statut !== 'a-faire')
          : cle === 'resultats' ? synthese.saisis > 0 : false),
  }), [b, session, synthese, jours, commence])
  const action = actionPrincipale({ etapes, jours, termine: !!b.termine, commence })
  const reprise = b.termine ? -1 : action.etape - 1

  // L'assistant revient ici par son bouton de retour.
  const depuis = { chemin: `/compte-rendu/${encodeURIComponent(id)}`, libelle: code }
  const vers = etape => versAssistant(id, `?etape=${etape}`)

  // A l'ouverture et au retour d'une etape, le lecteur d'ecran part du titre.
  const h1 = useRef(null)
  useEffect(() => { if (ouvert && !erreurOuverture) h1.current?.focus() }, [ouvert, erreurOuverture])

  const auteur = peutRediger(user) && !lecteurSeulement(user) && !enConsultation(id)
  const [confirmer, setConfirmer] = useState(false)
  const [suppression, setSuppression] = useState({ enCours: false, refus: null })
  const boutonSupprimer = useRef(null)
  async function supprimer() {
    setSuppression({ enCours: true, refus: null })
    const refus = await oublier(id)
    if (refus) {
      setSuppression({ enCours: false, refus })
      setConfirmer(false)
      boutonSupprimer.current?.focus()
      return
    }
    naviguer('/', { replace: true })
  }

  const fil = [{ libelle: 'Tous les comptes rendus', vers: '/' }, { libelle: code }]

  if (erreurOuverture) {
    return (
      <CadreModule fil={fil}>
        <section className="crm-carte" aria-labelledby="crp-erreur">
          <h1 id="crp-erreur" className="crm-vh">Compte rendu introuvable</h1>
          <EtatErreur message={erreurOuverture} />
          <p className="crp-retour"><Link className="crm-btn crm-btn--s crm-btn--sm" to="/">Tous les comptes rendus</Link></p>
        </section>
      </CadreModule>
    )
  }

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
      <section className="crm-carte crp-carte" aria-labelledby="crp-titre" aria-busy={!ouvert}>
        <header className="crp-entete">
          <p className="crp-surtitre">Compte rendu · {code}</p>
          <div className="crp-ligne">
            <h1 id="crp-titre" ref={h1} tabIndex={-1}>{titre}</h1>
            <BadgeStatut statut={statut} />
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
          <div className="crp-attente" role="status">
            <span className="crm-vh">Chargement du compte rendu…</span>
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
                      const corps = (
                        <>
                          <span className={`crp-point crp-point--${j.courant ? 'courant' : j.statut}`} aria-hidden="true" />
                          <span className="crp-texte">
                            <span className="crp-titre crp-titre--jour">{j.libelle}</span>
                            <span className="crp-resume">{sousTitreJour(j)}</span>
                          </span>
                          {j.statut === 'fait' && <span className="crp-etat crp-etat--ok">Terminé</span>}
                          {j.courant && e.disponible && <span className="crp-etat crp-etat--ici">À reprendre ici</span>}
                        </>
                      )
                      return (
                        <li key={j.n} className={`crp-jour${j.courant ? ' crp-jour--courant' : ''}`}
                          aria-current={j.courant ? 'true' : undefined}>
                          {e.disponible
                            ? <Link className="crp-lien crp-lien--jour" to={vers(3)} state={{ depuis }}>{corps}</Link>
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
        onAnnuler={() => { setConfirmer(false); boutonSupprimer.current?.focus() }}
      />
    </CadreModule>
  )
}
