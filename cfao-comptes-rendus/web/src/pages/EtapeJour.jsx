import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import useEnHautDePage from '../hooks/useEnHautDePage'
import useFocusDeRepli from '../hooks/useFocusDeRepli'
import useCompteRendu from '../hooks/useCompteRendu'
import useEtapesCompteRendu from '../hooks/useEtapesCompteRendu'
import useJoursAppel, { sessionDAppel } from '../hooks/useJoursAppel'
import CadreModule, { useHauteurSurRacine } from '../components/cr/CadreModule'
import BadgeStatut from '../components/cr/BadgeStatut'
import AnnonceChargement from '../components/cr/AnnonceChargement'
import CarteContexte from '../components/cr/CarteContexte'
import SommaireJournees from '../components/cr/SommaireJournees'
import BlocAppel from '../components/cr/BlocAppel'
import AlertesCompteRendu from '../components/cr/AlertesCompteRendu'
import AnnonceEnregistrement from '../components/cr/AnnonceEnregistrement'
import ErreurOuverture from '../components/cr/ErreurOuverture'
import { LectureSeule } from '../components/compte-rendu/lectureSeule'
import { MAX_PHOTOS_JOUR, RUBRIQUES, horsAttendu } from '../components/compte-rendu/EditeurJournee'
import { avecEtape } from '../utils/etapesCompteRendu'
import { usePhotosDuBrouillon, srcPhoto, relancerPhoto } from '../utils/photosService'
import { dateModification } from '../utils/listeComptesRendus'
import { clicSimple, versEtape } from '../utils/adressesModule'
import { etapeAReprendre } from '../utils/statutEtapes'
import { aujourdhuiIso, jourDAppel } from '../utils/appelQuotidien'
import { fusionPhotos, photosApresAjout } from '../utils/etapeObjectifs'
import { jourAccessible, jourParDefautDe, libelleJour, titreJour } from '../utils/pageCompteRendu'
import {
  BADGE_JOUR, libelleEtatJour, lignesDuTexte, lignesRetenues, texteDesLignes, textesVides,
} from '../utils/etapeJour'

const Coche = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
)
const Croix = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
)

const heure = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
const ENTIER = /^[1-9]\d*$/

/**
 * Etape 3 d'un compte rendu, une page par jour (`/compte-rendu/:id/jour/:n`,
 * maquette Jour) : l'appel (session du referentiel), les trois textes du
 * jour et ses photos. Sans rang (`/jour`), la page ouvre le jour ou
 * reprendre. Un jour commence s'ouvre avant que l'etape 3 soit atteinte,
 * sans changer l'etape atteinte (decision du 07/12).
 */
export default function EtapeJour() {
  const { id, n: rang } = useParams()
  const { user } = useAuth()
  const naviguer = useNavigate()
  const lieu = useLocation()
  const cr = useCompteRendu({ sessionDemandee: id, user, etapeDemandee: 3 })
  const { brouillon: b, session, synthese, ouvert, erreurOuverture, lectureSeule, setPhase, enregistreA } = cr
  usePhotosDuBrouillon(b, cr.maj)
  const [saisieA, setSaisieA] = useState(null)
  const maj = patch => { setSaisieA(t => t || new Date()); cr.maj(patch) }

  // Apres chaque enregistrement de l'appel, les jours d'appel sont relus
  // (etat de la journee, sommaire).
  const [relance, setRelance] = useState(0)
  const joursAppel = useJoursAppel(b, relance)

  // Arrivee par « Étape suivante » des objectifs : l'etape 3 est atteinte.
  const arrivee = lieu.state?.atteinte
  const atteinte = Math.max(cr.phase, lectureSeule || !Number.isInteger(arrivee) ? 0 : Math.min(arrivee, 2))
  const parcouru = useMemo(() => avecEtape(b, atteinte), [b, atteinte])
  const { etapes, jours, commence } = useEtapesCompteRendu(parcouru, session, synthese, joursAppel)
  useEffect(() => {
    if (ouvert && atteinte > cr.phase) setPhase(p => Math.max(p, atteinte))
  }, [ouvert, atteinte, cr.phase])

  const referentiel = Boolean(sessionDAppel(b))
  const aujourdhui = aujourdhuiIso()
  const ouvre = j => jourAccessible(j, { etapeDisponible: etapes[2].disponible, referentiel, aujourdhui })
  const n = rang !== undefined && ENTIER.test(rang) ? Number(rang) : null
  const jour = jours.find(j => j.n === n) || null
  const pret = ouvert && cr.sessionChargee

  const code = !ouvert ? 'Compte rendu'
    : session?.codeSession || b.codeSession || session?.codeFormation || b.codeFormation
      || (b.manuel ? 'Saisie libre' : id)
  const titre = session?.moduleFormation || b.intitule || 'Compte rendu'
  const nomJour = n ? `Jour ${n}` : 'Les journées'
  useEnHautDePage(ouvert ? `${code} · ${nomJour}` : nomJour)

  const statut = b.termine ? 'termine' : commence ? 'en_cours' : 'a_rediger'
  const pageCr = `/compte-rendu/${encodeURIComponent(id)}`
  const depuis = { chemin: versEtape(id, 3, n), libelle: nomJour }
  const fil = [
    { libelle: 'Tous les comptes rendus', vers: '/' },
    { libelle: code, vers: pageCr },
    { libelle: nomJour },
  ]

  const h1 = useRef(null)
  const entete = useHauteurSurRacine('--crp-entete-h')
  useEffect(() => { if (pret && jour) h1.current?.focus() }, [pret, n])
  useFocusDeRepli(h1)

  // Dernier jour, « Étape suivante » : l'etape 4 est atteinte, puis on y va.
  const [suivante, setSuivante] = useState(false)
  useEffect(() => {
    if (suivante && cr.phase >= 3) naviguer(versEtape(id, 4), { state: { depuis } })
  }, [suivante, cr.phase])
  function allerALaSuivante(e) {
    if (lectureSeule || !clicSimple(e)) return
    e.preventDefault()
    setPhase(p => Math.max(p, 3))
    setSuivante(true)
  }

  if (erreurOuverture) return <ErreurOuverture fil={fil} message={erreurOuverture} />

  // Ou aller quand ce jour ne s'ouvre pas : l'etape a reprendre, ou la page
  // du compte rendu si c'est deja l'etape 3 (pas de boucle sur `/jour`).
  const reprise = etapeAReprendre(etapes) + 1
  const ailleurs = reprise === 3 ? pageCr : versEtape(id, reprise)
  if (pret && rang === undefined) {
    // Le jour par defaut tient compte de l'appel : on attend sa lecture.
    if (joursAppel !== undefined) {
      const defaut = jourParDefautDe(jours, ouvre)
      return <Navigate to={defaut ? versEtape(id, 3, defaut) : ailleurs} replace state={lieu.state} />
    }
  } else if (pret && !jour) {
    return <Navigate to={versEtape(id, 3)} replace state={lieu.state} />
  } else if (pret && !ouvre(jour)) {
    return <Navigate to={ailleurs} replace />
  }

  const charge = pret && jour
  const total = jours.length
  const contenu = (charge && b.jours?.[n]) || {}
  const cle = `jour-${n}`
  const photos = (charge && b.photos?.[cle]) || []
  const appel = charge && referentiel ? jourDAppel(joursAppel, n) : null
  const precedent = n > 1 ? b.jours?.[n - 1] : null
  const reprendre = charge && !lectureSeule && precedent && !textesVides(precedent) && textesVides(contenu)
  const suivant = charge ? jours.find(j => j.n === n + 1) : null
  const enregistre = enregistreA ? `Enregistré à ${heure(enregistreA)}`
    : commence ? `Enregistré le ${dateModification(b.modifieLe)}` : ''

  const majTexte = (rubrique, texte) => maj(v => ({
    jours: { ...(v.jours || {}), [n]: { ...(v.jours?.[n] || {}), [rubrique]: lignesDuTexte(texte) } },
  }))
  const reprendreVeille = () => maj(v => ({ jours: { ...(v.jours || {}), [n]: { ...(v.jours?.[n - 1] || {}) } } }))
  const ajouterPhotos = fichiers => {
    const neuves = photosApresAjout(photos, fichiers, undefined, undefined, MAX_PHOTOS_JOUR).slice(photos.length)
    if (!neuves.length) return
    maj(v => {
      const { photos: suite, ecartees } = fusionPhotos(v.photos?.[cle], neuves, MAX_PHOTOS_JOUR)
      ecartees.forEach(p => URL.revokeObjectURL(p.apercu))
      return { photos: { ...(v.photos || {}), [cle]: suite } }
    })
  }
  const retirerPhoto = idPhoto => {
    const cible = photos.find(p => p.id === idPhoto)
    if (cible?.apercu?.startsWith('blob:')) URL.revokeObjectURL(cible.apercu)
    maj(v => ({ photos: { ...(v.photos || {}), [cle]: (v.photos?.[cle] || []).filter(p => p.id !== idPhoto) } }))
  }

  return (
    <CadreModule fil={fil} className="cre crj">
      <AlertesCompteRendu cr={cr} module />
      <LectureSeule.Provider value={lectureSeule}>
        <div className="cre-cols">
          <section className="crm-carte cre-carte" aria-labelledby="crj-titre">
            <AnnonceChargement enCours={!charge} texte="Chargement de la journée…" />
            <div className="cre-entete" ref={entete}>
              <h1 id="crj-titre" ref={h1} tabIndex={-1}>{charge ? titreJour(n, total, jour.date) : nomJour}</h1>
              {charge && <BadgeStatut statut={BADGE_JOUR[jour.statut]}>{libelleEtatJour(jour)}</BadgeStatut>}
              <p className="cre-enregistre">{enregistre && <><Coche /> {enregistre}</>}</p>
              <AnnonceEnregistrement saisieA={saisieA} enregistreA={enregistreA} />
            </div>

            {!charge ? (
              <div className="crp-attente">
                {[0, 1, 2].map(i => <span key={i} className="crm-squelette" />)}
              </div>
            ) : (
              <>
                {appel && (
                  <BlocAppel key={appel.jour} session={sessionDAppel(b)} jour={appel.jour}
                    onEnregistre={() => setRelance(r => r + 1)} />
                )}
                {charge && referentiel && !appel && (joursAppel === null ? (
                  <div className="cre-bloc crj-veille" role="alert">
                    <p className="cre-texte">L’appel n’a pas pu être lu. Les textes et les photos restent modifiables.</p>
                    <button type="button" className="crm-btn crm-btn--s crm-btn--sm" onClick={() => { setRelance(r => r + 1); h1.current?.focus() }}>
                      Réessayer
                    </button>
                  </div>
                ) : (
                  <p className="cre-texte">
                    {joursAppel === undefined ? 'Chargement de l’appel…' : 'Pas d’appel prévu ce jour pour cette session.'}
                  </p>
                ))}

                {reprendre && (
                  <div className="cre-bloc crj-veille">
                    <p className="cre-texte">Le jour {n - 1} est rédigé : reprenez ses textes pour les adapter.</p>
                    <button type="button" className="crm-btn crm-btn--s crm-btn--sm" onClick={reprendreVeille}>
                      Reprendre le jour {n - 1}
                    </button>
                  </div>
                )}

                {RUBRIQUES.map(r => {
                  const nb = lignesRetenues(contenu[r.cle])
                  const alerte = horsAttendu(nb, r.attendu)
                  const idTitre = `crj-${r.cle}`
                  return (
                    <section key={r.cle} className="cre-bloc" aria-labelledby={idTitre}>
                      <div className="cre-bh">
                        <h2 id={idTitre}>{r.titre}</h2>
                        <BadgeStatut statut={nb ? 'termine' : 'a_rediger'}>{nb ? 'Terminé' : 'Pas commencé'}</BadgeStatut>
                        {r.attendu && nb > 0 && (
                          <span className={`cre-note cre-pousse crj-compte${alerte ? ' crj-compte--hors' : ''}`}>
                            {nb} / {r.attendu.min}–{r.attendu.max}
                          </span>
                        )}
                      </div>
                      <textarea className="crj-ta" aria-labelledby={idTitre} readOnly={lectureSeule}
                        aria-describedby={alerte ? `${idTitre}-alerte` : undefined}
                        value={texteDesLignes(contenu[r.cle])} placeholder={lectureSeule ? '' : r.exemple}
                        onChange={ev => majTexte(r.cle, ev.target.value)} />
                      {alerte && <p id={`${idTitre}-alerte`} className="crj-alerte" role="status">{alerte}</p>}
                    </section>
                  )
                })}

                <section className="cre-bloc" aria-labelledby="crj-photos">
                  <div className="cre-bh">
                    <h2 id="crj-photos">Photos</h2>
                    <span className="cre-note">Vous pourrez les ajouter plus tard · exigées pour le rapport · {MAX_PHOTOS_JOUR} au plus</span>
                  </div>
                  <p className="cre-texte">Disposition, légendes et recadrage : à l’étape 5 · Rapport.</p>
                  <fieldset className="cre-champs" disabled={lectureSeule}>
                    <legend className="crm-vh">Photos du jour {n}</legend>
                    <ul className="cre-photos">
                      {photos.map((p, i) => (
                        <li key={p.id}>
                          <img className="cre-photo" src={srcPhoto(p)} alt={`Photo ${i + 1}`} onError={relancerPhoto} />
                          {!lectureSeule && (
                            <button type="button" className="cre-photo-x" aria-label={`Retirer la photo ${i + 1}`}
                              onClick={() => retirerPhoto(p.id)}><Croix /></button>
                          )}
                        </li>
                      ))}
                      {!lectureSeule && photos.length < MAX_PHOTOS_JOUR && (
                        <li>
                          <label className="cre-photo-ajout">
                            <span aria-hidden="true">+</span>Ajouter
                            <input type="file" accept="image/*" multiple className="crm-vh"
                              aria-label={`Ajouter des photos (${MAX_PHOTOS_JOUR - photos.length} encore possible${MAX_PHOTOS_JOUR - photos.length > 1 ? 's' : ''})`}
                              onChange={ev => { const fichiers = Array.from(ev.target.files || []); ev.target.value = ''; ajouterPhotos(fichiers) }} />
                          </label>
                        </li>
                      )}
                    </ul>
                    {lectureSeule && !photos.length && <p className="cre-texte">Aucune photo.</p>}
                  </fieldset>
                </section>
              </>
            )}

            <div className="cre-pied">
              <Link className="crm-btn crm-btn--p" to={pageCr}>Revenir à {code}</Link>
              {charge && suivant && ouvre(suivant) && (
                <Link className="crm-btn crm-btn--s cre-suivante" to={versEtape(id, 3, suivant.n)} state={{ depuis }}
                  aria-label={`Jour suivant : ${libelleJour(suivant.n, suivant.date).replace(' · ', ', ').toLowerCase()}`}>
                  Jour suivant <span aria-hidden="true">›</span></Link>
              )}
              {charge && !suivant && etapes[2].disponible && (!lectureSeule || etapes[3].disponible) && (
                <Link className="crm-btn crm-btn--s cre-suivante" to={versEtape(id, 4)} state={{ depuis }}
                  onClick={allerALaSuivante} aria-label={`Étape suivante : ${etapes[3].court}`}>
                  Étape suivante <span aria-hidden="true">›</span></Link>
              )}
            </div>
          </section>

          {charge && (
            <div className="cre-cote">
              <CarteContexte id={id} code={code} titre={titre} statut={statut} etapes={etapes}
                courante={2} depuis={depuis}>
                <SommaireJournees id={id} jours={jours} affiche={n} ouvert={ouvre} depuis={depuis} />
              </CarteContexte>
            </div>
          )}
        </div>
      </LectureSeule.Provider>
    </CadreModule>
  )
}
