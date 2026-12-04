import { useMemo, useState, useEffect, useRef, useCallback } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import useEnHautDePage from '../hooks/useEnHautDePage'
import useSiteEffects from '../hooks/useSiteEffects'
import { useAuth } from '../lib/auth'
import useSessionsFormateur from '../hooks/useSessionsFormateur'
import { dejaAffiche } from '../utils/ouvertureCompteRendu'
import { FILTRES_VIDES, chargerSession, trouverSession } from '../data/sessionsReferentiel'
import { syntheseGroupe, seuilDe, baremesDe } from '../utils/baremeCfao'
import { estCertification, syntheseCertification } from '../utils/certification'
import {
  adopter, adopterAdoption, enConsultation, enregistrer, garder, inchangeDepuis, recuperer, recupererDuServeur,
  surveillerAdoption, surveillerConnexion, surveiller, surveillerRefus, surveillerReprise, surveillerVerrou,
  telechargerCopie,
} from '../utils/brouillonsCompteRendu'
import {
  noterSaisie, prendre, repriseEnCours, reprendreMaintenant, suivreVerrou,
} from '../utils/verrouCompteRendu'
import {
  brouillonVide, depuisSession, estSessionReferentiel, identiteVerrouillee, sessionDepuisBrouillon,
} from '../utils/brouillonSession'
import PhaseSession from '../components/compte-rendu/PhaseSession'
import PhaseResultats from '../components/compte-rendu/PhaseResultats'
import PhaseStructure from '../components/compte-rendu/PhaseStructure'
import PhaseVerification, { etapeRemplie } from '../components/compte-rendu/PhaseVerification'
import PanneauHistorique from '../components/compte-rendu/PanneauHistorique'
import { LectureSeule, enLectureSeule } from '../components/compte-rendu/lectureSeule'
import { lecteurSeulement, peutRediger } from '../utils/roles'
import { alignerSurAppel } from '../utils/assiduite'
import { ETAPES, atteinteDe, avecEtape, etapeDe, normaliser } from '../utils/etapesCompteRendu'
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

/** Une heure a la francaise : « 10 h 12 ». */
const heure = d => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ')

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
  const depuis = lieu.state?.depuis || { chemin: '/', libelle: 'Tous les comptes rendus' }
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
  const { sessions } = liste

  const [brouillon, setBrouillon] = useState(() => {
    if (sessionDemandee) {
      const repris = recuperer(sessionDemandee)
      if (repris) return repris
    }
    return brouillonVide()
  })
  // `?etape=N` (1 a 5) : le pont depuis les nouvelles pages ouvre l'etape
  // demandee, sans depasser la plus avancee deja atteinte.
  const etapeDemandee = Number.parseInt(params.get('etape'), 10)
  const ouverture = b => (etapeDemandee >= 1 && etapeDemandee <= ETAPES.length
    ? Math.min(etapeDemandee - 1, atteinteDe(b)) : null)
  const [phase, setPhase] = useState(() => ouverture(brouillon) ?? etapeDe(brouillon))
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

  // Le brouillon a peut-etre avance sur un autre poste : on demande au
  // serveur sa version avant tout enregistrement — sinon la copie de ce
  // navigateur, re-enregistree a l'ouverture, passerait pour la derniere.
  const [erreurOuverture, setErreurOuverture] = useState(null)
  const synchro = useRef(!sessionDemandee)
  // Vrai quand la version du serveur a ete lue (ou qu'il n'y avait rien a lire).
  const [ouvert, setOuvert] = useState(!sessionDemandee)
  // Le telechargement demande attend ses donnees ; sans depart au bout de
  // DELAI_TELECHARGEMENT (service des photos ou session injoignables), il
  // est abandonne et le dit, plutot que d'attendre sans fin en silence.
  const [echecAuto, setEchecAuto] = useState(false)
  useEffect(() => {
    if (!aTelecharger) return undefined
    const minuteur = setTimeout(() => { setATelecharger(false); setEchecAuto(true) }, DELAI_TELECHARGEMENT)
    return () => clearTimeout(minuteur)
  }, [aTelecharger])
  useEffect(() => {
    if (!sessionDemandee) return undefined
    let actif = true
    recupererDuServeur(sessionDemandee).then(async distant => {
      if (!actif) return
      // Monte deux fois (mode strict), la page a deja range ici la
      // version du serveur au premier appel : le second, seul ecoute,
      // la trouve dans ce navigateur et non plus sur le serveur. Sans
      // cela, un lien ouvert sur un poste neuf montrait une page vide.
      // La copie affichee venait de ce navigateur et n'y est plus : supprimee
      // sur un autre poste, elle est ecartee et ne doit pas repartir.
      const affiche = dernier.current.brouillon
      const ecartee = !distant && !!affiche.modifieLe
        && String(affiche.sessionId) === String(sessionDemandee) && !recuperer(sessionDemandee)
      let b = distant || (!affiche.modifieLe && recuperer(sessionDemandee))
      // Le lecteur ne commence pas de compte rendu : sans compte rendu
      // existant, rien ne s'ouvre. Sa copie deja a l'ecran en est un.
      if (!b && lecteurSeulement(user) && !dejaAffiche(affiche, sessionDemandee, ecartee)) {
        setErreurOuverture('Aucun compte rendu n’a encore été rédigé pour cette session.')
        synchro.current = true
        setOuvert(true)
        return
      }
      // Ni brouillon ici ni sur le serveur : le compte rendu part de la
      // session, d'ou qu'elle vienne (referentiel ou planning d'essai).
      if (!b && (ecartee || !affiche.sessionId)) {
        try {
          const s = await trouverSession(sessionDemandee, user)
          if (s) b = depuisSession(s)
          else setErreurOuverture('Cette session est introuvable : choisissez-la dans la liste.')
        } catch (e) {
          setErreurOuverture(e?.message || 'La session ne se charge pas.')
        }
        if (!actif) return
      }
      if (!b && ecartee) b = brouillonVide()
      if (b) {
        setBrouillon(b)
        setPhase(ouverture(b) ?? atteinteDe(b))
      }
      synchro.current = true
      setOuvert(true)
    })
    return () => { actif = false }
  }, [sessionDemandee])

  // Le brouillon est garde en reference pour etre enregistre sans que
  // l'effet ait a dependre de son contenu : sinon chaque frappe dans
  // une case de note declenche une ecriture.
  const dernier = useRef({ brouillon, phase })
  dernier.current = { brouillon, phase }

  // Heure du dernier enregistrement, montree au formateur : le savoir
  // enregistre lui permet de quitter la page sans crainte.
  const [enregistreA, setEnregistreA] = useState(null)

  // Le meme compte rendu modifie ailleurs — autre onglet, autre poste —
  // depuis que cette page l'a ouvert : la version la plus recente, tant
  // que le formateur n'a pas choisi. D'ici la, rien ne s'enregistre.
  const [conflit, setConflit] = useState(null)
  const enConflit = useRef(null)
  enConflit.current = conflit
  const idCourant = brouillon.sessionId || (brouillon.manuel ? 'manuel' : null)
  useEffect(() => {
    setConflit(null)
    // En lecture seule, la version d'un collegue se reprend sans alerte.
    // Pendant que ce poste redemande l'etat du verrou, l'alerte attend la
    // fin de la reprise : seul un poste qui garde la main la voit.
    let attente = null
    const arreter = surveiller(idCourant, b => {
      if (enLecture.current) return
      if (!repriseEnCours(idCourant)) return setConflit(b)
      clearInterval(attente)
      attente = setInterval(() => {
        if (repriseEnCours(idCourant)) return
        clearInterval(attente)
        if (!enLecture.current && verrouActuel.current?.mode !== 'perime') setConflit(b)
      }, 200)
    })
    return () => { clearInterval(attente); arreter() }
  }, [idCourant])

  // Un envoi refuse par le service (stagiaire hors session, droit
  // manquant) : dit clairement, la saisie reste dans ce navigateur.
  const [refus, setRefus] = useState(null)
  useEffect(() => {
    setRefus(null)
    return surveillerRefus(idCourant, setRefus)
  }, [idCourant])

  // Un envoi accepte que le serveur a corrige (formation, dates, stagiaires
  // du referentiel) : l'ecran montre la version corrigee, sauf si le
  // formateur a tape depuis l'envoi : sa frappe partira au prochain envoi.
  useEffect(() => surveillerReprise(idCourant, (reprise, envoye) => {
    const { brouillon: b, phase: p } = dernier.current
    if (!inchangeDepuis(avecEtape(b, p), envoye)) return
    const { phase: _p, ...contenu } = reprise
    setBrouillon(contenu)
  }), [idCourant])

  // Un compte rendu partage n'est modifiable que par celui qui tient le
  // verrou ; les autres le lisent. Sans nouvelles du verrou, la saisie
  // reste ouverte : le service refuse l'envoi si un autre le tient.
  const partage = identiteVerrouillee(brouillon)
  const [verrou, setVerrou] = useState(null)
  // Hors ligne, la saisie reste ouverte seulement pour celui qui tenait le verrou.
  // Le lecteur des comptes rendus consulte : jamais de verrou, jamais de saisie.
  // De meme le formateur qui lit, par ce droit, le compte rendu d'un autre.
  const lecteur = lecteurSeulement(user)
    || enConsultation(sessionDemandee) || enConsultation(idCourant)
  const lectureSeule = lecteur || enLectureSeule(partage, verrou)
  const enLecture = useRef(false)
  enLecture.current = lectureSeule
  const verrouActuel = useRef(null)
  verrouActuel.current = verrou
  // Un conflit n'a plus de sens quand on ne fait que lire.
  useEffect(() => { if (lectureSeule) setConflit(null) }, [lectureSeule])
  useEffect(() => {
    setVerrou(null)
    if (lecteur || !partage || !estSessionReferentiel(idCourant)) return undefined
    return suivreVerrou(idCourant, setVerrou)
  }, [idCourant, partage, lecteur])

  // Un envoi refuse faute de verrou : on redemande l'etat tout de suite.
  useEffect(() => surveillerVerrou(idCourant, () => reprendreMaintenant(idCourant)), [idCourant])

  // Un autre compte rendu existe deja pour cette session : l'ecran reprend
  // le sien, la saisie d'ici est mise de cote et reste telechargeable.
  const [adoption, setAdoption] = useState(null)
  useEffect(() => {
    setAdoption(null)
    return surveillerAdoption(idCourant, distant => {
      const { version: v, copie } = adopterAdoption(idCourant, distant)
      setBrouillon(v)
      setPhase(atteinteDe(v))
      setAdoption({ copie })
      // Le compte rendu adopte a son propre verrou : on le redemande.
      reprendreMaintenant(idCourant)
    })
  }, [idCourant])

  // Le serveur ne repond plus a un envoi : la saisie est gardee ici.
  const [connecte, setConnecte] = useState(true)
  useEffect(() => {
    setConnecte(true)
    return surveillerConnexion(idCourant, setConnecte)
  }, [idCourant])

  // Version perimee : la derniere version du serveur s'affiche, la saisie
  // d'ici est deja a part.
  useEffect(() => {
    if (verrou?.mode !== 'perime' || !verrou.distant) return
    const v = adopter(idCourant, verrou.distant)
    setBrouillon(v)
    setPhase(atteinteDe(v))
  }, [verrou, idCourant])

  // En lecture, les envois de celui qui modifie s'affichent au fil de l'eau.
  const modeVerrou = verrou?.mode
  useEffect(() => {
    if (!lecteur && (!partage || !['lecture', 'libre'].includes(modeVerrou))) return undefined
    const relire = () => recupererDuServeur(idCourant).then(v => { if (v) setBrouillon(v) })
    relire()
    const minuteur = setInterval(relire, 30000)
    return () => clearInterval(minuteur)
  }, [idCourant, partage, modeVerrou, lecteur])

  // « Modifier » : prendre le verrou, puis repartir de la version du serveur.
  // Le bouton reste grise pendant la demande : un second clic n'en lance pas une autre.
  const [prise, setPrise] = useState(false)
  async function modifier() {
    if (prise) return
    setPrise(true)
    try {
      const etat = await prendre(idCourant)
      if (etat.mode === 'edition') {
        const distant = await recupererDuServeur(idCourant)
        if (distant) {
          setBrouillon(distant)
          setPhase(atteinteDe(distant))
        }
      }
      // Hors ligne sans verrou, la saisie reste fermee (voir `lectureSeule`).
      setVerrou(etat)
    } finally {
      setPrise(false)
    }
  }

  const [historique, setHistorique] = useState(false)

  const sauver = useCallback(() => {
    if (!synchro.current || enConflit.current || enLecture.current) return
    const { brouillon: b, phase: p } = dernier.current
    const id = b.sessionId || (b.manuel ? 'manuel' : null)
    if (id && enregistrer(id, avecEtape(b, p))) setEnregistreA(new Date())
  }, [])

  function reprendreLaPlusRecente() {
    if (lectureSeule) return
    const v = adopter(idCourant, conflit)
    setConflit(null)
    setBrouillon(v)
    setPhase(etapeDe(v))
  }

  function garderCetteVersion() {
    if (lectureSeule) return
    garder(idCourant, avecEtape(brouillon, phase), conflit)
    setConflit(null)
    setEnregistreA(new Date())
  }

  // Aux moments qui comptent : changement d'etape, et depart de la page
  // (onglet ferme, navigation). Entre les deux, les volets de saisie
  // appellent `sauver` quand on passe de l'un a l'autre.
  useEffect(() => { sauver() }, [phase, sauver])

  // Filet de securite : une frappe non suivie d'un changement d'etape
  // (fermeture d'onglet sans clic sur « Continuer », onglet tue plutot
  // que ferme proprement) ne declenchait alors aucune ecriture — des
  // notes saisies pouvaient disparaitre sans avoir jamais atteint le
  // stockage. Un court differe apres chaque modification couvre ce cas
  // sans ecrire a chaque caractere tape.
  useEffect(() => {
    const minuteur = setTimeout(() => {
      sauver()
    }, 1500)
    return () => clearTimeout(minuteur)
  }, [brouillon, sauver])

  useEffect(() => {
    window.addEventListener('beforeunload', sauver)
    return () => {
      window.removeEventListener('beforeunload', sauver)
      sauver()
    }
  }, [sauver])

  // Une session du référentiel absente de la liste (filtres, lien direct)
  // se demande au service : son code et son formateur n'ont pas d'autre source.
  const [sessionApi, setSessionApi] = useState(null)
  const lieeAuReferentiel = !brouillon.manuel && estSessionReferentiel(brouillon.sessionId)
  const dansLaListe = lieeAuReferentiel && sessions.some(s => s.id === brouillon.sessionId)
  // Un appel fait depuis l'etape « Journees » relit la session : l'assiduite suit.
  const [relanceSession, setRelanceSession] = useState(0)
  const { recharger: rechargerListe } = liste
  const apresAppel = useCallback(() => {
    rechargerListe()
    setRelanceSession(n => n + 1)
  }, [rechargerListe])
  useEffect(() => {
    if (!lieeAuReferentiel || dansLaListe) return undefined
    let actif = true
    chargerSession(brouillon.sessionId)
      .then(s => { if (actif && s) setSessionApi(s) })
      .catch(() => {})
    return () => { actif = false }
  }, [lieeAuReferentiel, dansLaListe, brouillon.sessionId, relanceSession])

  // La session du referentiel est arrivee (liste ou service) : le
  // PowerPoint peut en reprendre le code et le formateur.
  const sessionChargee = brouillon.manuel || !lieeAuReferentiel || dansLaListe
    || sessionApi?.id === brouillon.sessionId
  const session = useMemo(() => {
    if (brouillon.manuel) return sessionDepuisBrouillon(brouillon)
    const connue = sessions.find(s => s.id === brouillon.sessionId)
      || (sessionApi?.id === brouillon.sessionId ? sessionApi : null)
    return lieeAuReferentiel ? sessionDepuisBrouillon(brouillon, connue) : connue || null
  }, [brouillon, sessions, sessionApi, lieeAuReferentiel])

  // L'appel fait foi pour la presence : un brouillon ouvert (local ou serveur) se cale
  // sur les appels valides plus recents que lui (marqueur `maj`) ; jamais de retour
  // en arriere, donc rejouable a chaque changement sans boucle d'enregistrement.
  const participantsSession = useMemo(() => {
    if (brouillon.manuel || !lieeAuReferentiel) return null
    const connue = sessions.find(s => s.id === brouillon.sessionId)
      || (sessionApi?.id === brouillon.sessionId ? sessionApi : null)
    return connue?.participants || null
  }, [brouillon.manuel, brouillon.sessionId, sessions, sessionApi, lieeAuReferentiel])
  useEffect(() => {
    if (lectureSeule || !participantsSession) return
    setBrouillon(b => alignerSurAppel(b, participantsSession))
  }, [lectureSeule, participantsSession, brouillon.participants])

  const certification = estCertification(brouillon)
  const synthese = useMemo(
    () => (certification
      ? syntheseCertification(brouillon.participants, brouillon.modules, seuilDe(brouillon))
      : syntheseGroupe(brouillon.participants, baremesDe(brouillon), seuilDe(brouillon))),
    [certification, brouillon.participants, brouillon.modules, brouillon.baremes, brouillon.notesEnPourcentage, brouillon.seuil],
  )

  // Un patch, ou une fonction de l'etat courant quand la modification
  // arrive apres un appel reseau : elle se compose alors avec ce qui a
  // ete saisi entre-temps au lieu de l'ecraser.
  const maj = useCallback(patch => {
    if (enLecture.current) return
    // Le signe de vie du verrou dit au serveur que le formateur ecrit
    // vraiment : un verrou sans saisie finit par etre libere.
    const { brouillon: courant } = dernier.current
    if (identiteVerrouillee(courant)) noterSaisie(courant.sessionId)
    setBrouillon(b => ({ ...b, ...(typeof patch === 'function' ? patch(b) : patch) }))
  }, [])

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

  // Une session deja commencee reprend son brouillon, d'ici ou du
  // serveur ; aucun enregistrement avant la reponse du serveur, pour ne
  // pas ecraser sa copie par une page blanche.
  function reprendreOuCommencer(s) {
    synchro.current = false
    const local = recuperer(s.id)
    setBrouillon(local || depuisSession(s))
    setPhase(atteinteDe(local))
    recupererDuServeur(s.id).then(distant => {
      if (distant) {
        setBrouillon(distant)
        setPhase(atteinteDe(distant))
      } else if (local && !recuperer(s.id)) {
        // Supprime sur un autre poste : la copie d'ici est ecartee.
        setBrouillon(depuisSession(s))
        setPhase(0)
      }
      synchro.current = true
    })
  }

  // L'etape la plus avancee deja atteinte : le fil d'etapes y mene
  // librement, dans les deux sens, sans repasser par « Suivant ».
  const atteinte = Math.max(phase, atteinteDe(brouillon))
  // Une etape passee n'est cochee que remplie : un ancien brouillon
  // aux objectifs vides ne doit pas les montrer faits.
  const coche = i => {
    if (i >= atteinte) return false
    const cle = PHASES[i].cle
    if (cle === 'resultats') return !!synthese.complet
    return etapeRemplie(cle, brouillon, session, synthese)
  }

  function aller(i) {
    const cible = Math.max(0, Math.min(i, PHASES.length - 1))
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
            {conflit && !lectureSeule && (
              <div className="cr-alerte" role="alert">
                <p className="cr-alerte-texte">
                  <strong>Ce compte rendu a été modifié ailleurs</strong>
                  {conflit.modifieLe && ` à ${new Date(conflit.modifieLe)
                    .toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ')}`}
                  {' '}— dans un autre onglet ou sur un autre poste. Ce qui est affiché ici est
                  une copie plus ancienne : rien ne s’enregistre tant que vous n’avez pas choisi.
                </p>
                <div className="cr-alerte-actions">
                  <button type="button" className="cr-btn cr-btn--primary"
                    onClick={reprendreLaPlusRecente}>
                    Reprendre la version la plus récente
                  </button>
                  <button type="button" className="cr-btn cr-btn--ghost"
                    onClick={garderCetteVersion}>
                    Garder celle de cet onglet
                  </button>
                </div>
              </div>
            )}
            {lecteur && (
              <div className="cr-alerte cr-alerte--info" role="status">
                <p className="cr-alerte-texte">
                  <strong>Consultation :</strong> vous lisez ce compte rendu sans pouvoir le modifier.
                  {' '}L’aperçu et le téléchargement du PowerPoint restent disponibles.
                </p>
              </div>
            )}
            {partage && verrou?.mode === 'lecture' && (
              <div className="cr-alerte cr-alerte--info" role="status">
                <p className="cr-alerte-texte">
                  En cours de modification par <strong>{verrou.detenteurNom || 'un autre formateur'}</strong>
                  {verrou.prisLe && !Number.isNaN(new Date(verrou.prisLe).getTime())
                    && ` depuis ${heure(new Date(verrou.prisLe))}`}
                  {' '}— vous le consultez en lecture seule.
                </p>
              </div>
            )}
            {partage && verrou?.mode === 'libre' && (
              <div className="cr-alerte cr-alerte--info" role="status">
                <p className="cr-alerte-texte">Personne ne modifie ce compte rendu.</p>
                <div className="cr-alerte-actions">
                  <button type="button" className="cr-btn cr-btn--primary" onClick={modifier} disabled={prise}>
                    Modifier
                  </button>
                </div>
              </div>
            )}
            {partage && verrou?.mode === 'perime' && (
              <div className="cr-alerte" role="alert">
                <p className="cr-alerte-texte">
                  {!verrou.distant ? (
                    <>
                      <strong>Le service ne répond pas pour le moment :</strong>
                      {' '}ce compte rendu est en lecture seule. Votre saisie est gardée sur ce poste ;
                      {' '}elle sera proposée au retour du service.
                    </>
                  ) : verrou.ailleurs ? (
                    <>
                      <strong>Ce compte rendu a été modifié ailleurs pendant votre absence :</strong>
                      {' '}voici sa dernière version, en lecture seule. Votre saisie est gardée sur ce poste.
                    </>
                  ) : (
                    <>
                      <strong>{verrou.detenteurNom || 'Un collègue'} a pris la main pendant votre absence :</strong>
                      {' '}ce compte rendu est en lecture seule. Votre saisie est gardée sur ce poste.
                    </>
                  )}
                </p>
                <div className="cr-alerte-actions">
                  {verrou.copie && (
                    <button type="button" className="cr-btn cr-btn--ghost"
                      onClick={() => telechargerCopie(verrou.copie, `compte-rendu-${idCourant}.json`)}>
                      Télécharger ma copie
                    </button>
                  )}
                  <button type="button" className="cr-btn cr-btn--primary" onClick={modifier} disabled={prise}>
                    Modifier
                  </button>
                </div>
              </div>
            )}
            {partage && verrou?.mode !== 'perime' && (verrou?.mode === 'horsLigne' || !connecte) && (
              <div className="cr-alerte" role="alert">
                <p className="cr-alerte-texte">
                  {lectureSeule
                    ? 'Connexion perdue : vous consultez la dernière version reçue, en lecture seule.'
                    : 'Connexion perdue : votre saisie est gardée sur ce poste.'}
                </p>
              </div>
            )}
            {adoption && (
              <div className="cr-alerte cr-alerte--info" role="status">
                <p className="cr-alerte-texte">
                  <strong>Un compte rendu existait déjà pour cette session.</strong>
                  {' '}Vous travaillez maintenant sur celui-ci ; votre saisie est gardée sur ce poste.
                </p>
                <div className="cr-alerte-actions">
                  {adoption.copie && (
                    <button type="button" className="cr-btn cr-btn--ghost"
                      onClick={() => telechargerCopie(adoption.copie, `compte-rendu-${idCourant}.json`)}>
                      Télécharger ma copie
                    </button>
                  )}
                  <button type="button" className="cr-btn cr-btn--ghost" onClick={() => setAdoption(null)}>
                    Fermer
                  </button>
                </div>
              </div>
            )}
            {refus && (
              <div className="cr-alerte" role="alert">
                <p className="cr-alerte-texte">
                  <strong>Ce compte rendu n’est pas enregistré sur le serveur.</strong> {refus}
                </p>
              </div>
            )}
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
            {erreurOuverture && (
              <div className="cr-alerte" role="alert">
                <p className="cr-alerte-texte">{erreurOuverture}</p>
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
