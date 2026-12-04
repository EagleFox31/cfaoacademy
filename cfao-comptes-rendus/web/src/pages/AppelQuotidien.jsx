import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import AppelDuJour from '../components/compte-rendu/AppelDuJour'
import { chargerSession } from '../data/sessionsReferentiel'
import useEnHautDePage from '../hooks/useEnHautDePage'
import useSiteEffects from '../hooks/useSiteEffects'
import { aujourdhuiIso, jourCourt, jourParDefaut, libelleEtatJour, lireJours } from '../utils/appelQuotidien'
import '../styles/compte-rendu.css'
import '../styles/appel.css'

/**
 * L'appel quotidien d'une session, pense pour le telephone du formateur.
 *
 * `/portail/appel/:session/:jour?` : les jours de la session en puces, puis
 * l'appel du jour choisi (`AppelDuJour`, le meme que dans l'etape
 * « Journees » du compte rendu).
 */
export default function AppelQuotidien() {
  useEnHautDePage('Appel')
  useSiteEffects()
  const { session, jour: jourDemande } = useParams()
  const naviguer = useNavigate()
  const [infos, setInfos] = useState(null)
  const [jours, setJours] = useState()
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

  const titre = infos?.moduleFormation || 'Appel de la session'

  return (
    <main className="portal-page cr-assistant cr-appel">
      <header className="cr-home-header cr-home-header--slim">
        <div className="container cr-entete-assistant">
          <button type="button" className="cr-retour" onClick={() => naviguer('/')}>← Tous les comptes rendus</button>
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
                  <small>{libelleEtatJour(j, aujourdhuiIso())}</small>
                </button>
              ))}
            </nav>
          )}
          {jours?.length === 0 && <p className="cr-panel-hint">Cette session n’a aucun jour d’appel.</p>}

          {jour && !erreurPage && <AppelDuJour session={session} jour={jour} onEnregistre={rafraichirJours} />}
        </div>
      </section>
    </main>
  )
}
