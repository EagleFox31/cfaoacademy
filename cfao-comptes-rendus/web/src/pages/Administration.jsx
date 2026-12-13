import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import useEnHautDePage from '../hooks/useEnHautDePage'
import useSiteEffects from '../hooks/useSiteEffects'
import { useAuth } from '../lib/auth'
import { administre, corrigeSessions, estSuperadmin } from '../utils/roles'
import {
  ETATS_SESSION, TAILLE_MAX, chiffresRapport, importerReferentiel, libelleAnomalie, rienAChanger,
} from '../utils/importReferentiel'
import {
  deverrouiller, filtrer, issueRattachement, lireComptesRendus, lireHistoriqueAdmin, lireNonRattaches,
  texteHorsSession, texteSession, texteVerrou,
} from '../utils/comptesRendusAdmin'
import PanneauHistorique from '../components/compte-rendu/PanneauHistorique'
import ComptesLocaux from '../components/administration/ComptesLocaux'
import SessionsAdmin from '../components/administration/SessionsAdmin'
import Confirmer from '../components/cr/Confirmer'
import useConfirmation from '../hooks/useConfirmation'
import { confirmationDeverrouiller, confirmationImport, confirmationRattacher } from '../utils/textesConfirmation'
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
    <main className="portal-page cr-assistant cr-assistant--defile">
      <header className="cr-home-header cr-home-header--slim">
        <div className="container cr-entete-assistant">
          <button type="button" className="cr-retour" onClick={() => naviguer('/')}>
            ← Tous les comptes rendus
          </button>
          <h1 className="cr-home-title cr-home-title--sm">Administration</h1>
        </div>
      </header>

      <section className="cr-etape">
        <div className="container cr-admin">
          {administre(user) ? (
            <>
              <ImportReferentiel />
              <div className="cr-panel">
                <div className="cr-panel-head">
                  <h2 className="cr-panel-title">Journal des erreurs</h2>
                  <p className="cr-panel-hint">Les erreurs du service des comptes rendus et de ses pages.</p>
                </div>
                <Link to="/portail/journal-erreurs" className="cr-btn cr-btn--ghost cr-btn--petit">
                  Ouvrir le journal
                </Link>
              </div>
              <ComptesRendusPartages />
              <ComptesRendusHorsSession />
              {corrigeSessions(user) && <SessionsAdmin />}
              {estSuperadmin(user) && <ComptesLocaux user={user} />}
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
  const { confirmer, fenetre } = useConfirmation()

  const choisir = e => {
    const f = e.target.files?.[0] || null
    const tropGros = Boolean(f && f.size > TAILLE_MAX)
    setRapport(null)
    setProbleme(tropGros ? 'Fichier trop volumineux (10 Mo au plus).' : '')
    setFichier(tropGros ? null : f)
  }

  const envoyer = async appliquer => {
    if (!fichier) return
    if (appliquer && !await confirmer(confirmationImport())) return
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
      <Confirmer {...fenetre} />
    </div>
  )
}

const quand = iso => {
  const d = iso ? new Date(iso) : null
  return d && !Number.isNaN(d.getTime())
    ? d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : ''
}

/**
 * Les comptes rendus partagés (D3, choix A) : session, formateurs, verrou,
 * historique résumé. Jamais le contenu. « Déverrouiller » rend la main
 * quand un formateur a laissé son compte rendu ouvert.
 */
export function ComptesRendusPartages() {
  // `undefined` : chargement ; `null` : refusé ; `false` : erreur.
  const [liste, setListe] = useState(undefined)
  const [recherche, setRecherche] = useState('')
  const [historique, setHistorique] = useState(null)
  const [enCours, setEnCours] = useState('')
  const [message, setMessage] = useState('')
  const { confirmer, fenetre } = useConfirmation()

  const charger = useCallback(() => {
    lireComptesRendus().then(setListe).catch(() => setListe(false))
  }, [])
  useEffect(() => { charger() }, [charger])

  const liberer = async c => {
    const qui = c.verrou?.detenteurNom || 'le formateur'
    if (!await confirmer(confirmationDeverrouiller(c.session?.numero, qui))) return
    setEnCours(c.ident)
    setMessage('')
    try {
      await deverrouiller(c.ident)
      setMessage(`Compte rendu ${c.session?.numero || ''} déverrouillé.`)
      charger()
    } catch {
      setMessage('Le déverrouillage a échoué. Réessayez.')
    } finally {
      setEnCours('')
    }
  }

  if (liste === null) return null
  const visibles = Array.isArray(liste) ? filtrer(liste, recherche) : []
  const verrouilles = Array.isArray(liste) ? liste.filter(c => c.verrou && !c.verrou.libre).length : 0

  return (
    <div className="cr-panel">
      <div className="cr-panel-head">
        <h2 className="cr-panel-title">Comptes rendus partagés</h2>
        <p className="cr-panel-hint">
          Qui travaille sur quel compte rendu, et ce qui a été modifié. Le contenu reste réservé aux formateurs.
        </p>
      </div>

      {liste === undefined && <p className="cr-panel-hint" role="status">Chargement…</p>}
      {liste === false && (
        <div role="alert">
          <p className="cr-admin-alerte">La liste ne se charge pas.</p>
          <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit" onClick={charger}>Réessayer</button>
        </div>
      )}
      {Array.isArray(liste) && liste.length === 0 && (
        <p className="cr-panel-hint">Aucun compte rendu partagé pour l’instant.</p>
      )}
      {Array.isArray(liste) && liste.length > 0 && (
        <>
          <div className="cr-admin-cr-outils">
            <label className="cr-admin-fichier">
              Rechercher (session, formation, formateur)
              <input type="search" value={recherche} onChange={e => setRecherche(e.target.value)} />
            </label>
            <p className="cr-panel-hint">
              {liste.length} compte{liste.length > 1 ? 's' : ''} rendu{liste.length > 1 ? 's' : ''}
              {verrouilles ? ` · ${verrouilles} en cours de modification` : ''}
            </p>
          </div>
          <p className="cr-panel-hint" role="status" aria-live="polite">{message}</p>
          <div className="cr-table-wrap">
            <table className="cr-journal">
              <thead>
                <tr>
                  <th scope="col">Session</th>
                  <th scope="col">Formateurs</th>
                  <th scope="col">Dernière modification</th>
                  <th scope="col">En cours de modification par</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map(c => (
                  <tr key={c.ident}>
                    <td>{texteSession(c.session)}</td>
                    <td>{(c.formateurs || []).join(', ') || c.auteur}</td>
                    <td>{quand(c.modifieLe)}</td>
                    <td>{texteVerrou(c.verrou)}</td>
                    <td className="cr-admin-cr-actions">
                      <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit"
                        onClick={() => setHistorique(c.ident)}>
                        Historique
                      </button>
                      {c.verrou && !c.verrou.libre && (
                        <button type="button" className="cr-btn cr-btn--primary cr-btn--petit"
                          disabled={enCours === c.ident} onClick={() => liberer(c)}>
                          {enCours === c.ident ? 'Déverrouillage…' : 'Déverrouiller'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {visibles.length === 0 && (
                  <tr><td colSpan={5}>Aucun compte rendu ne correspond à la recherche.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
      {historique && (
        <PanneauHistorique id={historique} charger={lireHistoriqueAdmin} onFermer={() => setHistorique(null)} />
      )}
      <Confirmer {...fenetre} />
    </div>
  )
}

/**
 * Les comptes rendus hors session (anciennes saisies libres, décision du
 * 11/12) : le formateur ne fait plus que les lire ; l'administration les
 * rattache à une session, la proposée (même code, mêmes dates) ou celle dont
 * elle saisit le numéro. Absent quand il n'y en a aucun ou sans le droit.
 */
export function ComptesRendusHorsSession() {
  // `undefined` : chargement ; `null` : refusé ; `false` : erreur.
  const [liste, setListe] = useState(undefined)
  const [numeros, setNumeros] = useState({})
  const [enCours, setEnCours] = useState(null)
  const [message, setMessage] = useState('')
  const { confirmer, fenetre } = useConfirmation()

  const charger = useCallback(() => {
    lireNonRattaches().then(setListe).catch(() => setListe(false))
  }, [])
  useEffect(() => { charger() }, [charger])

  const lier = async (c, cible, libelle) => {
    if (!await confirmer(confirmationRattacher(c.intitule || c.code, libelle))) return
    setEnCours(c.brouillon)
    setMessage('')
    const issue = await issueRattachement(c.brouillon, cible)
    setMessage(issue.message)
    if (issue.ok) {
      setNumeros(n => ({ ...n, [c.brouillon]: '' }))
      charger()
    }
    setEnCours(null)
  }

  return (
    <>
      <TableauHorsSession liste={liste} numeros={numeros} enCours={enCours} message={message}
        charger={charger} lier={lier}
        saisir={(brouillon, valeur) => setNumeros(n => ({ ...n, [brouillon]: valeur }))} />
      <Confirmer {...fenetre} />
    </>
  )
}

/**
 * Le panneau lui-même, d'après l'état : `liste` vaut `undefined` (chargement),
 * `null` (refusé : rien ne s'affiche), `false` (erreur, avec « Réessayer »)
 * ou la liste (vide : rien ne s'affiche).
 */
export function TableauHorsSession({ liste, numeros, enCours, message, charger, lier, saisir }) {
  if (liste === null || (Array.isArray(liste) && liste.length === 0)) return null

  return (
    <div className="cr-panel">
      <div className="cr-panel-head">
        <h2 className="cr-panel-title">Comptes rendus non rattachés</h2>
        <p className="cr-panel-hint">
          Anciennes saisies libres, sans session : le formateur les consulte sans les modifier. Rattachez chacun à sa session.
        </p>
      </div>

      {liste === undefined && <p className="cr-panel-hint" role="status">Chargement…</p>}
      {liste === false && (
        <div role="alert">
          <p className="cr-admin-alerte">La liste ne se charge pas.</p>
          <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit" onClick={charger}>Réessayer</button>
        </div>
      )}
      {Array.isArray(liste) && (
        <>
          <p className="cr-panel-hint" role="status" aria-live="polite">{message}</p>
          <div className="cr-table-wrap">
            <table className="cr-journal">
              <thead>
                <tr>
                  <th scope="col">Compte rendu</th>
                  <th scope="col">Auteur</th>
                  <th scope="col">Dernière modification</th>
                  <th scope="col">Session</th>
                </tr>
              </thead>
              <tbody>
                {liste.map(c => {
                  const numero = (numeros[c.brouillon] || '').trim()
                  const occupe = enCours === c.brouillon
                  return (
                    <tr key={c.brouillon}>
                      <td>{texteHorsSession(c)}</td>
                      <td>{c.auteur}</td>
                      <td>{quand(c.modifieLe)}</td>
                      <td className="cr-admin-cr-actions">
                        {c.proposition ? (
                          <button type="button" className="cr-btn cr-btn--primary cr-btn--petit" disabled={occupe}
                            onClick={() => lier(c, { session: c.proposition.session }, c.proposition.numero)}>
                            {occupe ? 'Rattachement…' : `Rattacher à ${c.proposition.numero}`}
                          </button>
                        ) : (
                          <span className="cr-panel-hint">{c.motif}</span>
                        )}
                        <form className="cr-admin-rattacher" onSubmit={e => {
                          e.preventDefault()
                          if (numero) lier(c, { numero }, numero)
                        }}>
                          <label>
                            <span className="sr-only">Numéro de session pour {texteHorsSession(c)}</span>
                            <input type="text" placeholder="N° de session" value={numeros[c.brouillon] || ''}
                              onChange={e => saisir(c.brouillon, e.target.value)} />
                          </label>
                          <button type="submit" className="cr-btn cr-btn--ghost cr-btn--petit" disabled={occupe || !numero}>
                            Rattacher
                          </button>
                        </form>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
