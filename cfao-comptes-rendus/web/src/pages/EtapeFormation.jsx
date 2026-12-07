import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import useEnHautDePage from '../hooks/useEnHautDePage'
import useFocusDeRepli from '../hooks/useFocusDeRepli'
import useCompteRendu from '../hooks/useCompteRendu'
import useEtapesCompteRendu from '../hooks/useEtapesCompteRendu'
import CadreModule, { useHauteurSurRacine } from '../components/cr/CadreModule'
import BadgeStatut from '../components/cr/BadgeStatut'
import AnnonceChargement from '../components/cr/AnnonceChargement'
import CarteContexte from '../components/cr/CarteContexte'
import AlertesCompteRendu from '../components/cr/AlertesCompteRendu'
import AnnonceEnregistrement from '../components/cr/AnnonceEnregistrement'
import ErreurOuverture from '../components/cr/ErreurOuverture'
import { LectureSeule } from '../components/compte-rendu/lectureSeule'
import { avecEtape } from '../utils/etapesCompteRendu'
import { usePhotosDuBrouillon, srcPhoto, relancerPhoto } from '../utils/photosService'
import { dateModification } from '../utils/listeComptesRendus'
import { clicSimple, versAssistant, versEtape } from '../utils/adressesModule'
import {
  TYPES, avecPortrait, changementDeType, compteurPortraits, ficheSession, initiales, nomStagiaire,
  nouvellePhoto, typeDe,
} from '../utils/etapeFormation'

const Icone = ({ children }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
)
const Calendrier = () => <Icone><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></Icone>
const Repere = () => <Icone><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></Icone>
const Personnes = () => (
  <Icone><circle cx="9" cy="8" r="3.2" /><path d="M3 20c.6-3.4 3-5.2 6-5.2s5.4 1.8 6 5.2M16 4.9a3.2 3.2 0 0 1 0 6.2M18 14.9c1.6.7 2.6 2.4 3 5.1" /></Icone>
)
const Coche = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
)
const Croix = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"
    aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
)

/** Le statut d'une etape, dans le badge du compte rendu. */
const BADGE_ETAPE = { fait: 'termine', 'en-cours': 'en_cours' }

const heure = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

/**
 * Etape 1 d'un compte rendu (`/compte-rendu/:id/formation`) : le type, la
 * fiche de la session (lecture seule), les portraits des stagiaires et la
 * photo de groupe. Les regles sont dans `utils/etapeFormation`.
 */
export default function EtapeFormation() {
  const { id } = useParams()
  const { user } = useAuth()
  const naviguer = useNavigate()
  const cr = useCompteRendu({ sessionDemandee: id, user, etapeDemandee: 1 })
  const { brouillon: b, session, synthese, ouvert, erreurOuverture, lectureSeule, setPhase, enregistreA } = cr
  usePhotosDuBrouillon(b, cr.maj)
  // L'instant de la premiere saisie faite ici (annonce de l'enregistrement).
  const [saisieA, setSaisieA] = useState(null)
  const maj = patch => { setSaisieA(t => t || new Date()); cr.maj(patch) }

  const code = !ouvert ? 'Compte rendu'
    : session?.codeSession || b.codeSession || session?.codeFormation || b.codeFormation
      || (b.manuel ? 'Saisie libre' : id)
  const titre = session?.moduleFormation || b.intitule || 'Compte rendu'
  useEnHautDePage(ouvert ? `${code} · La formation` : 'La formation')

  // Les statuts tiennent compte de l'etape atteinte dans cette page, meme
  // si le brouillon, encore vide, n'est pas enregistre.
  const parcouru = useMemo(() => avecEtape(b, cr.phase), [b, cr.phase])
  const { etapes, commence } = useEtapesCompteRendu(parcouru, session, synthese)
  const statut = b.termine ? 'termine' : commence ? 'en_cours' : 'a_rediger'
  const etape = etapes[0]
  const pageCr = `/compte-rendu/${encodeURIComponent(id)}`
  const depuis = { chemin: `${pageCr}/formation`, libelle: 'La formation' }
  const fil = [
    { libelle: 'Tous les comptes rendus', vers: '/' },
    { libelle: code, vers: pageCr },
    { libelle: 'La formation' },
  ]

  const h1 = useRef(null)
  const entete = useHauteurSurRacine('--crp-entete-h')
  useEffect(() => { if (ouvert) h1.current?.focus() }, [ouvert])
  useFocusDeRepli(h1)

  // « Étape suivante » : l'etape 2 est atteinte (enregistree au changement
  // d'etape par le crochet), puis on y va. En consultation, le lien suffit.
  const [suivante, setSuivante] = useState(false)
  useEffect(() => {
    if (suivante && cr.phase >= 1) naviguer(versEtape(id, 2), { state: { depuis, atteinte: 1 } })
  }, [suivante, cr.phase])
  function allerALaSuivante(e) {
    if (lectureSeule || !clicSimple(e)) return
    e.preventDefault()
    setPhase(p => Math.max(p, 1))
    setSuivante(true)
  }

  const [deplie, setDeplie] = useState(false)

  if (erreurOuverture) return <ErreurOuverture fil={fil} message={erreurOuverture} />
  // L'etape 1 est toujours disponible : pas de renvoi comme aux suivantes.
  // Une saisie libre n'a pas de session : l'assistant garde son etape 1.
  if (ouvert && b.manuel) return <Navigate to={versAssistant(id, '?etape=1')} replace />

  const fiche = ficheSession(b, session)
  const participants = b.participants || []
  const portraits = compteurPortraits(participants)
  const type = typeDe(b)
  const noteType = TYPES.find(t => t.valeur === type)?.note
  const enregistre = enregistreA ? `Enregistré à ${heure(enregistreA)}`
    : commence ? `Enregistré le ${dateModification(b.modifieLe)}` : ''

  const choisirType = t => {
    const patch = changementDeType(b, t)
    if (patch) maj(patch)
  }
  const poserPortrait = (p, fichiers) => {
    const photo = nouvellePhoto(fichiers, `stagiaire-${p.id}`)
    if (photo) maj(v => ({ participants: avecPortrait(v.participants, p.id, photo) }))
  }
  const poserGroupe = fichiers => {
    const photo = nouvellePhoto(fichiers, 'groupe')
    if (photo) maj({ photoGroupe: photo })
  }

  return (
    <CadreModule fil={fil} className="cre">
      <AlertesCompteRendu cr={cr} module />
      <LectureSeule.Provider value={lectureSeule}>
        <div className="cre-cols">
          <section className="crm-carte cre-carte" aria-labelledby="cre-titre">
            <AnnonceChargement enCours={!ouvert} texte="Chargement du compte rendu…" />
            <div className="cre-entete" ref={entete}>
              <h1 id="cre-titre" ref={h1} tabIndex={-1}>Étape 1 sur {etapes.length} · {etape.titre}</h1>
              {ouvert && <BadgeStatut statut={BADGE_ETAPE[etape.statut] || 'a_rediger'}>{etape.libelle}</BadgeStatut>}
              <p className="cre-enregistre">{enregistre && <><Coche /> {enregistre}</>}</p>
              <AnnonceEnregistrement saisieA={saisieA} enregistreA={enregistreA} />
            </div>

            {!ouvert ? (
              <div className="crp-attente">
                {[0, 1, 2].map(i => <span key={i} className="crm-squelette" />)}
              </div>
            ) : (
              <>
                <section className="cre-bloc" aria-labelledby="cre-type">
                  <div className="cre-bh">
                    <h2 id="cre-type">Type de compte rendu</h2>
                    <fieldset className="cre-champs" disabled={lectureSeule}
                      aria-labelledby="cre-type" aria-describedby="cre-type-note">
                      <div className="cre-seg">
                        {TYPES.map(t => (
                          <label key={t.valeur}>
                            <input type="radio" name="cre-type" value={t.valeur} checked={type === t.valeur}
                              onChange={() => choisirType(t.valeur)} />
                            <span>{t.libelle}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <span className="cre-note cre-pousse" id="cre-type-note">{noteType}</span>
                  </div>
                </section>

                <section className="cre-bloc" aria-labelledby="cre-session">
                  <div className="cre-bh">
                    <h2 id="cre-session">La session</h2>
                    <span className="cre-note cre-pousse">Reprise de la session, non modifiable ici</span>
                  </div>
                  <div className="cre-fiche">
                    <div className="cre-fiche-h">
                      <p className="cre-fiche-titre">{fiche.intitule || titre}</p>
                      {(fiche.code || fiche.marque) && (
                        <p className="cre-fiche-code">
                          {fiche.code && <span className="cre-mono">{fiche.code}</span>}
                          {fiche.code && fiche.marque && ' · '}{fiche.marque}
                        </p>
                      )}
                    </div>
                    <ul className="cre-faits">
                      <li>
                        <span className="cre-icone"><Calendrier /></span>
                        <span>
                          <small>Dates{fiche.jours ? ` · ${fiche.jours} journée${fiche.jours > 1 ? 's' : ''}` : ''}</small>
                          {fiche.dates || '—'}
                        </span>
                      </li>
                      <li><span className="cre-icone"><Repere /></span><span><small>Lieu</small>{fiche.lieu || '—'}</span></li>
                      <li><span className="cre-icone"><Personnes /></span><span><small>Formateurs</small>{fiche.formateurs || '—'}</span></li>
                    </ul>
                  </div>
                </section>

                <section className="cre-bloc" aria-labelledby="cre-stagiaires">
                  <div className="cre-bh">
                    <h2 id="cre-stagiaires">Les stagiaires</h2>
                    <BadgeStatut statut={!portraits.poses ? 'a_rediger' : portraits.poses === portraits.total ? 'termine' : 'en_cours'}>
                      {portraits.libelle}
                    </BadgeStatut>
                    <span className="cre-note cre-pousse">
                      {participants.length} stagiaire{participants.length > 1 ? 's' : ''} · liste reprise de la session
                    </span>
                    {participants.length > 0 && (
                      <button type="button" className="crm-btn crm-btn--s crm-btn--sm" aria-expanded={deplie}
                        aria-controls="cre-portraits" onClick={() => setDeplie(v => !v)}>
                        {deplie ? 'Replier la liste' : 'Afficher les stagiaires'}
                      </button>
                    )}
                  </div>
                  <p className="cre-texte" hidden={!deplie}>
                    Le portrait sert à la fiche du stagiaire dans le rapport. Les absences se notent chaque jour, à l’appel.
                  </p>
                  <fieldset className="cre-champs" disabled={lectureSeule} hidden={!deplie}>
                    <legend className="crm-vh">Portraits des stagiaires</legend>
                    <ul className="cre-portraits" id="cre-portraits">
                      {participants.map((p, i) => {
                        const nom = nomStagiaire(p)
                        return (
                          <li key={p.id ?? i} className={`cre-pt${p.photo ? ' cre-pt--pose' : ''}`}>
                            <label className="cre-pt-b">
                              {p.photo
                                ? <img className="cre-pt-img" src={srcPhoto(p.photo)} alt="" onError={relancerPhoto} />
                                : <span className="cre-pt-vide" aria-hidden="true">{initiales(p)}</span>}
                              {!lectureSeule && (
                                <span className="cre-pt-o" aria-hidden="true">{p.photo ? 'Remplacer' : '+ Portrait'}</span>
                              )}
                              <input type="file" accept="image/*" className="crm-vh"
                                aria-label={`${p.photo ? 'Remplacer' : 'Ajouter'} le portrait de ${nom}`}
                                onChange={e => { poserPortrait(p, e.target.files); e.target.value = '' }} />
                            </label>
                            <span className="cre-pt-nom" title={nom}>{nom}</span>
                            {p.pays && <span className="cre-pt-sous">{p.pays}</span>}
                          </li>
                        )
                      })}
                    </ul>
                  </fieldset>
                </section>

                <section className="cre-bloc" aria-labelledby="cre-groupe">
                  <div className="cre-bh">
                    <h2 id="cre-groupe">Photo de groupe</h2>
                    <span className="cre-note">Facultatif · 1 au plus</span>
                  </div>
                  <p className="cre-texte">Légende et recadrage : à l’étape 5 · Rapport, section « Les participants ».</p>
                  <fieldset className="cre-champs" disabled={lectureSeule}>
                    <legend className="crm-vh">Photo de groupe</legend>
                    <ul className="cre-photos">
                      {b.photoGroupe ? (
                        <li>
                          <img className="cre-photo" src={srcPhoto(b.photoGroupe)} alt="Photo de groupe" onError={relancerPhoto} />
                          {!lectureSeule && (
                            <button type="button" className="cre-photo-x" aria-label="Retirer la photo de groupe"
                              onClick={() => maj({ photoGroupe: null })}><Croix /></button>
                          )}
                        </li>
                      ) : !lectureSeule && (
                        <li>
                          <label className="cre-photo-ajout">
                            <span aria-hidden="true">+</span>Ajouter
                            <input type="file" accept="image/*" className="crm-vh" aria-label="Ajouter la photo de groupe"
                              onChange={e => { poserGroupe(e.target.files); e.target.value = '' }} />
                          </label>
                        </li>
                      )}
                    </ul>
                    {lectureSeule && !b.photoGroupe && <p className="cre-texte">Aucune photo de groupe.</p>}
                  </fieldset>
                </section>
              </>
            )}

            <div className="cre-pied">
              <Link className="crm-btn crm-btn--p" to={pageCr}>Revenir à {code}</Link>
              {ouvert && (!lectureSeule || etapes[1].disponible) && (
                <Link className="crm-btn crm-btn--s cre-suivante" to={versEtape(id, 2)} state={{ depuis }}
                  onClick={allerALaSuivante} aria-label={`Étape suivante : ${etapes[1].court}`}>
                  Étape suivante <span aria-hidden="true">›</span></Link>
              )}
            </div>
          </section>

          {ouvert && (
            <div className="cre-cote">
              <CarteContexte id={id} code={code} titre={titre} statut={statut} etapes={etapes}
                courante={0} depuis={depuis} />
            </div>
          )}
        </div>
      </LectureSeule.Provider>
    </CadreModule>
  )
}
