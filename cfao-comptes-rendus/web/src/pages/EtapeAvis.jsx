import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import usePageEvaluation from '../hooks/usePageEvaluation'
import CadreModule from '../components/cr/CadreModule'
import BadgeStatut from '../components/cr/BadgeStatut'
import AnnonceChargement from '../components/cr/AnnonceChargement'
import CarteContexte from '../components/cr/CarteContexte'
import AlertesCompteRendu from '../components/cr/AlertesCompteRendu'
import AnnonceEnregistrement from '../components/cr/AnnonceEnregistrement'
import ErreurOuverture from '../components/cr/ErreurOuverture'
import { ActionsBloc, SommaireEvaluations, SyntheseChiffres, useModeBloc } from '../components/cr/BlocEvaluation'
import { LectureSeule } from '../components/compte-rendu/lectureSeule'
import Coche from '../components/cr/Coche'
import { clicSimple, versEtape } from '../utils/adressesModule'
import {
  CRITERES_ACCUEIL, CRITERES_FORMATION, MENTIONS, satisfactionStagiaire,
} from '../utils/satisfactionCfao'
import {
  allerALEtape5, badgeCompte, etatAvis, etatNotes, etatQuestionnaire, initialesDe, phaseApresAvis, presentsDe,
  stagiaireParDefaut,
} from '../utils/etapeEvaluations'
import { estCertification } from '../utils/certification'

const nomDe = p => `${p.prenom || ''} ${p.nom || ''}`.trim()
const pourcent = v => (v == null ? '—' : `${Math.round(v)} %`)
const ETAT_RAIL = { saisi: 'saisi', entame: 'commencé', vide: 'pas commencé' }

/** La couleur de la jauge de satisfaction (barème du classeur). */
const tonJauge = v => (v == null ? '' : v >= 75 ? 'ok' : v >= 50 ? 'moyen' : v >= 25 ? 'peu' : 'ko')

/**
 * L'interrupteur du bloc « Sur l'accueil », pour toute la session (v115) :
 * desactive, le bloc disparait de la page, du taux et du rapport ; les
 * reponses deja saisies sont gardees et reviennent a la reactivation.
 */
export function InterrupteurAccueil({ actif, onBasculer }) {
  return (
    <div className="crv-inter">
      <button type="button" role="switch" aria-checked={actif} className="crv-inter-b"
        aria-describedby="crv-inter-aide" onClick={() => onBasculer(!actif)}>
        <span className="crv-inter-piste" aria-hidden="true"><span className="crv-inter-pastille" /></span>
        <span className="crv-inter-l">Sur l’accueil</span>
      </button>
      <small id="crv-inter-aide" className="crv-inter-aide">
        {actif ? 'Activé : il compte dans la satisfaction et figure dans le rapport.'
          : 'Désactivé, il n’apparaît pas dans le rapport.'}
      </small>
    </div>
  )
}

/**
 * Un questionnaire (« Sur la formation » ou « Sur l'accueil ») d'un
 * stagiaire : une ligne par critere, une mention par colonne, « × » pour
 * effacer une reponse, la satisfaction en pied.
 */
function Questionnaire({ cle, titre, criteres, reponses, p, repondre, facultatif, lecture }) {
  const nom = nomDe(p)
  const n = criteres.filter(c => reponses[c.cle]).length
  const badge = facultatif && !n ? { statut: 'a_rediger', libelle: 'Facultatif' }
    : n === criteres.length ? { statut: 'termine', libelle: `${n} sur ${n}` }
      : { statut: n ? 'en_cours' : 'a_rediger', libelle: `${n} sur ${criteres.length}` }
  const taux = satisfactionStagiaire(reponses)[cle]
  const idTitre = `crv-${cle}`
  return (
    <section className="cre-bloc crv-bloc" aria-labelledby={idTitre}>
      <h4 id={idTitre} className="crm-vh">{titre}</h4>
      <div className="crv-tbw">
        <table className="crv-tb" aria-labelledby={idTitre}>
          <thead>
            <tr>
              <th scope="col" className="crv-hs">
                <span className="crv-hsl">{titre}</span> <BadgeStatut statut={badge.statut}>{badge.libelle}</BadgeStatut>
              </th>
              {MENTIONS.map((m, i) => (
                <th key={m.cle} scope="col" className={`crv-h crv-h--${i}`}>{m.libelle}</th>
              ))}
              <th scope="col"><span className="crm-vh">Effacer</span></th>
            </tr>
          </thead>
          <tbody>
            {criteres.map(c => {
              const choisi = reponses[c.cle]
              const [principal, detail] = c.libelle.split(/ \((.*)\)$/)
              return (
                <tr key={c.cle} className={choisi ? 'crv-ok' : undefined}>
                  <th scope="row">
                    <span className="crv-cl">
                      <span className="crv-tk" aria-hidden="true">✓</span>
                      <span><span className="crv-cm">{principal}</span>{detail && <span className="crv-cd">{detail}</span>}</span>
                    </span>
                  </th>
                  {MENTIONS.map((m, i) => (
                    <td key={m.cle}>
                      <label className={`crv-rc crv-rc--${i}`}>
                        <input type="radio" name={`crv-${p.id}-${c.cle}`} checked={choisi === m.cle}
                          onChange={() => repondre(c.cle, m.cle)} aria-label={`${c.libelle} : ${m.libelle}, ${nom}`} />
                        <span className="crv-rd" aria-hidden="true" />
                      </label>
                    </td>
                  ))}
                  <td className="crv-xc">
                    {choisi && !lecture && (
                      <button type="button" className="crv-rx" aria-label={`Effacer la réponse : ${c.libelle}`}
                        onClick={() => repondre(c.cle, null)}>×</button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={MENTIONS.length + 2}>
                <span className="crv-sat">
                  <span className="crv-sat-l">Satisfaction</span>
                  <span className="crv-jauge" aria-hidden="true">
                    <span className={`crv-jauge-v${taux == null ? '' : ` crv-jauge-v--${tonJauge(taux)}`}`}
                      style={{ width: `${taux ?? 0}%` }} />
                  </span>
                  <b>{pourcent(taux)}</b>
                </span>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}

/**
 * Etape 4 d'un compte rendu, seconde page (`/compte-rendu/:id/avis`,
 * maquette v115 Avis) : les questionnaires de satisfaction, un stagiaire a
 * la fois, choisi dans le rail. Tous saisis, la page se replie sur sa
 * synthese (Voir / Modifier). Les reponses s'enregistrent au fil de la saisie.
 */
export default function EtapeAvis() {
  const pg = usePageEvaluation('L’avis des stagiaires', 'avis')
  const { id, cr, b, pret, code, titre, statut, etapes, pageCr, depuis, fil, h1, entete, enregistre, ailleurs, lieu } = pg
  const { synthese, erreurOuverture, lectureSeule, setPhase } = cr
  const naviguer = useNavigate()
  const presents = presentsDe(b)
  const avis = etatAvis(b)
  const notes = etatNotes(b, synthese, estCertification(b))
  const { mode, choisir, saisir } = useModeBloc(avis.complet, lectureSeule)
  const saisie = mode === 'modifier'

  // Le stagiaire affiche : par defaut le premier dont le questionnaire reste a saisir.
  const [choisiId, setChoisiId] = useState(null)
  const rang = Math.max(0, presents.findIndex(p => p.id === (choisiId ?? stagiaireParDefaut(b))))
  const courant = presents[rang]
  const rail = useRef(null)
  const haut = useRef(null)
  // Le stagiaire choisi, centre dans le rail (sans faire defiler la page) ;
  // venu du bouton du pied, il recoit aussi le focus.
  // Drapeau a usage unique : seul le bouton du pied deplace le focus.
  const focusRail = useRef(false)
  const [recentrer, setRecentrer] = useState(0)
  useEffect(() => {
    const r = rail.current
    const bouton = r?.querySelector('[aria-pressed="true"]')
    if (!bouton) return
    const a = r.getBoundingClientRect()
    const c = bouton.getBoundingClientRect()
    r.scrollTo?.({ left: r.scrollLeft + c.left - a.left - (a.width - c.width) / 2 })
    if (focusRail.current) {
      focusRail.current = false
      bouton.focus({ preventScroll: true })
    }
  }, [rang, mode, recentrer])
  function aller(i, depuisLePied = false) {
    setChoisiId(presents[(i + presents.length) % presents.length].id)
    if (depuisLePied) {
      haut.current?.scrollIntoView?.({ block: 'start' })
      focusRail.current = true
      setRecentrer(n => n + 1)
    }
  }

  // Dernier stagiaire, « Étape suivante » : l'etape 5 est atteinte, puis on y va.
  const [suivante, setSuivante] = useState(false)
  useEffect(() => {
    if (allerALEtape5(suivante, cr.phase)) naviguer(versEtape(id, 5), { state: { depuis } })
  }, [suivante, cr.phase, naviguer, id, depuis])
  function allerALaSuivante(e) {
    if (lectureSeule || !clicSimple(e)) return
    e.preventDefault()
    setPhase(phaseApresAvis)
    setSuivante(true)
  }

  if (erreurOuverture) return <ErreurOuverture fil={fil} message={erreurOuverture} />
  if (ailleurs) return <Navigate to={ailleurs} replace state={lieu?.state} />

  const reponses = (courant && b.satisfaction?.[courant.id]) || {}
  function repondre(critere, mention) {
    saisir()
    // Le questionnaire rempli reste affiche : pas de saut vers le suivant.
    setChoisiId(c => c ?? courant.id)
    pg.maj(v => {
      const toutes = v.satisfaction || {}
      const r = { ...toutes[courant.id] }
      if (mention) r[critere] = mention
      else delete r[critere]
      return { satisfaction: { ...toutes, [courant.id]: r } }
    })
  }

  const dernier = rang === presents.length - 1
  const ouvert = mode !== null && presents.length > 0
  const suivant = presents[(rang + 1) % (presents.length || 1)]
  const precedent = presents[(rang - 1 + presents.length) % (presents.length || 1)]
  const badgeRail = badgeCompte(avis.saisis, avis.effectif)
  const versSuivante = etapes[3].disponible && (!lectureSeule || etapes[4].disponible) && (
    <Link className="crm-btn crm-btn--s cre-suivante" to={versEtape(id, 5)} state={{ depuis }}
      onClick={allerALaSuivante} aria-label={`Étape suivante : ${etapes[4].court}`}>
      Étape suivante <span aria-hidden="true">›</span></Link>
  )

  return (
    <CadreModule fil={fil} className="cre crv">
      <AlertesCompteRendu cr={cr} module />
      <LectureSeule.Provider value={lectureSeule || !saisie}>
        <div className="cre-cols">
          <section className="crm-carte cre-carte" aria-labelledby="crv-titre">
            <AnnonceChargement enCours={!pret} texte="Chargement des questionnaires…" />
            <div className="cre-entete" ref={entete}>
              <h1 id="crv-titre" ref={h1} tabIndex={-1}>Étape 4 sur 5 · L’avis des stagiaires</h1>
              {pret && <BadgeStatut statut={avis.badge.statut} />}
              <p className="cre-enregistre">{enregistre && <><Coche /> {enregistre}</>}</p>
              <AnnonceEnregistrement saisieA={pg.saisieA} enregistreA={cr.enregistreA} />
            </div>

            {!pret ? (
              <div className="crp-attente">{[0, 1, 2].map(i => <span key={i} className="crm-squelette" />)}</div>
            ) : (
              <section className="cre-bloc crv-cadre" aria-labelledby="crv-bloc">
                <div className="crv-cadre-h">
                  <div className="cre-bh">
                    <h2 id="crv-bloc" tabIndex={-1}>Les questionnaires</h2>
                    <BadgeStatut statut={avis.badge.statut}>{avis.badge.libelle}</BadgeStatut>
                    <ActionsBloc complet={avis.complet} lecture={lectureSeule} mode={mode} choisir={choisir}
                      controle="crv-corps" />
                  </div>

                  {!presents.length && <p className="cre-texte">Aucun stagiaire présent : aucun questionnaire.</p>}

                  {presents.length > 0 && mode === null && (
                    <SyntheseChiffres libelle="Synthèse des questionnaires" chiffres={[
                      { libelle: 'Questionnaires', valeur: `${avis.saisis}/${avis.effectif}`, ton: 'ok' },
                      { libelle: 'Satisfaction formation', valeur: pourcent(avis.formation),
                        ton: avis.formation == null ? 'nul' : avis.formation >= 75 ? 'ok' : 'cours' },
                      // Accueil desactive : ni bloc, ni taux.
                      ...(b.sansAccueil ? [] : [{ libelle: 'Satisfaction accueil', valeur: pourcent(avis.accueil),
                        ton: avis.accueil == null ? 'nul' : avis.accueil >= 75 ? 'ok' : 'cours' }]),
                    ]} />
                  )}
                </div>

                {ouvert && (
                  <div id="crv-corps" className="crv-corps">
                    <div className="crv-qh" ref={haut}>
                      <h3 className="crm-vh" aria-live="polite">
                        Questionnaire de {nomDe(courant)}, {rang + 1} sur {presents.length}
                      </h3>
                      <button type="button" className="crv-qn" aria-label={`Stagiaire précédent : ${nomDe(precedent)}`}
                        onClick={() => aller(rang - 1)} disabled={presents.length < 2}>‹</button>
                      <div className="crv-rail" ref={rail} role="group" aria-label="Aller au questionnaire de">
                        {presents.map((p, i) => {
                          const e = etatQuestionnaire(b.satisfaction?.[p.id])
                          return (
                            <button key={p.id} type="button" className={`crv-wb${e === 'saisi' ? ' crv-wb--ok' : ''}`}
                              aria-pressed={i === rang} aria-label={`${nomDe(p)}, ${ETAT_RAIL[e]}`} onClick={() => aller(i)}>
                              <span className="cra-av" aria-hidden="true">{e === 'saisi' ? '✓' : initialesDe(p)}</span>
                              <span className="crv-wn" aria-hidden="true">{nomDe(p)} <span className="crv-wp">{i + 1}/{presents.length}</span></span>
                            </button>
                          )
                        })}
                      </div>
                      <button type="button" className="crv-qn" aria-label={`Stagiaire suivant : ${nomDe(suivant)}`}
                        onClick={() => aller(rang + 1)} disabled={presents.length < 2}>›</button>
                      <span className="crv-qc">
                        <BadgeStatut statut={badgeRail.statut}>{badgeRail.libelle}</BadgeStatut>
                        <span className="crm-vh"> questionnaires saisis</span>
                      </span>
                    </div>
                    <fieldset className="cre-champs crv-champs" disabled={!saisie}>
                      <legend className="crm-vh">
                        {saisie ? `Questionnaire de ${nomDe(courant)}` : `Questionnaire de ${nomDe(courant)}, en consultation`}
                      </legend>
                      <Questionnaire cle="formation" titre="Sur la formation" criteres={CRITERES_FORMATION}
                        reponses={reponses} p={courant} repondre={repondre} lecture={!saisie} />
                      <InterrupteurAccueil actif={!b.sansAccueil} onBasculer={actif => {
                        saisir()
                        pg.maj({ sansAccueil: !actif })
                      }} />
                      {!b.sansAccueil && (
                        <Questionnaire cle="accueil" titre="Sur l’accueil" criteres={CRITERES_ACCUEIL}
                          reponses={reponses} p={courant} repondre={repondre} lecture={!saisie} facultatif />
                      )}
                    </fieldset>
                    {saisie && (
                      <div className="cra-pied crv-pied">
                        <small className="cre-note">Les réponses s’enregistrent au fil de la saisie.</small>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            <div className="cre-pied">
              <Link className="crm-btn crm-btn--p" to={pageCr}>Revenir à {code}</Link>
              {pret && ouvert && !dernier && (
                <button type="button" className="crm-btn crm-btn--s cre-suivante" onClick={() => aller(rang + 1, true)}
                  aria-label={`Stagiaire suivant : ${nomDe(suivant)}`}>
                  Stagiaire suivant <span aria-hidden="true">›</span></button>
              )}
              {pret && (!ouvert || dernier) && versSuivante}
            </div>
          </section>

          {pret && (
            <div className="cre-cote">
              <CarteContexte id={id} code={code} titre={titre} statut={statut} etapes={etapes} courante={3} depuis={depuis}>
                <SommaireEvaluations id={id} notes={notes.badge} avis={avis.badge} affiche="avis" depuis={depuis} />
              </CarteContexte>
            </div>
          )}
        </div>
      </LectureSeule.Provider>
    </CadreModule>
  )
}
