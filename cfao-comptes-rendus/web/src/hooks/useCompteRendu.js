import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { chargerSession, sessionConnue, trouverSession } from '../data/sessionsReferentiel'
import { dejaAffiche } from '../utils/ouvertureCompteRendu'
import { syntheseGroupe, seuilDe, baremesDe } from '../utils/baremeCfao'
import { estCertification, syntheseCertification } from '../utils/certification'
import {
  adopter, adopterAdoption, enConsultation, enregistrer, garder, inchangeDepuis, recuperer, recupererDuServeur,
  surveillerAdoption, surveillerConnexion, surveiller, surveillerRefus, surveillerReprise, surveillerVerrou,
} from '../utils/brouillonsCompteRendu'
import {
  noterSaisie, prendre, repriseEnCours, reprendreMaintenant, suivreVerrou,
} from '../utils/verrouCompteRendu'
import {
  brouillonVide, depuisSession, estSessionReferentiel, identiteVerrouillee, sessionDepuisBrouillon,
} from '../utils/brouillonSession'
import { enLectureSeule } from '../components/compte-rendu/lectureSeule'
import { lecteurSeulement } from '../utils/roles'
import { alignerSurAppel } from '../utils/assiduite'
import { ETAPES, atteinteDe, avecEtape, etapeDe } from '../utils/etapesCompteRendu'

const SANS_LISTE = { sessions: [], recharger: () => {} }

/**
 * Un compte rendu ouvert : son brouillon et tout ce qui le garde juste.
 *
 * Partage par l'assistant et les pages du module, pour qu'une saisie faite
 * d'un cote se relise de l'autre : lecture de la version du serveur avant
 * tout enregistrement, enregistrement differe et au depart de la page,
 * conflit avec un autre onglet, verrou d'un compte rendu partage, adoption,
 * refus du service, connexion, session du referentiel et synthese des notes.
 *
 * `sessionDemandee` : l'identifiant du compte rendu (null : rien d'ouvert).
 * `etapeDemandee` : 1 a 5, l'etape a ouvrir, sans depasser la plus avancee
 * deja atteinte (l'assistant va ensuite jusqu'a la derniere disponible,
 * `useEtapesCompteRendu`, une fois la session lue). `liste` : les sessions deja chargees par l'appelant.
 * `consultation` : la page ne fait que montrer le compte rendu (page du
 * compte rendu) : ni verrou pris, ni enregistrement, la version du serveur
 * se relit au fil de l'eau. L'ouvrir ne le commence donc pas.
 */
export default function useCompteRendu({
  sessionDemandee, user, etapeDemandee = null, liste = SANS_LISTE, consultation = false,
}) {
  const { sessions } = liste
  const [brouillon, setBrouillon] = useState(() => {
    if (sessionDemandee) {
      const repris = recuperer(sessionDemandee)
      if (repris) return repris
    }
    return brouillonVide()
  })
  const ouverture = b => (etapeDemandee >= 1 && etapeDemandee <= ETAPES.length
    ? Math.min(etapeDemandee - 1, atteinteDe(b)) : null)
  const [phase, setPhase] = useState(() => ouverture(brouillon) ?? etapeDe(brouillon))

  // Le brouillon a peut-etre avance sur un autre poste : on demande au
  // serveur sa version avant tout enregistrement — sinon la copie de ce
  // navigateur, re-enregistree a l'ouverture, passerait pour la derniere.
  const [erreurOuverture, setErreurOuverture] = useState(null)
  const synchro = useRef(!sessionDemandee)
  // Vrai quand la version du serveur a ete lue (ou qu'il n'y avait rien a lire).
  const [ouvert, setOuvert] = useState(!sessionDemandee)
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
  const lecteur = consultation || lecteurSeulement(user)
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
    // Rien d'ouvert encore (consultation avant lecture du serveur) : rien a relire.
    if (!idCourant) return undefined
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
  // Deja lue pendant la visite : la page la montre en attendant la relecture.
  const apiLue = sessionApi?.id === brouillon.sessionId ? sessionApi : sessionConnue(brouillon.sessionId)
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
    || apiLue?.id === brouillon.sessionId
  const session = useMemo(() => {
    if (brouillon.manuel) return sessionDepuisBrouillon(brouillon)
    const connue = sessions.find(s => s.id === brouillon.sessionId)
      || (apiLue?.id === brouillon.sessionId ? apiLue : null)
    return lieeAuReferentiel ? sessionDepuisBrouillon(brouillon, connue) : connue || null
  }, [brouillon, sessions, apiLue, lieeAuReferentiel])

  // L'appel fait foi pour la presence : un brouillon ouvert (local ou serveur) se cale
  // sur les appels valides plus recents que lui (marqueur `maj`) ; jamais de retour
  // en arriere, donc rejouable a chaque changement sans boucle d'enregistrement.
  const participantsSession = useMemo(() => {
    if (brouillon.manuel || !lieeAuReferentiel) return null
    const connue = sessions.find(s => s.id === brouillon.sessionId)
      || (apiLue?.id === brouillon.sessionId ? apiLue : null)
    return connue?.participants || null
  }, [brouillon.manuel, brouillon.sessionId, sessions, apiLue, lieeAuReferentiel])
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

  return {
    brouillon, setBrouillon, phase, setPhase, maj, sauver, idCourant,
    ouvert, erreurOuverture, enregistreA,
    conflit, reprendreLaPlusRecente, garderCetteVersion,
    refus, partage, verrou, lecteur, lectureSeule, enLecture, modifier, prise,
    adoption, setAdoption, connecte,
    session, sessionChargee, synthese, certification, apresAppel, reprendreOuCommencer,
  }
}
