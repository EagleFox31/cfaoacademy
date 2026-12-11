import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import useEnHautDePage from '../hooks/useEnHautDePage'
import useFocusDeRepli from '../hooks/useFocusDeRepli'
import useCompteRendu from '../hooks/useCompteRendu'
import useEtapesCompteRendu from '../hooks/useEtapesCompteRendu'
import CadreModule, { useHauteurSurRacine } from '../components/cr/CadreModule'
import Coche from '../components/cr/Coche'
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
import { LISTE, clicSimple, versEtape } from '../utils/adressesModule'
import { etapeAReprendre } from '../utils/statutEtapes'
import { compteRenduTermine } from '../utils/pagesRapport'
import {
  MARQUAGES, MAX_PHOTOS, ajoute, avecTexte, decale, deplace, elementsDe, fusionPhotos, lignesDe, marquageDe, marques,
  modifiesDepuisOrigine, nombreObjectifs, objectifsInitiaux, photosApresAjout, retire,
} from '../utils/etapeObjectifs'

const Icone = ({ children, taille = 18, trait = 1.8 }) => (
  <svg width={taille} height={taille} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={trait}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
)
const Croix = () => <Icone trait={2.2}><path d="M6 6l12 12M18 6L6 18" /></Icone>
const Haut = () => <Icone><path d="M12 19V5M6 11l6-6 6 6" /></Icone>
const Bas = () => <Icone><path d="M12 5v14M6 13l6 6 6-6" /></Icone>
const Poignee = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    {[[9, 6], [15, 6], [9, 12], [15, 12], [9, 18], [15, 18]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.6" />)}
  </svg>
)
const Decaler = () => <Icone><path d="M4 12h12M12 8l4 4-4 4M20 6v12" /></Icone>
const Remonter = () => <Icone><path d="M20 12H8M12 8l-4 4 4 4M4 6v12" /></Icone>

const BADGE_ETAPE = { fait: 'termine', 'en-cours': 'en_cours' }
const heure = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

/**
 * Etape 2 d'un compte rendu (`/compte-rendu/:id/objectifs`) : les objectifs
 * en lignes (objectifs et sous-points), leur marquage dans le rapport et les
 * photos posees a cote. Les regles sont dans `utils/etapeObjectifs`.
 */
export default function EtapeObjectifs() {
  const { id } = useParams()
  const { user } = useAuth()
  const naviguer = useNavigate()
  const cr = useCompteRendu({ sessionDemandee: id, user, etapeDemandee: 2 })
  const { brouillon: b, session, synthese, ouvert, erreurOuverture, lectureSeule, setPhase, enregistreA } = cr
  usePhotosDuBrouillon(b, cr.maj)
  // L'instant de la premiere saisie faite ici (annonce de l'enregistrement).
  const [saisieA, setSaisieA] = useState(null)
  const maj = patch => { setSaisieA(t => t || new Date()); cr.maj(patch) }

  const code = !ouvert ? 'Compte rendu'
    : session?.codeSession || b.codeSession || session?.codeFormation || b.codeFormation
      || (b.manuel ? 'Saisie libre' : id)
  const titre = session?.moduleFormation || b.intitule || 'Compte rendu'
  useEnHautDePage(ouvert ? `${code} · Les objectifs` : 'Les objectifs')

  // Arrivee par « Étape suivante » : l'etape 1 est depassee, meme si le
  // brouillon, encore vide, n'a rien enregistre (il le sera a la premiere
  // saisie). Les statuts tiennent compte de l'etape atteinte ici.
  const arrivee = useLocation().state?.atteinte
  const atteinte = Math.max(cr.phase, lectureSeule || !Number.isInteger(arrivee) ? 0 : Math.min(arrivee, 1))
  const parcouru = useMemo(() => avecEtape(b, atteinte), [b, atteinte])
  const { etapes, commence } = useEtapesCompteRendu(parcouru, session, synthese)
  useEffect(() => {
    if (ouvert && atteinte > cr.phase) setPhase(p => Math.max(p, atteinte))
  }, [ouvert, atteinte, cr.phase])
  const termine = useMemo(() => compteRenduTermine(b, session), [b, session])
  const statut = termine ? 'termine' : commence ? 'en_cours' : 'a_rediger'
  const etape = etapes[1]
  const pageCr = `/compte-rendu/${encodeURIComponent(id)}`
  const depuis = { chemin: `${pageCr}/objectifs`, libelle: 'Les objectifs' }
  const fil = [
    { libelle: 'Tous les comptes rendus', vers: LISTE },
    { libelle: code, vers: pageCr },
    { libelle: 'Les objectifs' },
  ]

  const h1 = useRef(null)
  const entete = useHauteurSurRacine('--crp-entete-h')
  useEffect(() => { if (ouvert) h1.current?.focus() }, [ouvert])
  useFocusDeRepli(h1)

  // L'editeur garde ses lignes vides le temps de la saisie ; le brouillon
  // ne recoit que les lignes remplies, dans son format.
  // Un brouillon anterieur (paragraphe libre) est redecoupe en lignes.
  // `ecrit` garde la signature des dernieres lignes connues : si le brouillon
  // change sans passer par l'editeur (reprise du serveur, conflit, relecture),
  // l'editeur se recale sur lui.
  const source = b.objectifs ?? objectifsInitiaux(b)
  const signature = l => JSON.stringify(lignesDe(elementsDe(l)).map(x => x.texte))
  const signatureSource = ouvert ? signature(source) : null
  const [elements, setElements] = useState(() => (ouvert ? elementsDe(source) : null))
  const ecrit = useRef(signatureSource)
  useEffect(() => {
    if (signatureSource === null || signatureSource === ecrit.current) return
    ecrit.current = signatureSource
    setElements(elementsDe(source))
  }, [signatureSource, id])
  const liste = elements || []
  const changer = suite => {
    const lignes = lignesDe(suite)
    ecrit.current = signature(lignes)
    setElements(suite)
    maj({ objectifs: lignes })
  }

  // Apres un deplacement ou un retrait, le focus suit la ligne.
  const ol = useRef(null)
  const ajout = useRef(null)
  const [focus, setFocus] = useState(null)
  useEffect(() => {
    if (!focus) return
    const li = ol.current?.children[focus.i]
    const cible = li?.querySelector(focus.cible)
    if (cible) cible.focus()
    else ajout.current?.focus()
    setFocus(null)
  }, [focus])

  // « Étape suivante » : l'etape 3 est atteinte (enregistree au changement
  // d'etape par le crochet), puis on y va. En consultation, le lien suffit.
  const [suivante, setSuivante] = useState(false)
  useEffect(() => {
    if (suivante && cr.phase >= 2) naviguer(versEtape(id, 3), { state: { depuis, atteinte: 2 } })
  }, [suivante, cr.phase])
  function allerALaSuivante(e) {
    if (lectureSeule || !clicSimple(e)) return
    e.preventDefault()
    setPhase(p => Math.max(p, 2))
    setSuivante(true)
  }

  const [prise, setPrise] = useState(null)

  if (erreurOuverture) return <ErreurOuverture fil={fil} message={erreurOuverture} />
  // Ouverte par son adresse avant d'etre atteinte : on reprend ou il faut.
  if (ouvert && !etape.disponible) return <Navigate to={versEtape(id, etapeAReprendre(etapes) + 1)} replace />

  const marquage = marquageDe(b)
  const mq = marques(liste, marquage)
  const nombre = nombreObjectifs(liste, marquage)
  const hierarchie = marquage === 'mixte'
  const modifies = modifiesDepuisOrigine(b)
  const photos = b.photos?.objectifs || []
  const enregistre = enregistreA ? `Enregistré à ${heure(enregistreA)}`
    : commence ? `Enregistré le ${dateModification(b.modifieLe)}` : ''

  const nomDe = (e, i) => {
    const rang = liste.slice(0, i + 1).filter(x => !x.sous).length
    return hierarchie && e.sous ? `Sous-point de l’objectif ${rang}` : `Objectif ${hierarchie ? rang : i + 1}`
  }
  const action = (fait, i, cible) => { if (fait && fait !== liste) { changer(fait); setFocus({ i, cible }) } }

  // Les apercus sont crees une seule fois, hors de la mise a jour (rejouee
  // en mode strict) ; ceux qui n'ont plus de place sont liberes (le
  // rejouer est sans effet).
  const ajouterPhotos = fichiers => {
    const neuves = photosApresAjout(photos, fichiers).slice(photos.length)
    if (!neuves.length) return
    maj(v => {
      const { photos: suite, ecartees } = fusionPhotos(v.photos?.objectifs, neuves)
      ecartees.forEach(p => URL.revokeObjectURL(p.apercu))
      return { photos: { ...(v.photos || {}), objectifs: suite } }
    })
  }
  const retirerPhoto = idPhoto => {
    const cible = photos.find(p => p.id === idPhoto)
    if (cible?.apercu?.startsWith('blob:')) URL.revokeObjectURL(cible.apercu)
    maj(v => ({ photos: { ...(v.photos || {}), objectifs: (v.photos?.objectifs || []).filter(p => p.id !== idPhoto) } }))
  }
  const retablir = () => changer(elementsDe(b.objectifsOrigine))

  return (
    <CadreModule fil={fil} className="cre">
      <AlertesCompteRendu cr={cr} module />
      <LectureSeule.Provider value={lectureSeule}>
        <div className="cre-cols">
          <section className="crm-carte cre-carte" aria-labelledby="cre-titre">
            <AnnonceChargement enCours={!ouvert} texte="Chargement du compte rendu…" />
            <div className="cre-entete" ref={entete}>
              <h1 id="cre-titre" ref={h1} tabIndex={-1}>Étape 2 sur {etapes.length} · {etape.titre}</h1>
              {ouvert && <BadgeStatut statut={BADGE_ETAPE[etape.statut] || 'a_rediger'}>{etape.libelle}</BadgeStatut>}
              <p className="cre-enregistre">{enregistre && <><Coche /> {enregistre}</>}</p>
              <AnnonceEnregistrement saisieA={saisieA} enregistreA={enregistreA} />
            </div>

            {!ouvert || !elements ? (
              <div className="crp-attente">
                {[0, 1, 2].map(i => <span key={i} className="crm-squelette" />)}
              </div>
            ) : (
              <>
                <section className="cre-bloc" aria-labelledby="cro-objectifs">
                  <div className="cre-bh">
                    <h2 id="cro-objectifs">Les objectifs pédagogiques</h2>
                    <BadgeStatut statut="a_rediger">
                      {nombre ? `${nombre} objectif${nombre > 1 ? 's' : ''}` : 'Aucun objectif'}
                    </BadgeStatut>
                    {modifies !== null && (
                      <span className="cre-note cre-pousse">
                        {modifies ? 'Modifiés depuis la fiche catalogue' : 'Repris de la fiche catalogue'}
                        {modifies && !lectureSeule && (
                          <><span aria-hidden="true"> · </span>
                            <button type="button" className="cro-lien" aria-label="Rétablir la fiche catalogue"
                              onClick={retablir}>Rétablir</button></>
                        )}
                      </span>
                    )}
                  </div>

                  <fieldset className="cre-champs cro-barre" disabled={lectureSeule}
                    aria-labelledby="cro-marquage" aria-describedby="cro-marquage-note">
                    <span className="cro-barre-l" id="cro-marquage">Présentation dans le rapport</span>
                    <div className="cre-seg">
                      {MARQUAGES.map(m => (
                        <label key={m.valeur}>
                          <input type="radio" name="cro-marquage" value={m.valeur} checked={marquage === m.valeur}
                            onChange={() => maj({ marquageObjectifs: m.valeur })} />
                          <span>{m.libelle}</span>
                        </label>
                      ))}
                    </div>
                    <span className="cre-note" id="cro-marquage-note">{MARQUAGES.find(m => m.valeur === marquage).note}</span>
                  </fieldset>

                  {liste.length === 0 && lectureSeule && <p className="cre-texte">Aucun objectif.</p>}
                  {liste.length > 0 && (
                    <ol className="cro-lignes" ref={ol} aria-labelledby="cro-objectifs">
                      {liste.map((e, i) => {
                        const nom = nomDe(e, i)
                        const quoi = e.texte.trim() || nom.toLowerCase()
                        const sous = hierarchie && e.sous
                        const premier = i === 0
                        const dernier = i === liste.length - 1
                        return (
                          <li key={e.uid} className={`cro-ligne${sous ? ' cro-ligne--sous' : ''}${prise === i ? ' cro-ligne--prise' : ''}`}
                            onDragOver={ev => { if (prise !== null) ev.preventDefault() }}
                            onDrop={ev => { ev.preventDefault(); if (prise !== null) action(deplace(liste, prise, i), i, '.cro-saisie'); setPrise(null) }}>
                            {!lectureSeule ? (
                              <span className="cro-poignee" draggable aria-hidden="true" title="Glisser pour déplacer"
                                onDragStart={ev => { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', ''); setPrise(i) }}
                                onDragEnd={() => setPrise(null)}><Poignee /></span>
                            ) : <span />}
                            <span className="cro-marque" aria-hidden="true">{mq[i]}</span>
                            <input className="cro-saisie" value={e.texte} aria-label={nom} readOnly={lectureSeule}
                              placeholder={sous ? 'Sous-point' : 'Objectif'}
                              onChange={ev => changer(avecTexte(liste, i, ev.target.value))} />
                            {!lectureSeule && (
                              <span className="cro-actions">
                                {hierarchie && (
                                  <button type="button" className="cro-ib" aria-disabled={premier && !e.sous}
                                    aria-label={`${e.sous ? 'Remettre en objectif' : 'Décaler en sous-point'} : ${quoi}`}
                                    data-tip={e.sous ? 'Remettre en objectif' : 'Décaler en sous-point'}
                                    onClick={() => !(premier && !e.sous) && action(decale(liste, i), i, '.cro-ib:nth-child(1)')}>
                                    {e.sous ? <Remonter /> : <Decaler />}
                                  </button>
                                )}
                                <button type="button" className="cro-ib cro-monter" aria-disabled={premier}
                                  aria-label={`Monter : ${quoi}`} data-tip="Monter"
                                  onClick={() => !premier && action(deplace(liste, i, i - 1), i - 1, '.cro-monter')}><Haut /></button>
                                <button type="button" className="cro-ib cro-descendre" aria-disabled={dernier}
                                  aria-label={`Descendre : ${quoi}`} data-tip="Descendre"
                                  onClick={() => !dernier && action(deplace(liste, i, i + 1), i + 1, '.cro-descendre')}><Bas /></button>
                                <button type="button" className="cro-ib cro-ib--retirer" aria-label={`Retirer : ${quoi}`}
                                  data-tip="Retirer"
                                  onClick={() => action(retire(liste, i), Math.max(0, i - 1), '.cro-saisie')}><Croix /></button>
                              </span>
                            )}
                          </li>
                        )
                      })}
                    </ol>
                  )}
                  {!lectureSeule && (
                    <button type="button" className="cro-ajout" ref={ajout}
                      onClick={() => action(ajoute(liste), liste.length, '.cro-saisie')}>
                      <span aria-hidden="true">+</span>Ajouter un objectif
                    </button>
                  )}
                </section>

                <section className="cre-bloc" aria-labelledby="cro-photos">
                  <div className="cre-bh">
                    <h2 id="cro-photos">Photos</h2>
                    <span className="cre-note">Facultatif · {MAX_PHOTOS} au plus</span>
                  </div>
                  <p className="cre-texte">Affichées à droite des objectifs. Disposition, légendes et recadrage : à l’étape 5 · Rapport.</p>
                  <fieldset className="cre-champs" disabled={lectureSeule}>
                    <legend className="crm-vh">Photos des objectifs</legend>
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
                      {!lectureSeule && photos.length < MAX_PHOTOS && (
                        <li>
                          <label className="cre-photo-ajout">
                            <span aria-hidden="true">+</span>Ajouter
                            <input type="file" accept="image/*" multiple className="crm-vh"
                              aria-label={`Ajouter des photos (${MAX_PHOTOS - photos.length} encore possible${MAX_PHOTOS - photos.length > 1 ? 's' : ''})`}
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
              {ouvert && (!lectureSeule || etapes[2].disponible) && (
                <Link className="crm-btn crm-btn--s cre-suivante" to={versEtape(id, 3)} state={{ depuis }}
                  onClick={allerALaSuivante} aria-label={`Étape suivante : ${etapes[2].court}`}>
                  Étape suivante <span aria-hidden="true">›</span></Link>
              )}
            </div>
          </section>

          {ouvert && (
            <div className="cre-cote">
              <CarteContexte id={id} code={code} titre={titre} statut={statut} etapes={etapes}
                courante={1} depuis={depuis} />
            </div>
          )}
        </div>
      </LectureSeule.Provider>
    </CadreModule>
  )
}
