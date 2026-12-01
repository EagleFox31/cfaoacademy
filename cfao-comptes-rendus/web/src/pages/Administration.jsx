import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import useEnHautDePage from '../hooks/useEnHautDePage'
import useSiteEffects from '../hooks/useSiteEffects'
import { useAuth } from '../lib/auth'
import { administre, rolesDe } from '../utils/roles'
import {
  ETATS_SESSION, TAILLE_MAX, chiffresRapport, importerReferentiel, libelleAnomalie, rienAChanger,
} from '../utils/importReferentiel'
import '../styles/compte-rendu.css'

const jour = iso => new Date(iso).toLocaleDateString('fr-FR')

/**
 * L'administration du module (D3) : `/portail/administration`, ouverte
 * depuis le menu du compte à l'administrateur du référentiel et au
 * superadmin. Le service décide seul de chaque action (Cerbos) ; un refus
 * affiche l'accès réservé.
 *
 * Import du référentiel : le fichier choisi passe d'abord en essai à blanc
 * (rapport, rien n'est écrit), puis « Appliquer » renvoie le même fichier.
 */
export default function Administration() {
  useEnHautDePage('Administration')
  useSiteEffects()
  const naviguer = useNavigate()
  const { user } = useAuth()

  return (
    <main className="portal-page cr-assistant">
      <header className="cr-home-header cr-home-header--slim">
        <div className="container cr-entete-assistant">
          <button type="button" className="cr-retour" onClick={() => naviguer('/')}>
            ← Accueil
          </button>
          <h1 className="cr-home-title cr-home-title--sm">Administration</h1>
        </div>
      </header>

      <section className="cr-etape">
        <div className="container cr-admin">
          {administre(user) ? (
            <>
              <ImportReferentiel />
              {rolesDe(user).includes('superadmin') && (
                <div className="cr-panel">
                  <div className="cr-panel-head">
                    <h2 className="cr-panel-title">Journal des erreurs</h2>
                    <p className="cr-panel-hint">Les erreurs du service des comptes rendus et de ses pages.</p>
                  </div>
                  <Link to="/portail/journal-erreurs" className="cr-btn cr-btn--ghost cr-btn--petit">
                    Ouvrir le journal
                  </Link>
                </div>
              )}
            </>
          ) : (
            <div className="cr-panel"><p className="cr-panel-hint">Accès réservé à l’administration.</p></div>
          )}
        </div>
      </section>
    </main>
  )
}

export function ImportReferentiel() {
  const champ = useRef(null)
  const [fichier, setFichier] = useState(null)
  const [rapport, setRapport] = useState(null)
  const [enCours, setEnCours] = useState(false)
  const [probleme, setProbleme] = useState('')
  const [refuse, setRefuse] = useState(false)

  const choisir = e => {
    const f = e.target.files?.[0] || null
    const tropGros = Boolean(f && f.size > TAILLE_MAX)
    setRapport(null)
    setProbleme(tropGros ? 'Fichier trop volumineux (10 Mo au plus).' : '')
    setFichier(tropGros ? null : f)
  }

  const envoyer = async appliquer => {
    if (!fichier) return
    if (appliquer && !window.confirm(
      'Appliquer l’import ? Les sessions, formations et stagiaires du rapport seront enregistrés ; '
      + 'une correction faite à la main sur ces sessions sera remplacée par le référentiel.')) return
    setEnCours(true)
    setProbleme('')
    try {
      const r = await importerReferentiel(fichier, { appliquer })
      if (r === null) setRefuse(true)
      else setRapport(r)
    } catch (e) {
      setProbleme(e.message)
    } finally {
      setEnCours(false)
    }
  }

  const recommencer = () => {
    setFichier(null)
    setRapport(null)
    if (champ.current) champ.current.value = ''
  }

  if (refuse) {
    return <div className="cr-panel"><p className="cr-panel-hint">Import du référentiel réservé à l’administration.</p></div>
  }

  const applique = rapport?.etat === 'applique'
  return (
    <div className="cr-panel">
      <div className="cr-panel-head">
        <h2 className="cr-panel-title">Référentiel des formations</h2>
        <p className="cr-panel-hint">
          Importez le fichier Excel des participants. L’essai à blanc montre ce qui changerait :
          rien n’est enregistré avant « Appliquer ». Au réimport, le référentiel remplace une correction faite à la main.
        </p>
      </div>

      <div className="cr-admin-import">
        <label className="cr-admin-fichier">
          <span>Fichier Excel (.xlsx, 10 Mo au plus)</span>
          <input ref={champ} type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={choisir} disabled={enCours} />
        </label>
        <button type="button" className="cr-btn cr-btn--primary cr-btn--petit"
          disabled={!fichier || enCours || applique} onClick={() => envoyer(false)}>
          {enCours && !rapport ? <><span className="cr-btn-roue" aria-hidden="true" />Analyse…</> : 'Essai à blanc'}
        </button>
      </div>
      {probleme && <p className="cr-admin-alerte" role="alert">{probleme}</p>}

      {rapport && (
        <div className="cr-admin-rapport" aria-live="polite">
          <h3 className="cr-admin-rapport-titre">
            {applique ? 'Import appliqué' : 'Essai à blanc : rien n’a encore été enregistré'}
            {rapport.fichier && <span className="cr-admin-rapport-fichier"> — {rapport.fichier}</span>}
          </h3>
          <dl className="cr-admin-chiffres">
            {chiffresRapport(rapport).map(([libelle, valeur]) => (
              <div key={libelle} className={valeur ? '' : 'cr-admin-chiffre--nul'}>
                <dt>{libelle}</dt><dd>{valeur}</dd>
              </div>
            ))}
          </dl>

          {rapport.animateurs_non_rattaches?.length > 0 && (
            <p className="cr-panel-hint">
              Animateurs sans compte : {rapport.animateurs_non_rattaches.join(', ')}.
              Leurs sessions s’importent sans ce formateur rattaché.
            </p>
          )}

          {rapport.anomalies?.length > 0 && (
            <details className="cr-admin-detail" open>
              <summary>{rapport.anomalies.length} point{rapport.anomalies.length > 1 ? 's' : ''} à vérifier</summary>
              <table className="cr-journal">
                <thead><tr><th>Type</th><th>Session</th><th>Message</th></tr></thead>
                <tbody>
                  {rapport.anomalies.map((a, i) => (
                    <tr key={i}><td>{libelleAnomalie(a.type)}</td><td>{a.session || '—'}</td><td>{a.message}</td></tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}

          {rapport.sessions?.length > 0 && (
            <details className="cr-admin-detail">
              <summary>Détail des {rapport.sessions.length} sessions</summary>
              <table className="cr-journal">
                <thead>
                  <tr><th>N°</th><th>Référence</th><th>Dates</th><th>Jours</th><th>Stagiaires</th><th>État</th></tr>
                </thead>
                <tbody>
                  {rapport.sessions.map(s => (
                    <tr key={s.numero}>
                      <td>{s.numero}</td><td>{s.reference || '—'}</td>
                      <td>{jour(s.debut)} → {jour(s.fin)}</td><td>{s.jours}</td><td>{s.stagiaires}</td>
                      <td>{ETATS_SESSION[s.etat] || s.etat}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}

          <div className="cr-admin-actions">
            {applique ? (
              <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit" onClick={recommencer}>
                Importer un autre fichier
              </button>
            ) : rienAChanger(rapport) ? (
              <p className="cr-panel-hint">Rien à appliquer : le référentiel est déjà à jour.</p>
            ) : (
              <button type="button" className="cr-btn cr-btn--primary cr-btn--petit" disabled={enCours}
                onClick={() => envoyer(true)}>
                {enCours ? <><span className="cr-btn-roue" aria-hidden="true" />Application…</> : 'Appliquer l’import'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
