import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import useEnHautDePage from '../hooks/useEnHautDePage'
import useSessionsFormateur from '../hooks/useSessionsFormateur'
import useTelechargementListe from '../hooks/useTelechargementListe'
import MenuExcel from '../components/compte-rendu/MenuExcel'
import CadreModule, { useHauteurSurRacine } from '../components/cr/CadreModule'
import BadgeStatut from '../components/cr/BadgeStatut'
import Onglets from '../components/cr/Onglets'
import { EtatErreur, EtatVide } from '../components/cr/Etats'
import { brouillonsEnregistres, dejaSynchronise, synchroniser } from '../utils/brouillonsCompteRendu'
import { aujourdhui } from '../utils/planningFormateur'
import { filtreFormateurVisible } from '../utils/filtresSessions'
import { lecteurSeulement, peutRediger } from '../utils/roles'
import {
  ETAPES_TOTAL, FILTRES_VIDES, PAR_PAGE, TRIS, TRI_DEFAUT, avancementEnMots,
  dateModification, ecrireEtat, filtresOuTriActifs, libelleMois, lignesComptesRendus,
  lireEtat, optionsFiltres, periodeCourte, resumeFiltres, vueListe,
} from '../utils/listeComptesRendus'
import { LISTE } from '../utils/adressesModule'
import { choixTelechargement } from '../utils/productionRapport'

const VIDES = {
  a_rediger: ['Aucun compte rendu à rédiger.', 'Un compte rendu apparaît ici dès le premier jour de sa session.'],
  en_cours: ['Aucun compte rendu en cours.', 'Un compte rendu passe ici dès sa première étape enregistrée.'],
  termine: ['Aucun compte rendu terminé.', `Un compte rendu arrive ici dès que ses ${ETAPES_TOTAL} étapes sont terminées.`],
}

const COLONNES = [
  ['session', 'Session'], ['dates', 'Dates · lieu'], ['formateurs', 'Formateurs'],
  ['statut', 'Statut'], ['avancement', 'Avancement'], ['modifie', 'Modifié le'],
]

const IconeRecherche = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
    strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
)
const IconeChevron = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
)
const IconeAnnuler = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></svg>
)
const ECHEC_LISTE = { rapport: 'Le PowerPoint', excel: 'La fiche Excel', tout: 'Le .zip' }
const IconeTelecharger = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>
)

/** Un filtre a choix : « Libellé : valeur », la valeur complete en info-bulle. */
function Choix({ libelle, tous = 'Tous', valeur, options, onChange }) {
  const liste = valeur && !options.some(o => o.valeur === valeur)
    ? [...options, { valeur, libelle: valeur }] : options
  const courant = liste.find(o => o.valeur === valeur)?.libelle || tous
  return (
    <label className="crm-choix">
      <span>{libelle}&nbsp;:</span>
      <select value={valeur} title={courant} onChange={e => onChange(e.target.value)}>
        <option value="">{tous}</option>
        {liste.map(o => <option key={o.valeur} value={o.valeur}>{o.libelle}</option>)}
      </select>
      <IconeChevron />
    </label>
  )
}

const Squelette = ({ largeur, pastille }) => (
  <span className={`crm-squelette${pastille ? ' crm-squelette--pastille' : ''}`}
    style={largeur ? { width: largeur } : undefined} />
)

function LigneSquelette() {
  return (
    <tr aria-hidden="true">
      <td><Squelette largeur="40%" /><Squelette largeur="85%" /></td>
      <td><Squelette largeur="80%" /><Squelette largeur="50%" /></td>
      <td><Squelette largeur="70%" /></td>
      <td><Squelette pastille /></td>
      <td><Squelette largeur="60%" /></td>
      <td><Squelette largeur="70%" /></td>
      <td />
    </tr>
  )
}

/**
 * « Tous les comptes rendus » : l'entree du module (tranche 1).
 *
 * Trois onglets a compteur (À rédiger · En cours · Terminés), des filtres
 * et un tri communs, gardes dans l'URL d'un onglet a l'autre. Chaque ligne
 * mene a son compte rendu ; un compte rendu termine se telecharge d'ici.
 * Le statut vient de `statutCompteRendu` (D17), seule source du module.
 */
export default function ListeComptesRendus() {
  useEnHautDePage('Tous les comptes rendus')
  const { user } = useAuth()
  const naviguer = useNavigate()
  const lieu = useLocation()
  const [params, setParams] = useSearchParams()
  // Retour d'une suppression : le lecteur d'ecran l'entend (region remplie
  // apres l'affichage, sinon elle ne serait pas annoncee).
  const [annonceRetour, setAnnonceRetour] = useState('')
  useEffect(() => {
    if (!lieu.state?.annonce) return
    setAnnonceRetour(lieu.state.annonce)
    // Lue une fois : un rechargement ne la redit pas.
    naviguer(`${lieu.pathname}${lieu.search}`, { replace: true, state: null })
  }, [lieu.state, lieu.pathname, lieu.search, naviguer])
  const etat = lireEtat(params)
  const redacteur = peutRediger(user)
  const lecteur = lecteurSeulement(user)

  const { sessions, chargement: sessionsEnCours, erreur: erreurSessions, recharger } = useSessionsFormateur(user)
  const [brouillons, setBrouillons] = useState(() => brouillonsEnregistres())
  // Deja rapproches du serveur pendant la visite : les brouillons d'ici
  // s'affichent tout de suite, la synchronisation les met a jour derriere.
  const [synchro, setSynchro] = useState(() => (dejaSynchronise() ? 'ok' : 'chargement'))
  const [essai, setEssai] = useState(0)
  useEffect(() => {
    let actif = true
    if (essai || !dejaSynchronise()) setSynchro('chargement')
    synchroniser().then(liste => {
      if (!actif) return
      if (liste) { setBrouillons(liste); setSynchro('ok') } else setSynchro('erreur')
    }).catch(() => { if (actif) setSynchro('erreur') })
    return () => { actif = false }
  }, [essai])
  // Le bouton « Réessayer » disparait : le focus revient au titre de la page.
  const titre = useRef(null)
  // Arrivee par un lien (pas un chargement direct) : le lecteur d'ecran part du titre.
  const arriveeParLien = useRef(lieu.key !== 'default')
  useEffect(() => { if (arriveeParLien.current) titre.current?.focus() }, [])
  const reessayer = useCallback(() => {
    setEssai(n => n + 1)
    recharger()
    titre.current?.focus()
  }, [recharger])

  const erreur = synchro === 'erreur' || Boolean(erreurSessions)
  const enAttente = synchro === 'chargement' || (sessionsEnCours && !sessions.length)

  const lignes = useMemo(() => lignesComptesRendus({
    sessions, brouillons, jour: aujourdhui(), avecARediger: redacteur,
  }), [sessions, brouillons, redacteur])
  const options = useMemo(() => optionsFiltres(lignes), [lignes])

  const changer = useCallback(maj => {
    setParams(ecrireEtat({ ...lireEtat(params), ...maj }), { replace: true })
  }, [params, setParams])
  const filtrer = maj => changer({ filtres: { ...filtres, ...maj } })

  // « Afficher plus » repart a 10 a chaque changement de vue (onglet, filtres, tri).
  const cleVue = params.toString()
  const [vue, setVue] = useState({ cle: cleVue, affiches: PAR_PAGE, avant: 0, annonce: '' })
  const courante = vue.cle === cleVue ? vue : { cle: cleVue, affiches: PAR_PAGE, avant: 0, annonce: '' }
  // Hors connexion, les comptes rendus de ce navigateur restent affiches
  // (brouillons pas encore envoyes compris) ; l'erreur ne prend toute la
  // place que s'il n'y a rien a montrer. Le lecteur n'a pas d'onglet « À rédiger ».
  const {
    onglets, onglet, filtres, affichees, nombre, pagine, contenu, sansResultat, erreurPartielle,
    reste, annonce, compteOnglet,
  } = vueListe({ lignes, etat, redacteur, chargement: enAttente, erreur, affiches: courante.affiches })
  const chargement = contenu === 'chargement'
  const ajout = Math.min(PAR_PAGE, reste)
  const corps = useRef(null)
  const entete = useHauteurSurRacine('--crm-entete-tableau')
  const focaliser = useRef(null)
  function afficherPlus() {
    focaliser.current = affichees.length
    setVue({
      cle: cleVue, affiches: courante.affiches + ajout, avant: affichees.length,
      annonce: `${ajout} ${ajout > 1 ? 'comptes rendus ajoutés' : 'compte rendu ajouté'}`,
    })
  }
  useEffect(() => {
    if (focaliser.current === null) return
    corps.current?.querySelectorAll('tr')[focaliser.current]?.querySelector('.crm-ligne-lien')?.focus()
    focaliser.current = null
  })

  const actifs = filtresOuTriActifs({ filtres, tri: etat.tri, croissant: etat.croissant })
  const annuler = () => {
    changer({ filtres: FILTRES_VIDES, tri: TRI_DEFAUT, croissant: TRIS[TRI_DEFAUT] })
    document.getElementById('crm-recherche')?.focus()
  }

  // Le retour de l'assistant ramene a cette vue, filtres compris.
  const depuis = { chemin: `${LISTE}${lieu.search}`, libelle: 'Tous les comptes rendus' }
  const action = l => (l.statut === 'a_rediger' ? 'Commencer'
    : l.statut === 'termine' || lecteur || l.consultation ? 'Consulter' : 'Continuer')
  const versCompteRendu = (l, suite = '') => `/compte-rendu/${encodeURIComponent(l.id)}${suite}`
  const { enCours, annonce: annonceTelechargement, echec, telecharger } = useTelechargementListe({ sessions, naviguer, depuis })

  const trier = cle => changer({ tri: cle, croissant: cle === etat.tri ? !etat.croissant : TRIS[cle] })

  const ongletsAffiches = onglets.map(o => {
    const p = ecrireEtat({ ...etat, onglet: o.id })
    return {
      id: o.id, libelle: o.libelle, courant: o.id === onglet.id,
      vers: `${LISTE}${p.toString() ? `?${p}` : ''}`,
      n: compteOnglet(o),
    }
  })

  const titreVide = VIDES[onglet.statut]
  const messageErreur = <><strong>Les comptes rendus n'ont pas pu être chargés.</strong> Vérifiez la connexion, puis réessayez.</>

  return (
    <CadreModule className="crm-liste" fil={[{ libelle: 'Tous les comptes rendus' }]}
      collant={<>
        <h1 className="crm-vh" tabIndex={-1} ref={titre}>Tous les comptes rendus</h1>
        <Onglets libelle="Statut des comptes rendus" onglets={ongletsAffiches} />
      </>}>

      <div className="crm-filtres" role="search" aria-label="Filtrer les comptes rendus">
        <label className="crm-recherche">
          <span className="crm-vh">Rechercher</span>
          <IconeRecherche />
          <input id="crm-recherche" type="search" placeholder="Code, intitulé, lieu…"
            value={filtres.q} onChange={e => filtrer({ q: e.target.value })} />
        </label>
        {(options.mois.length > 0 || filtres.mois) && (
          <Choix libelle="Mois" valeur={filtres.mois} onChange={v => filtrer({ mois: v })}
            options={options.mois.map(m => ({ valeur: m, libelle: libelleMois(m) }))} />
        )}
        {(filtreFormateurVisible(user, options.formateurs) || filtres.formateur) && (
          <Choix libelle="Formateur" valeur={filtres.formateur} onChange={v => filtrer({ formateur: v })}
            options={options.formateurs.map(f => ({ valeur: f, libelle: f }))} />
        )}
        {(options.pays.length > 0 || filtres.pays) && (
          <Choix libelle="Pays" valeur={filtres.pays} onChange={v => filtrer({ pays: v })}
            options={options.pays.map(p => ({ valeur: p, libelle: p }))} />
        )}
        {(options.marques.length > 0 || filtres.marque) && (
          <Choix libelle="Marque" tous="Toutes" valeur={filtres.marque} onChange={v => filtrer({ marque: v })}
            options={options.marques.map(m => ({ valeur: m, libelle: m }))} />
        )}
        {actifs && (
          <button type="button" className="crm-annuler" onClick={annuler}>
            <IconeAnnuler />Annuler filtres et tri
          </button>
        )}
      </div>

      <section className="crm-carte" aria-labelledby="crm-titre-resultats">
        <h2 id="crm-titre-resultats" className="crm-vh">{onglet.libelle}</h2>
        <span className="crm-vh" role="status">{annonce}</span>
        <span className="crm-vh" role="status">{annonceRetour}</span>
        <span className="crm-vh" role="status">{annonceTelechargement}</span>

        {erreurPartielle && (
          <EtatErreur onReessayer={reessayer} message={<>{messageErreur} {synchro === 'erreur'
            ? 'En attendant, voici les comptes rendus enregistrés dans ce navigateur.'
            : 'Les sessions du planning manquent : seuls les comptes rendus déjà commencés sont affichés.'}</>} />
        )}
        {contenu === 'erreur' ? (
          <EtatErreur onReessayer={reessayer} message={messageErreur} />
        ) : contenu === 'vide' ? (
          <EtatVide titre={titreVide[0]} texte={titreVide[1]} />
        ) : contenu === 'sans-resultat' ? (
          <EtatVide titre={sansResultat}
            texte={resumeFiltres(filtres) ? `Filtres actifs : ${resumeFiltres(filtres)}.` : null}>
            <button type="button" className="crm-annuler" onClick={annuler}>
              <IconeAnnuler />Annuler filtres et tri
            </button>
          </EtatVide>
        ) : (
          <div className="crm-tableau-cadre">
            <table className="crm-tableau">
              <thead ref={entete}>
                <tr>
                  {COLONNES.map(([cle, libelle]) => {
                    if (!(cle in TRIS)) return <th key={cle} scope="col">{libelle}</th>
                    const actif = cle === etat.tri
                    const sens = etat.croissant ? 'ascending' : 'descending'
                    return (
                      <th key={cle} scope="col" aria-sort={actif ? sens : 'none'}>
                        <button type="button" className="crm-tri" onClick={() => trier(cle)}>
                          {libelle}
                          <span className="crm-fleche" aria-hidden="true">
                            {actif ? (etat.croissant ? '▲' : '▼') : '↕'}
                          </span>
                        </button>
                      </th>
                    )
                  })}
                  <th scope="col"><span className="crm-vh">Actions</span></th>
                </tr>
              </thead>
              <tbody ref={corps} aria-busy={chargement || undefined}>
                {chargement
                  ? [0, 1, 2].map(i => <LigneSquelette key={i} />)
                  : affichees.map((l, i) => (
                    <tr key={l.id} className={courante.avant && i >= courante.avant ? 'crm-nouveau' : undefined}>
                      <td><span className="crm-code">{l.code}</span><br /><span className="crm-nom">{l.titre}</span></td>
                      <td className="crm-nowrap">{periodeCourte(l.debut, l.fin)}<br />
                        <span className="crm-muted">{l.lieu || '—'}</span></td>
                      <td>{l.formateurs.join(', ') || '—'}</td>
                      <td><BadgeStatut statut={l.statut} /></td>
                      <td>
                        {l.statut === 'a_rediger'
                          ? <span className="crm-muted">Rien de saisi</span>
                          : (
                            <div className="crm-avancement">
                              <div className="crm-pastilles" aria-hidden="true">
                                {Array.from({ length: ETAPES_TOTAL }, (_, k) => (
                                  <span key={k} className={k < l.faites ? 'fait' : k === l.faites && l.entamee ? 'entame' : undefined} />
                                ))}
                              </div>
                              <span className="crm-fraction" aria-hidden="true">{l.faites}/{ETAPES_TOTAL}</span>
                              <span className="crm-vh">{avancementEnMots(l.faites)}</span>
                            </div>
                          )}
                      </td>
                      <td className="crm-nowrap">
                        {l.modifieLe ? dateModification(l.modifieLe, l.statut !== 'termine') : '—'}
                      </td>
                      <td>
                        <div className="crm-actions">
                          <Link className="crm-btn crm-btn--s crm-btn--sm crm-ligne-lien"
                            to={versCompteRendu(l)} state={{ depuis }}>
                            {action(l)}<span className="crm-vh"> le compte rendu {l.code}</span>
                          </Link>
                          {l.statut === 'termine' && (
                            <MenuExcel className="crm-btn crm-btn--s crm-btn--sm crm-telecharger" flottant chevron={false}
                              icone={enCours.has(l.id) ? <span className="crm-roue" aria-hidden="true" /> : <IconeTelecharger />}
                              etiquette={enCours.has(l.id) ? `Préparation du téléchargement de ${l.code}…` : `Télécharger ${l.code}`}
                              attributs={{
                                'data-tip': enCours.has(l.id) ? 'Préparation…' : 'Télécharger',
                                'aria-busy': enCours.has(l.id) || undefined,
                                'aria-disabled': enCours.has(l.id) || undefined,
                              }}
                              choix={choixTelechargement().map(c => ({ ...c, action: () => telecharger(l, c.quoi) }))} />
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}

        {echec && (
          <p className="cra-message cra-message--erreur" role="alert">
            {ECHEC_LISTE[echec.quoi] || ECHEC_LISTE.rapport} de {echec.code} n’a pas pu être préparé{echec.quoi === 'excel' ? 'e' : ''}. Réessayez dans un instant.
          </p>
        )}

        {pagine && contenu === 'tableau' && (
          <div className="crm-plus">
            <div className="crm-plus-compte">
              <span>{affichees.length} sur {nombre}{reste ? ' comptes rendus terminés' : ' · Tout est affiché'}</span>
              <div className="crm-jauge" aria-hidden="true">
                <span style={{ width: `${Math.round(affichees.length / nombre * 100)}%` }} />
              </div>
            </div>
            {reste > 0 && (
              <button type="button" className="crm-btn crm-btn--s crm-btn--sm" onClick={afficherPlus}>
                Afficher {ajout} de plus
              </button>
            )}
          </div>
        )}
        <span className="crm-vh" aria-live="polite">{courante.annonce}</span>
      </section>
    </CadreModule>
  )
}
