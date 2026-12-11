import { useState, useEffect, useRef, useCallback } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import useEnHautDePage from '../hooks/useEnHautDePage'
import useSiteEffects from '../hooks/useSiteEffects'
import { useAuth } from '../lib/auth'
import useSessionsFormateur from '../hooks/useSessionsFormateur'
import useCompteRendu from '../hooks/useCompteRendu'
import useEtapesCompteRendu from '../hooks/useEtapesCompteRendu'
import { FILTRES_VIDES } from '../data/sessionsReferentiel'
import { brouillonVide } from '../utils/brouillonSession'
import PhaseSession from '../components/compte-rendu/PhaseSession'
import PhaseResultats from '../components/compte-rendu/PhaseResultats'
import PhaseStructure from '../components/compte-rendu/PhaseStructure'
import PhaseVerification from '../components/compte-rendu/PhaseVerification'
import PanneauHistorique from '../components/compte-rendu/PanneauHistorique'
import AlertesCompteRendu from '../components/cr/AlertesCompteRendu'
import { LectureSeule } from '../components/compte-rendu/lectureSeule'
import { peutRediger } from '../utils/roles'
import { ETAPES, atteinteDe, normaliser } from '../utils/etapesCompteRendu'
import { etapeAOuvrir } from '../utils/statutEtapes'
import { LISTE, versEtape } from '../utils/adressesModule'
import '../styles/compte-rendu.css'


/**
 * Redaction d'un compte rendu, en cinq etapes, une par ecran (D5).
 *
 *   1. **La formation** — reprise du planning (ou saisie manuelle),
 *      participants et formateurs.
 *   2. **Les objectifs** — un objectif par ligne.
 *   3. **Les journées** — le deroule, jour par jour.
 *   4. **Les évaluations** — notes brutes et satisfaction ; tous les
 *      pourcentages se calculent, comme dans les classeurs.
 *   5. **Le rapport** — choix des pages, photos, appreciation, apercu,
 *      puis le PowerPoint.
 *
 * Les etapes 2 et 3 reprennent les editeurs du rapport (`PhaseVerification`
 * limite a leurs pages) : la saisie ne vit qu'a un endroit.
 */
// Les mots du formateur, pas ceux de l'outil : chaque etape se nomme par
// ce qu'on y fait.
const PHASES = ETAPES

/** Libelle du bouton qui mene a l'etape suivante : il dit ou l'on va. */
/** Attente maximale d'un telechargement demande depuis la liste (ms). */
const DELAI_TELECHARGEMENT = 30000

const VERS_SUIVANTE = ['Passer aux objectifs →', 'Passer aux journées →', 'Passer aux évaluations →', 'Passer au rapport →']

export default function TrainerReportNew() {
  useEnHautDePage('Nouveau compte rendu')
  useSiteEffects()
  const naviguer = useNavigate()
  // Liste d'ou l'assistant a ete ouvert ; a defaut, « Tous les comptes rendus ».
  const lieu = useLocation()
  const depuis = lieu.state?.depuis || { chemin: LISTE, libelle: 'Tous les comptes rendus' }
  const [params, setParams] = useSearchParams()
  const sessionDemandee = params.get('session')
  // `?telecharger=1` (action de la liste) : le PowerPoint part une seule
  // fois. La demande quitte aussitot l'adresse : ni un rechargement, ni un
  // retour a l'etape 5, ni « Suivant » dans le navigateur ne la relancent.
  const [aTelecharger, setATelecharger] = useState(() => params.get('telecharger') === '1')
  useEffect(() => {
    if (!params.has('telecharger')) return
    const sans = new URLSearchParams(params)
    sans.delete('telecharger')
    setParams(sans, { replace: true, state: lieu.state })
  }, [params, setParams, lieu.state])
  const { user } = useAuth()
  // Le lecteur ne commence pas de compte rendu : seul un compte rendu existant s'ouvre.
  useEffect(() => {
    if (!peutRediger(user) && !sessionDemandee) naviguer('/', { replace: true })
  }, [user, sessionDemandee, naviguer])
  // Recherche et filtres de la liste : le service les applique.
  const [filtres, setFiltres] = useState(FILTRES_VIDES)
  const liste = useSessionsFormateur(user, filtres)

  // `?etape=N` (1 a 5) : le pont depuis les nouvelles pages ouvre l'etape
  // demandee, jusqu'a la derniere disponible (voir plus bas).
  const cr = useCompteRendu({
    sessionDemandee, user, liste, etapeDemandee: Number.parseInt(params.get('etape'), 10),
  })
  const {
    brouillon, setBrouillon, phase, setPhase, maj, sauver, idCourant, ouvert, enregistreA, conflit,
    partage, lectureSeule, enLecture, session, sessionChargee, synthese, certification, apresAppel,
    reprendreOuCommencer,
  } = cr
  const haut = useRef(null)

  // Sans formation a proposer, la saisie s'ouvre d'elle-meme : revenir
  // au choix n'aurait plus de sens, le retour ramene donc a la liste des comptes rendus.
  const [sansListe, setSansListe] = useState(false)
  // `horsCatalogue` : la formation est saisie a la main alors que le
  // referentiel est rempli, le service l'accepte a cette condition.
  const saisieManuelle = useCallback((horsCatalogue = false) => setBrouillon({
    ...brouillonVide(), manuel: true, participants: [],
    ...(horsCatalogue === true ? { horsCatalogue: true } : {}),
    // Un id propre a cette saisie : sans lui, toutes les
    // saisies manuelles partageaient la cle 'manuel' et
    // s'ecrasaient l'une l'autre dans le stockage local.
    sessionId: `manuel-${Date.now()}`,
  }), [])
  const listeVide = useCallback(() => {
    setSansListe(true)
    saisieManuelle()
  }, [saisieManuelle])

  // Le telechargement demande attend ses donnees ; sans depart au bout de
  // DELAI_TELECHARGEMENT (service des photos ou session injoignables), il
  // est abandonne et le dit, plutot que d'attendre sans fin en silence.
  const [echecAuto, setEchecAuto] = useState(false)
  useEffect(() => {
    if (!aTelecharger) return undefined
    const minuteur = setTimeout(() => { setATelecharger(false); setEchecAuto(true) }, DELAI_TELECHARGEMENT)
    return () => clearTimeout(minuteur)
  }, [aTelecharger])

  const [historique, setHistorique] = useState(false)

  // Quitter les notes incompletes se fait en connaissance de cause : sans
  // notes, les pages de resultats et les fiches sortent vides, et on ne
  // le decouvrait qu'a la fin.
  const [alerteNotes, setAlerteNotes] = useState(false)
  const notesManquantes = synthese.effectif - synthese.saisis

  function suivant() {
    if (phase === 3 && notesManquantes > 0 && !alerteNotes) {
      setAlerteNotes(true)
      return
    }
    aller(phase + 1)
  }

  // Meme regle que la page du compte rendu (`useEtapesCompteRendu`) : le fil
  // d'etapes mene librement jusqu'a la derniere disponible, dans les deux
  // sens, et ne coche que les etapes terminees.
  const { etapes, limite } = useEtapesCompteRendu(brouillon, session, synthese)
  const atteinte = Math.max(phase, limite)
  const coche = i => etapes[i]?.statut === 'fait'

  function aller(i) {
    const cible = Math.max(0, Math.min(i, PHASES.length - 1))
    // Venu d'une page du module (`?etape=`) : les etapes 1 a 4 ont leur page,
    // l'assistant n'y revient pas (sauf la 1re d'une saisie libre, qu'il porte).
    if (sessionDemandee && params.has('etape') && cible < 4 && !(cible === 0 && brouillon.manuel)) {
      naviguer(versEtape(sessionDemandee, cible + 1), { state: { depuis, atteinte: cible > phase ? cible : undefined } })
      return
    }
    setAlerteNotes(false)
    setPhase(cible)
    if (!enLecture.current && cible > atteinteDe(brouillon)) {
      setBrouillon(b => {
        const n = normaliser(b)
        return { ...n, atteinte: Math.max(n.atteinte, cible) }
      })
    }
    haut.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  // L'etape demandee au-dela de l'atteinte, mais disponible (les precedentes
  // sont terminees) : la page du compte rendu l'annonce ouverte, elle s'ouvre
  // donc, une fois le compte rendu et sa session lus.
  // Le verrou d'un compte rendu partage doit etre connu : ouvert chez un
  // collegue, l'assistant est en lecture et rien ne s'enregistre.
  const etapeVoulue = useRef(Number.parseInt(params.get('etape'), 10) - 1)
  const verrouConnu = !partage || lectureSeule || Boolean(cr.verrou)
  useEffect(() => {
    if (!ouvert || !sessionChargee || !verrouConnu || !(etapeVoulue.current >= 0)) return
    const cible = etapeAOuvrir(etapeVoulue.current, phase, limite)
    etapeVoulue.current = -1
    if (cible !== null) aller(cible)
  })

  const pret = phase === 0
    ? Boolean(session?.moduleFormation && brouillon.participants.length)
    : true

  // Le retour suit la profondeur reelle : a la premiere phase, une
  // session engagee se quitte d'abord vers la liste, et seule la liste
  // vide ramene a « Tous les comptes rendus ».
  const engage = Boolean(brouillon.sessionId || brouillon.manuel) && !sansListe
  const libelleRetour = phase > 0 ? 'Retour'
    : engage ? 'Changer de formation' : 'Annuler'

  function retourner() {
    if (phase > 0) return aller(phase - 1)
    if (engage) return setBrouillon(brouillonVide())
    naviguer(depuis.chemin)
  }

  return (
    <>
      <main className="portal-page cr-assistant">
        <header className="cr-home-header cr-home-header--slim" ref={haut}>
          <div className="container cr-entete-assistant">
            <button type="button" className="cr-retour"
              onClick={() => naviguer(depuis.chemin)}>
              ← {depuis.libelle}
            </button>
            <h1 className="cr-home-title cr-home-title--sm">
              {session?.moduleFormation || 'Nouveau compte rendu'}
            </h1>
            <div className="cr-phases-ligne">
              <div className="cr-phases" role="tablist" aria-label="Phases">
                {PHASES.map((p, i) => (
                  <button key={p.cle} type="button" role="tab"
                    aria-selected={i === phase}
                    className={`cr-phase${i === phase ? ' cr-phase--on' : ''}`
                      + `${i !== phase && coche(i) ? ' cr-phase--done' : ''}`}
                    onClick={() => i <= atteinte && aller(i)}
                    disabled={i > atteinte}>
                    <span className="cr-phase-num">{i !== phase && coche(i) ? '✓' : i + 1}</span>
                    <span className="cr-phase-texte">
                      <span className="cr-phase-titre">{p.titre}</span>
                      <span className="cr-phase-resume">
                        {certification && p.cle === 'resultats' ? 'Modules et satisfaction' : p.resume}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
              {enregistreA && !conflit && (
                <p className="cr-enregistre" role="status">
                  ✓ Enregistré à {enregistreA.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ')}
                </p>
              )}
              {partage && idCourant && (
                <button type="button" className="cr-btn cr-btn--ghost cr-histo-ouvrir"
                  onClick={() => setHistorique(true)}>
                  Historique
                </button>
              )}
            </div>
          </div>
        </header>

        <section className="cr-etape" aria-labelledby="cr-etape-titre">
          <div className="container" style={{ padding: '12px 32px 20px' }}>
            <h2 id="cr-etape-titre" className="sr-only">
              Étape {phase + 1} sur {PHASES.length} : {PHASES[phase]?.titre}
            </h2>
            <AlertesCompteRendu cr={cr} />
            {aTelecharger && (
              <p className="cr-alerte cr-alerte-texte" role="status">Préparation du téléchargement du PowerPoint…</p>
            )}
            {echecAuto && (
              <div className="cr-alerte" role="alert">
                <p className="cr-alerte-texte">
                  Le PowerPoint n’a pas pu être préparé : le service ne répond pas. Réessayez avec le bouton
                  de téléchargement ci-dessous.
                </p>
              </div>
            )}
            {/* Les volets de saisie des autres etapes se bloquent d'eux-memes
                (voir `LectureSeule`) : la navigation reste libre. */}
            <fieldset className="cr-lecture-seule">
              <LectureSeule.Provider value={lectureSeule}>
              {phase === 0 && (
                <PhaseSession
                  brouillon={brouillon} maj={maj}
                  liste={liste} filtres={filtres} onFiltres={setFiltres} user={user}
                  onChoisirSession={reprendreOuCommencer}
                  onSaisieManuelle={saisieManuelle}
                  onHorsCatalogue={() => saisieManuelle(true)}
                  onListeVide={listeVide}
                />
              )}
              {(phase === 1 || phase === 2) && (
                <PhaseVerification key={PHASES[phase].cle}
                  seulement={PHASES[phase].cle}
                  brouillon={brouillon} maj={maj}
                  session={session} synthese={synthese}
                  onAppel={apresAppel}
                />
              )}
              {phase === 3 && (
                <PhaseResultats
                  brouillon={brouillon} maj={maj}
                  session={session} synthese={synthese}
                  onEnregistrer={sauver}
                />
              )}
              {phase === 4 && (
                <>
                  {/* Le choix des pages, replie : tout est coche d'office, on
                      n'y vient que pour retirer une partie. */}
                  <details className="cr-pages-rapport">
                    <summary>Pages du rapport : choisir celles à inclure</summary>
                    <fieldset className="cr-lecture-seule" disabled={lectureSeule}>
                      <PhaseStructure
                        brouillon={brouillon} maj={maj}
                        session={session} synthese={synthese}
                      />
                    </fieldset>
                  </details>
                  <PhaseVerification
                    brouillon={brouillon} maj={maj}
                    session={session} synthese={synthese}
                    onAppel={apresAppel}
                    pageDemandee={params.get('page')}
                    telechargerDesQuePret={aTelecharger && ouvert && sessionChargee}
                    onTelechargementAuto={() => setATelecharger(false)}
                    onTerminer={() => naviguer(depuis.chemin)}
                  />
                </>
              )}
              </LectureSeule.Provider>
            </fieldset>

            {alerteNotes && (
              <div className="cr-alerte" role="alert">
                <p className="cr-alerte-texte">
                  <strong>Il manque les notes de {notesManquantes} stagiaire{notesManquantes > 1 ? 's' : ''}.</strong>
                  {' '}Sans notes, la page des résultats et les fiches des stagiaires seront vides.
                </p>
                <div className="cr-alerte-actions">
                  <button type="button" className="cr-btn cr-btn--primary"
                    onClick={() => setAlerteNotes(false)}>
                    Saisir les notes
                  </button>
                  <button type="button" className="cr-btn cr-btn--ghost"
                    onClick={() => aller(phase + 1)}>
                    Continuer quand même
                  </button>
                </div>
              </div>
            )}

            {phase < PHASES.length - 1 && (
              <div className="cr-actions">
                <button type="button" className="cr-btn cr-btn--ghost"
                  onClick={retourner}>
                  ← {libelleRetour}
                </button>
                <div className="cr-actions-right">
                  {/* Un bouton grise dit toujours pourquoi. */}
                  {!pret && (
                    <span className="cr-actions-info">
                      {session?.moduleFormation
                        ? 'Cochez au moins un stagiaire présent'
                        : 'Choisissez d’abord une formation'}
                    </span>
                  )}
                  {phase === 3 && !synthese.complet && (
                    <span className="cr-actions-info">
                      Notes saisies : {synthese.saisis} stagiaire{synthese.saisis > 1 ? 's' : ''} sur {synthese.effectif}
                    </span>
                  )}
                  <button type="button" className="cr-btn cr-btn--primary"
                    onClick={suivant} disabled={!pret}>
                    {VERS_SUIVANTE[phase]}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </main>
      {historique && <PanneauHistorique id={idCourant} onFermer={() => setHistorique(false)} />}
    </>
  )
}
