import { useEffect, useMemo, useRef, useState } from 'react'

import {
  adresseJustificatif, changementsCorrection, correctionValide, corrigerAppel,
  deposerJustificatif, enregistrerAppel, ETATS_APPEL, garderSaisie, jourLong,
  LIBELLE_STATUT, libelleHistorique, lireAppel, lireSaisie, oublierSaisie, peutJustifier,
  retirerJustificatif, saisieUtile, STATUTS, tousPresents, validerAppel, vueAppel,
} from '../../utils/appelQuotidien'
import '../../styles/appel.css'

const heure = iso => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })

/**
 * L'appel d'un jour d'une session : un statut par stagiaire (quatre grands
 * boutons). « Enregistrer » envoie les choix, « Valider l'appel » les envoie
 * et fige le jour. Les choix pas encore partis restent sur l'appareil
 * (reseau coupe, page rechargee). Le serveur decide seul des droits et du
 * jour : l'ecran relaie ses refus. Un appel valide se corrige (« Corriger
 * l'appel » : statuts + motif) ; un retard ou une absence reçoit un
 * justificatif photographie ; l'historique se deplie sous la liste.
 *
 * Monte par la page `AppelQuotidien` (barre d'actions fixee en bas de
 * l'ecran) et par l'etape « Journees » du compte rendu (`integre` : la
 * barre suit la liste). `onEnregistre` est appele apres chaque envoi
 * accepte, et apres un refus qui renvoie l'appel du serveur (valide entre-temps
 * par exemple), pour que le parent relise ce qui en depend.
 */
export default function AppelDuJour({ session, jour, onEnregistre, integre = false }) {
  const [appel, setAppel] = useState()
  const [saisie, setSaisie] = useState({})
  const [message, setMessage] = useState(null)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState(null)
  const [edition, setEdition] = useState(false)
  const [correction, setCorrection] = useState({})
  const [motif, setMotif] = useState('')
  const [justifEnCours, setJustifEnCours] = useState(null)

  // Jour affiche : une reponse arrivee apres un changement de jour est ignoree.
  // La generation change a chaque chargement : un aller-retour vers le meme jour ne la reprend pas.
  const courant = useRef('')
  courant.current = `${session}/${jour}`
  const generation = useRef(0)
  const surCeJour = () => {
    const cle = courant.current
    const g = generation.current
    return () => courant.current === cle && generation.current === g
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
    lireAppel(session, jour)
      .then(a => {
        if (!actif) return
        setAppel(a)
        if (a.etat === 'valide' || !a.peutFaire) {
          oublierSaisie(session, jour)
          setSaisie({})
          return
        }
        const retrouvee = saisieUtile(a, lireSaisie(session, jour))
        setSaisie(retrouvee)
        if (Object.keys(retrouvee).length) {
          setMessage({ ton: 'info', texte: 'Des choix non envoyés ont été retrouvés sur cet appareil : enregistrez-les.' })
        }
      })
      .catch(e => { if (actif) setErreur(e.message) })
    return () => { actif = false }
  }, [session, jour])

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

  const changerSaisie = suite => {
    setSaisie(suite)
    garderSaisie(session, jour, suite)
  }

  const choisir = (id, statut) => {
    if (envoi) return
    if (edition) setCorrection({ ...correction, [id]: statut })
    else if (!lecture) changerSaisie({ ...saisie, [id]: statut })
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

  const retirerJustif = async (id, nom) => {
    if (!window.confirm(`Retirer le justificatif de ${nom} ?`)) return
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

  // Envoie les choix en attente ; rend l'appel du serveur.
  const envoyer = async ici => {
    if (!nbEnAttente) return appel
    const a = await enregistrerAppel(session, jour, appel.revision, enAttente)
    oublierSaisie(session, jour)
    if (ici()) {
      setAppel(a)
      setSaisie({})
    }
    return a
  }

  const enregistrer = async () => {
    setEnvoi(true)
    const ici = surCeJour()
    try {
      await envoyer(ici)
      prevenir()
      if (ici()) setMessage({ ton: 'ok', texte: 'Appel enregistré.' })
    } catch (e) {
      refus(e, ici)
    } finally {
      setEnvoi(false)
    }
  }

  // Retour du reseau : les choix restes sur l'appareil partent d'eux-memes
  // (jamais la validation, qui reste un geste du formateur).
  const relance = useRef(null)
  relance.current = nbEnAttente && !envoi && !lecture && !edition ? enregistrer : null
  useEffect(() => {
    const auRetour = () => relance.current?.()
    window.addEventListener('online', auRetour)
    return () => window.removeEventListener('online', auRetour)
  }, [])

  const valider = async () => {
    if (!window.confirm(`Valider l’appel du ${jourLong(jour)} ? Il ne pourra plus être modifié.`)) return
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

  if (!jour) return null
  if (erreur) return <p className="cr-appel-message cr-appel-message--erreur" role="alert">{erreur}</p>

  const etat = ETATS_APPEL[appel?.etat] || ETATS_APPEL.a_faire

  return (
    <>
      <div className={`cr-panel cr-appel-panneau${integre ? ' cr-appel-panneau--integre' : ''}`}>
        <div className="cr-appel-tete">
          {integre
            ? <h4 className="cr-panel-title">{jourLong(jour)}</h4>
            : <h2 className="cr-panel-title">{jourLong(jour)}</h2>}
          <span className={`portal-status-chip ${etat.chip}`}>{etat.libelle}</span>
        </div>
        {appel && (
          <p className="cr-panel-hint">
            {valide ? `Validé par ${appel.validePar || '—'} le ${heure(appel.valideLe)}.`
              : !appel.peutFaire ? 'Lecture seule : l’appel est fait par les formateurs de la session.'
              : appel.aVenir ? 'Jour à venir : l’appel peut être préparé ; il se valide le jour même.'
              : appel.modifieLe ? `Enregistré par ${appel.modifiePar || '—'} le ${heure(appel.modifieLe)}.`
              : 'Choisissez un statut pour chaque stagiaire.'}
          </p>
        )}

        {message && (
          <p className={`cr-appel-message cr-appel-message--${message.ton}`}
            role={message.ton === 'erreur' ? 'alert' : 'status'}>{message.texte}</p>
        )}

        {!appel && <p className="cr-panel-hint">Chargement…</p>}
        {appel && vue.inscrits.length === 0 && <p className="cr-panel-hint">Aucun stagiaire inscrit.</p>}

        {appel && !lecture && vue.restants > 0 && (
          <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit cr-appel-tous"
            disabled={envoi} onClick={() => changerSaisie(tousPresents(appel, enAttente))}>
            Marquer les {vue.restants} restants présents
          </button>
        )}

        {appel && (
          <ul className="cr-appel-liste">
            {vue.inscrits.map(i => {
              const nom = `${i.nom} ${i.prenom}`.trim()
              const justif = enregistres[i.id]?.justificatif || null
              // Un changement de statut pas encore enregistre masque « Joindre » : le serveur juge le statut enregistre.
              const justifiable = !edition && !i.modifie && peutJustifier(enregistres[i.id]?.statut)
              const occupe = justifEnCours === i.id
              const changee = edition ? lignesChangees.has(i.id) : i.modifie
              return (
                <li key={i.id} className={`cr-appel-ligne${changee ? ' cr-appel-ligne--modifiee' : ''}`}>
                  <div className="cr-appel-nom">
                    <strong>{nom}</strong>
                    {i.pays && <small>{i.pays}</small>}
                  </div>
                  {choixOuverts ? (
                    <div className="cr-appel-choix" role="radiogroup" aria-label={`Statut de ${nom}`}>
                      {STATUTS.map(s => (
                        <button key={s.cle} type="button" role="radio"
                          aria-checked={i.statut === s.cle}
                          className={`cr-appel-bouton cr-appel-bouton--${s.cle}`}
                          disabled={envoi}
                          onClick={() => choisir(i.id, s.cle)}>
                          {s.libelle}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span className={`cr-appel-statut cr-appel-statut--${i.statut || 'vide'}`}>
                      {LIBELLE_STATUT[i.statut] || '—'}
                    </span>
                  )}
                  {justifiable && (justif || appel.peutFaire) && (
                    <div className="cr-appel-justif">
                      {justif ? (
                        <>
                          <a className="cr-appel-justif-lien" target="_blank" rel="noreferrer"
                            href={adresseJustificatif(session, jour, i.id, justif.le)}>
                            Voir le justificatif
                          </a>
                          <small>déposé par {justif.par || '—'} le {heure(justif.le)}</small>
                        </>
                      ) : (
                        <small>Aucun justificatif</small>
                      )}
                      {appel.peutFaire && (
                        <span className="cr-appel-justif-actions">
                          <label className={`cr-btn cr-btn--ghost cr-btn--petit${occupe ? ' cr-btn--inactif' : ''}`}>
                            {occupe ? 'Envoi…' : justif ? 'Remplacer' : 'Joindre un justificatif'}
                            <input type="file" accept="image/*" className="cr-appel-fichier"
                              disabled={occupe || envoi}
                              aria-label={`${justif ? 'Remplacer' : 'Joindre'} le justificatif de ${nom}`}
                              onChange={e => {
                                const f = e.target.files?.[0]
                                e.target.value = ''
                                justifier(i.id, f)
                              }} />
                          </label>
                          {justif && (
                            <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit"
                              disabled={occupe || envoi} onClick={() => retirerJustif(i.id, nom)}>
                              Retirer
                            </button>
                          )}
                        </span>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}

        {appel && peutCorriger && !edition && (
          <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit cr-appel-corriger"
            disabled={envoi} onClick={ouvrirCorrection}>
            Corriger l’appel
          </button>
        )}

        {appel && edition && (
          <div className="cr-appel-correction">
            <label htmlFor="cr-appel-motif"><strong>Motif de la correction</strong></label>
            <textarea id="cr-appel-motif" rows={2} maxLength={500} value={motif}
              placeholder="Pourquoi corriger cet appel ? (obligatoire)"
              onChange={e => setMotif(e.target.value)} />
            <small>
              {changements.length
                ? `${changements.length} statut${changements.length > 1 ? 's' : ''} modifié${changements.length > 1 ? 's' : ''}.`
                : 'Choisissez le nouveau statut des stagiaires concernés.'}
            </small>
            <div className="cr-appel-actions">
              <button type="button" className="cr-btn cr-btn--ghost" disabled={envoi} onClick={fermerCorrection}>
                Annuler
              </button>
              <button type="button" className="cr-btn cr-btn--primary"
                disabled={envoi || !correctionValide(changements, motif)} onClick={enregistrerCorrection}>
                Enregistrer la correction
              </button>
            </div>
          </div>
        )}

        {appel?.historique?.length > 0 && (
          <details className="cr-appel-historique">
            <summary>Historique ({appel.historique.length})</summary>
            <ul>
              {appel.historique.map((h, n) => (
                <li key={`${h.le}-${n}`}>
                  <span>{libelleHistorique(h)}</span>
                  <small>{h.auteur || '—'} · {heure(h.le)}</small>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      {appel && !lecture && (
        <div className={`cr-appel-barre${integre ? ' cr-appel-barre--integree' : ''}`}>
          <div className={`${integre ? '' : 'container '}cr-appel-barre-int`}>
            <p className="cr-appel-compteur" aria-live="polite">
              {vue.restants ? `${vue.restants} sans statut` : 'Tous renseignés'}
              {nbEnAttente > 0 && <small> · {nbEnAttente} non envoyé{nbEnAttente > 1 ? 's' : ''}</small>}
            </p>
            <div className="cr-appel-actions">
              <button type="button" className="cr-btn cr-btn--ghost"
                disabled={envoi || !nbEnAttente} onClick={enregistrer}>
                Enregistrer
              </button>
              <button type="button" className="cr-btn cr-btn--primary"
                disabled={envoi || vue.restants > 0 || appel.aVenir || !vue.inscrits.length}
                onClick={valider}>
                Valider l’appel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
