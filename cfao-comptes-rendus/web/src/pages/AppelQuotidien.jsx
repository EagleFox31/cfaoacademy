import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import { chargerSession } from '../data/sessionsReferentiel'
import useEnHautDePage from '../hooks/useEnHautDePage'
import useSiteEffects from '../hooks/useSiteEffects'
import {
  aujourdhuiIso, enregistrerAppel, garderSaisie, jourCourt, jourLong, jourParDefaut,
  LIBELLE_STATUT, lireAppel, lireJours, lireSaisie, oublierSaisie, saisieUtile, STATUTS,
  tousPresents, validerAppel, vueAppel,
} from '../utils/appelQuotidien'
import '../styles/compte-rendu.css'
import '../styles/appel.css'

const ETATS = {
  a_faire: { libelle: 'À faire', chip: 'todo' },
  en_cours: { libelle: 'En cours', chip: 'progress' },
  valide: { libelle: 'Validé', chip: 'done' },
}

const heure = iso => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })

/**
 * L'appel quotidien d'une session, pense pour le telephone du formateur.
 *
 * `/portail/appel/:session/:jour?` : les jours de la session en puces, puis
 * un statut par stagiaire (quatre grands boutons). « Enregistrer » envoie
 * les choix, « Valider l'appel » les envoie et fige le jour. Les choix pas
 * encore partis restent sur l'appareil (reseau coupe, page rechargee).
 * Le serveur decide seul des droits et du jour : l'ecran relaie ses refus.
 */
export default function AppelQuotidien() {
  useEnHautDePage('Appel')
  useSiteEffects()
  const { session, jour: jourDemande } = useParams()
  const naviguer = useNavigate()
  const [infos, setInfos] = useState(null)
  const [jours, setJours] = useState()
  const [appel, setAppel] = useState()
  const [saisie, setSaisie] = useState({})
  const [message, setMessage] = useState(null)
  const [envoi, setEnvoi] = useState(false)
  const [erreurPage, setErreurPage] = useState(null)

  const jour = jourDemande || jourParDefaut(jours, aujourdhuiIso())

  const rafraichirJours = useCallback(() => {
    lireJours(session).then(setJours).catch(() => {})
  }, [session])

  useEffect(() => {
    let actif = true
    setErreurPage(null)
    chargerSession(session).then(s => { if (actif) setInfos(s) }).catch(() => {})
    lireJours(session)
      .then(js => { if (actif) setJours(js) })
      .catch(e => { if (actif) setErreurPage(e.message) })
    return () => { actif = false }
  }, [session])

  useEffect(() => {
    if (!jour) return undefined
    let actif = true
    setAppel(undefined)
    setMessage(null)
    setErreurPage(null)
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
      .catch(e => { if (actif) setErreurPage(e.message) })
    return () => { actif = false }
  }, [session, jour])

  const valide = appel?.etat === 'valide'
  // Lecture seule : appel valide, ou compte qui lit sans faire l'appel (lecteur, superadmin).
  const lecture = valide || appel?.peutFaire === false
  const enAttente = useMemo(() => saisieUtile(appel, saisie), [appel, saisie])
  const nbEnAttente = Object.keys(enAttente).length
  const vue = useMemo(() => vueAppel(appel, enAttente), [appel, enAttente])

  const changerSaisie = suite => {
    setSaisie(suite)
    garderSaisie(session, jour, suite)
  }

  const choisir = (id, statut) => {
    if (lecture || envoi) return
    changerSaisie({ ...saisie, [id]: statut })
  }

  const refus = e => {
    if (e.appel) setAppel(e.appel)
    if (e.code === 'appel_valide') changerSaisie({})
    setMessage({ ton: 'erreur', texte: e.message })
  }

  // Envoie les choix en attente ; rend l'appel du serveur.
  const envoyer = async () => {
    if (!nbEnAttente) return appel
    const a = await enregistrerAppel(session, jour, appel.revision, enAttente)
    setAppel(a)
    changerSaisie({})
    return a
  }

  const enregistrer = async () => {
    setEnvoi(true)
    try {
      await envoyer()
      setMessage({ ton: 'ok', texte: 'Appel enregistré.' })
      rafraichirJours()
    } catch (e) {
      refus(e)
    } finally {
      setEnvoi(false)
    }
  }

  const valider = async () => {
    if (!window.confirm(`Valider l’appel du ${jourLong(jour)} ? Il ne pourra plus être modifié.`)) return
    setEnvoi(true)
    try {
      let a
      try {
        a = await envoyer()
      } catch (e) {
        refus(e)
        return
      }
      try {
        setAppel(await validerAppel(session, jour, a.revision))
        setMessage({ ton: 'ok', texte: 'Appel validé.' })
      } catch (e) {
        refus(e)
        if (a !== appel) {
          setMessage({ ton: 'erreur', texte: `Choix enregistrés, mais l’appel n’est pas validé : ${e.message}` })
        }
      }
      rafraichirJours()
    } finally {
      setEnvoi(false)
    }
  }

  const etat = ETATS[appel?.etat] || ETATS.a_faire
  const titre = infos?.moduleFormation || 'Appel de la session'

  return (
    <main className="portal-page cr-assistant cr-appel">
      <header className="cr-home-header cr-home-header--slim">
        <div className="container cr-entete-assistant">
          <button type="button" className="cr-retour" onClick={() => naviguer('/')}>← Accueil</button>
          <div>
            <h1 className="cr-home-title cr-home-title--sm">Appel</h1>
            <p className="cr-appel-session">{titre}{infos?.codeSession ? ` · ${infos.codeSession}` : ''}</p>
          </div>
        </div>
      </header>

      <section className="cr-etape">
        <div className="container cr-appel-corps">
          {erreurPage && <p className="cr-appel-message cr-appel-message--erreur" role="alert">{erreurPage}</p>}

          {jours?.length > 0 && (
            <nav className="cr-appel-jours" aria-label="Jours de la session">
              {jours.map(j => (
                <button key={j.jour} type="button"
                  className={`cr-appel-jour cr-appel-jour--${j.etat}`}
                  aria-current={j.jour === jour ? 'date' : undefined}
                  onClick={() => naviguer(`/portail/appel/${session}/${j.jour}`)}>
                  <span>{jourCourt(j.jour)}</span>
                  <small>{ETATS[j.etat]?.libelle}</small>
                </button>
              ))}
            </nav>
          )}
          {jours?.length === 0 && <p className="cr-panel-hint">Cette session n’a aucun jour d’appel.</p>}

          {jour && !erreurPage && (
            <div className="cr-panel cr-appel-panneau">
              <div className="cr-appel-tete">
                <h2 className="cr-panel-title">{jourLong(jour)}</h2>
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
                    return (
                      <li key={i.id} className={`cr-appel-ligne${i.modifie ? ' cr-appel-ligne--modifiee' : ''}`}>
                        <div className="cr-appel-nom">
                          <strong>{nom}</strong>
                          {i.pays && <small>{i.pays}</small>}
                        </div>
                        {lecture ? (
                          <span className={`cr-appel-statut cr-appel-statut--${i.statut || 'vide'}`}>
                            {LIBELLE_STATUT[i.statut] || '—'}
                          </span>
                        ) : (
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
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      </section>

      {appel && !lecture && (
        <div className="cr-appel-barre">
          <div className="container cr-appel-barre-int">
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
    </main>
  )
}
