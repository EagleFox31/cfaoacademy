import { useEffect, useMemo, useRef, useState } from 'react'
import {
  changementsCorrection, correctionValide, corrigerAppel, deposerJustificatif, DELAI_ENVOI_AUTO,
  enregistrerAppel, envoiAutoPossible, envoiImmediatPossible, garderSaisie, lireAppel, lireSaisie,
  messageApresEnvoiAuto, oublierSaisie, attendreEnvois, suivreEnvoi, ouvertureAppel, retirerJustificatif, saisieUtile, SUSPENSION, suspensionApresEchec,
  tousPresents, validerAppel, vueAppel,
} from '../utils/appelQuotidien'

/**
 * L'appel d'un jour d'une session, sans l'affichage : lecture, choix gardes
 * sur l'appareil, envoi automatique, validation, correction, justificatifs.
 * Partage par `AppelDuJour` (assistant) et le bloc d'appel de la page du jour.
 *
 * Envoi automatique (decision du 07/12) : les choix partent ~1 s apres le
 * dernier, sans bloquer la saisie ; un choix fait pendant l'envoi reste en
 * attente et part au tour suivant. Un refus ou un reseau coupe suspend
 * l'envoi automatique (`SUSPENSION`) : le message s'affiche, le formateur
 * reprend la main (nouveau choix ou « Enregistrer maintenant ») ; au retour
 * du reseau les choix partent. Au depart de la page (autre jour, onglet
 * ferme), les choix en attente partent sans attendre la minuterie ; si un
 * envoi est en cours, ceux faits entre-temps partent a sa reponse. Pendant
 * le depot d'un justificatif, ils restent sur l'appareil. Des choix
 * retrouves sur l'appareil a l'ouverture ne partent pas seuls : un collegue
 * a pu faire l'appel entre-temps. La validation reste un geste du formateur.
 *
 * `onEnregistre` : appele apres chaque envoi accepte, et apres un refus qui
 * renvoie l'appel du serveur, pour que le parent relise ce qui en depend.
 */
export default function useAppelDuJour({ session, jour, onEnregistre }) {
  const [appel, setAppel] = useState()
  const [saisie, setSaisie] = useState({})
  const [message, setMessage] = useState(null)
  const [envoi, setEnvoi] = useState(false)
  const [envoiAuto, setEnvoiAuto] = useState(false)
  // Envoi automatique retenu (confirmation ouverte : les choix partent avec la validation).
  const [pause, setPause] = useState(false)
  const [suspendu, setSuspendu] = useState(false)
  const [erreur, setErreur] = useState(null)
  const [edition, setEdition] = useState(false)
  const [correction, setCorrection] = useState({})
  const [motif, setMotif] = useState('')
  const [justifEnCours, setJustifEnCours] = useState(null)
  // Relecture forcee au retour depuis le cache arriere du navigateur.
  const [relu, setRelu] = useState(0)

  // Jour affiche : une reponse arrivee apres un changement de jour est ignoree.
  // La generation change a chaque chargement : un aller-retour vers le meme jour ne la reprend pas.
  const courant = useRef('')
  courant.current = `${session}/${jour}`
  const generation = useRef(0)
  // Faux apres le demontage : une reponse tardive ne touche plus que l'appareil.
  const monte = useRef(true)
  useEffect(() => {
    monte.current = true
    return () => { monte.current = false }
  }, [])
  const surCeJour = () => {
    const cle = courant.current
    const g = generation.current
    return () => monte.current && courant.current === cle && generation.current === g
  }
  const apres = useRef(onEnregistre)
  apres.current = onEnregistre
  const prevenir = () => apres.current?.()

  useEffect(() => {
    if (!jour) return undefined
    let actif = true
    generation.current += 1
    setAppel(undefined)
    setJustifEnCours(null)
    setMessage(null)
    setErreur(null)
    setEdition(false)
    setCorrection({})
    setMotif('')
    setSuspendu(false)
    // Un envoi parti au depart de ce jour (retour rapide) passe d'abord.
    attendreEnvois(session, jour)
      .then(() => lireAppel(session, jour))
      .then(a => {
        if (!actif) return
        setAppel(a)
        const o = ouvertureAppel(a, lireSaisie(session, jour))
        if (o.oublier) oublierSaisie(session, jour)
        setSaisie(o.saisie)
        setSuspendu(o.suspendu)
        setMessage(o.message)
      })
      .catch(e => { if (actif) setErreur(e.message) })
    return () => { actif = false }
  }, [session, jour, relu])

  const valide = appel?.etat === 'valide'
  // Lecture seule : appel valide, ou compte qui lit sans faire l'appel (lecteur, superadmin).
  const lecture = valide || appel?.peutFaire === false
  const enAttente = useMemo(() => saisieUtile(appel, saisie), [appel, saisie])
  const nbEnAttente = Object.keys(enAttente).length
  const vue = useMemo(
    () => vueAppel(appel, edition ? correction : enAttente), [appel, edition, correction, enAttente])
  // Les statuts de l'appel tel que le serveur le tient (un justificatif se rattache a celui-la).
  const enregistres = useMemo(
    () => Object.fromEntries((appel?.inscrits || []).map(i => [i.id, i])), [appel])
  const changements = useMemo(
    () => changementsCorrection(appel?.inscrits, correction), [appel, correction])
  const lignesChangees = useMemo(() => new Set(changements.map(c => c.id)), [changements])
  const peutCorriger = valide && appel?.peutFaire === true
  const choixOuverts = !lecture || edition

  // `suite` : la nouvelle saisie, ou une fonction de la saisie courante (un envoi peut la changer entre deux rendus).
  const changerSaisie = suite => setSaisie(s => {
    const n = typeof suite === 'function' ? suite(s) : suite
    garderSaisie(session, jour, n)
    return n
  })

  const choisir = (id, statut) => {
    if (envoi) return
    if (edition) setCorrection({ ...correction, [id]: statut })
    else if (!lecture) {
      setSuspendu(false)
      changerSaisie(s => ({ ...s, [id]: statut }))
    }
  }

  const marquerTousPresents = () => {
    if (envoi || lecture) return
    setSuspendu(false)
    changerSaisie(tousPresents(appel, enAttente))
  }

  const refus = (e, ici = () => true) => {
    if (e.appel) prevenir()
    if (!ici()) return
    if (e.appel) setAppel(e.appel)
    if (e.code === 'appel_valide') changerSaisie({})
    if (e.code === 'pas_valide') setEdition(false)
    setMessage({ ton: 'erreur', texte: e.message })
  }

  const ouvrirCorrection = () => {
    setCorrection({})
    setMotif('')
    setMessage(null)
    setEdition(true)
  }

  const fermerCorrection = () => {
    setEdition(false)
    setCorrection({})
    setMotif('')
  }

  const enregistrerCorrection = async () => {
    if (!correctionValide(changements, motif)) return
    setEnvoi(true)
    const ici = surCeJour()
    try {
      const statuts = Object.fromEntries(changements.map(c => [c.id, c.apres]))
      const a = await corrigerAppel(session, jour, appel.revision, statuts, motif.trim())
      prevenir()
      if (!ici()) return
      setAppel(a)
      fermerCorrection()
      setMessage({ ton: 'ok', texte: 'Correction enregistrée.' })
    } catch (e) {
      refus(e, ici)
    } finally {
      setEnvoi(false)
    }
  }

  const justifier = async (id, fichier) => {
    if (!fichier) return
    setJustifEnCours(id)
    setMessage(null)
    const ici = surCeJour()
    try {
      const a = await deposerJustificatif(session, jour, id, fichier)
      if (!ici()) return
      setAppel(a)
      setMessage({ ton: 'ok', texte: 'Justificatif enregistré.' })
    } catch (e) {
      refus(e, ici)
    } finally {
      if (ici()) setJustifEnCours(null)
    }
  }

  // Sans confirmation : l'ecran qui appelle la demande (dialogue ou `window.confirm`).
  const retirerJustif = async id => {
    setJustifEnCours(id)
    setMessage(null)
    const ici = surCeJour()
    try {
      const a = await retirerJustificatif(session, jour, id)
      if (!ici()) return
      setAppel(a)
      setMessage({ ton: 'ok', texte: 'Justificatif retiré.' })
    } catch (e) {
      refus(e, ici)
    } finally {
      if (ici()) setJustifEnCours(null)
    }
  }

  // Envoie les choix en attente ; rend l'appel du serveur. Les choix faits
  // pendant la requete restent en attente (sur l'ecran et sur l'appareil).
  const envoyer = async ici => {
    if (!nbEnAttente) return appel
    const a = await suivreEnvoi(session, jour, enregistrerAppel(session, jour, appel.revision, enAttente))
    if (ici()) {
      setAppel(a)
      changerSaisie(s => saisieUtile(a, s))
    } else if (!monte.current) {
      // Page quittee pendant l'envoi : les choix faits entre-temps partent avec la revision recue.
      const reste = saisieUtile(a, lireSaisie(session, jour))
      garderSaisie(session, jour, reste)
      if (Object.keys(reste).length) {
        suivreEnvoi(session, jour, enregistrerAppel(session, jour, a.revision, reste, { keepalive: true })
          .then(b => {
            garderSaisie(session, jour, saisieUtile(b, lireSaisie(session, jour)))
            prevenir()
          }))
          .catch(() => {})
      }
    } else {
      garderSaisie(session, jour, saisieUtile(a, lireSaisie(session, jour)))
    }
    return a
  }

  const enregistrer = async () => {
    setSuspendu(false)
    setEnvoi(true)
    const ici = surCeJour()
    try {
      await envoyer(ici)
      prevenir()
      if (ici()) setMessage({ ton: 'ok', texte: 'Appel enregistré.' })
    } catch (e) {
      if (ici()) setSuspendu(suspensionApresEchec(e))
      refus(e, ici)
    } finally {
      setEnvoi(false)
    }
  }

  // L'envoi automatique : sans message en cas de succes, la saisie reste libre.
  const enregistrerSeul = async () => {
    setEnvoiAuto(true)
    const ici = surCeJour()
    try {
      await envoyer(ici)
      prevenir()
      if (ici()) setMessage(messageApresEnvoiAuto)
    } catch (e) {
      if (ici()) setSuspendu(suspensionApresEchec(e))
      refus(e, ici)
    } finally {
      setEnvoiAuto(false)
    }
  }
  const auto = useRef(null)
  auto.current = enregistrerSeul
  const conditions = {
    enAttente: nbEnAttente, envoi: envoi || envoiAuto || pause, justif: justifEnCours !== null, lecture, edition, suspendu,
  }
  const autoPossible = envoiAutoPossible(conditions)
  useEffect(() => {
    if (!autoPossible) return undefined
    const minuterie = setTimeout(() => auto.current?.(), DELAI_ENVOI_AUTO)
    return () => clearTimeout(minuterie)
  }, [autoPossible, saisie])

  // Retour du reseau : les choix restes sur l'appareil partent d'eux-memes
  // (jamais la validation, qui reste un geste du formateur).
  const immediat = envoiImmediatPossible(conditions)
  const relance = useRef(null)
  // Apres une coupure, l'envoi annonce son succes ; sinon il reste discret (envoi automatique).
  relance.current = !immediat ? null : suspendu === SUSPENSION.reseau ? enregistrer : enregistrerSeul
  useEffect(() => {
    const auRetour = () => relance.current?.()
    window.addEventListener('online', auRetour)
    return () => window.removeEventListener('online', auRetour)
  }, [])

  // Depart de la page (autre jour, sommaire, onglet ferme) avant la fin de
  // la minuterie : les choix en attente partent aussitot. La reponse ne
  // touche que l'appareil (l'ecran n'est plus la) ; un echec les y laisse.
  const depart = useRef(null)
  depart.current = immediat && appel ? keepalive => {
    depart.current = null
    suivreEnvoi(session, jour, enregistrerAppel(session, jour, appel.revision, enAttente, { keepalive })
      .then(a => {
        garderSaisie(session, jour, saisieUtile(a, lireSaisie(session, jour)))
        prevenir()
      }))
      .catch(() => {})
  } : null
  useEffect(() => {
    const auDepart = () => depart.current?.(true)
    // Retour par le cache arriere : l'ecran restaure peut etre perime, on relit.
    const auRetourCache = e => { if (e.persisted) setRelu(r => r + 1) }
    window.addEventListener('pagehide', auDepart)
    window.addEventListener('pageshow', auRetourCache)
    return () => {
      window.removeEventListener('pagehide', auDepart)
      window.removeEventListener('pageshow', auRetourCache)
      depart.current?.(false)
    }
  }, [])

  // Sans confirmation, comme `retirerJustif` : l'ecran la demande (texte : `confirmationValider`).
  const valider = async () => {
    setEnvoi(true)
    const ici = surCeJour()
    try {
      let a
      try {
        a = await envoyer(ici)
      } catch (e) {
        refus(e, ici)
        return
      }
      try {
        const v = await validerAppel(session, jour, a.revision)
        if (ici()) {
          setAppel(v)
          setMessage({ ton: 'ok', texte: 'Appel validé.' })
        }
      } catch (e) {
        refus(e, ici)
        if (a !== appel && ici()) {
          setMessage({ ton: 'erreur', texte: `Choix enregistrés, mais l’appel n’est pas validé : ${e.message}` })
        }
      }
      prevenir()
    } finally {
      setEnvoi(false)
    }
  }

  return {
    appel, erreur, message, envoi, envoiAuto, suspendu,
    valide, lecture, edition, choixOuverts, peutCorriger,
    vue, enregistres, nbEnAttente, changements, lignesChangees, motif, justifEnCours,
    // Occupe : rien ne se valide ni ne s'enregistre a la main pendant un envoi.
    occupe: envoi || envoiAuto,
    peutValider: Boolean(appel) && !lecture && !envoi && !envoiAuto
      && vue.restants === 0 && !appel.aVenir && vue.inscrits.length > 0,
    choisir, marquerTousPresents, enregistrer, valider,
    ouvrirCorrection, fermerCorrection, setMotif, enregistrerCorrection,
    justifier, retirerJustif,
    // Apres un echec de lecture : « Reessayer ».
    relire: () => setRelu(r => r + 1),
    // Pendant une confirmation : pas d'envoi automatique concurrent.
    suspendreEnvoiAuto: setPause,
  }
}
