import { useRef, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import usePageEvaluation from '../hooks/usePageEvaluation'
import useClasseursEvaluation from '../hooks/useClasseursEvaluation'
import CadreModule from '../components/cr/CadreModule'
import BadgeStatut from '../components/cr/BadgeStatut'
import AnnonceChargement from '../components/cr/AnnonceChargement'
import CarteContexte from '../components/cr/CarteContexte'
import AlertesCompteRendu from '../components/cr/AlertesCompteRendu'
import AnnonceEnregistrement from '../components/cr/AnnonceEnregistrement'
import ErreurOuverture from '../components/cr/ErreurOuverture'
import Confirmer from '../components/cr/Confirmer'
import { Icone } from '../components/cr/BlocAppel'
import {
  ActionsBloc, BandeauAnnuler, SommaireEvaluations, SyntheseChiffres, useModeBloc,
} from '../components/cr/BlocEvaluation'
import MenuExcel from '../components/compte-rendu/MenuExcel'
import SaisieCertification from '../components/compte-rendu/SaisieCertification'
import { LectureSeule } from '../components/compte-rendu/lectureSeule'
import { estCertification } from '../utils/certification'
import { versAvis } from '../utils/adressesModule'
import {
  COLONNES_NOTES, baremesDe, calculer, convertirNote, horsBareme, nettoyerNote, seuilDe,
} from '../utils/baremeCfao'
import {
  chiffresNotes, etatAvis, etatLigneNote, etatNotes, initialesDe, moyenneAuBareme, noteFinale,
  piedValides, presentsDe, progresEnPoints,
} from '../utils/etapeEvaluations'

export const Coche = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
)

const virgule = v => String(v).replace('.', ',')
const rempli = v => String(v ?? '').trim() !== ''
const nomDe = p => `${p.prenom || ''} ${p.nom || ''}`.trim()

// Les trois epreuves, dans l'ordre du tableau v115.
const EPREUVES = [
  { ...COLONNES_NOTES[0], titre: 'Entrée', moyenne: 'entree' },
  { ...COLONNES_NOTES[1], titre: 'Sortie théorie', moyenne: 'sortieTheorique' },
  { ...COLONNES_NOTES[2], titre: 'Pratique', moyenne: 'sortiePratique' },
]

/**
 * Un nombre entier saisi au clavier (seuil, bareme) : le texte reste libre
 * pendant la frappe et n'est retenu qu'en quittant le champ (ou Entree),
 * s'il est entre `min` et `max`.
 */
function ChampEntier({ valeur, onValider, min, max, ...attributs }) {
  const [texte, setTexte] = useState(null)
  function valider() {
    if (texte == null) return
    const n = Number(texte)
    if (texte !== '' && n >= min && n <= max && n !== valeur) onValider(n)
    setTexte(null)
  }
  return (
    <input className="crn-in crn-in--court" type="text" inputMode="numeric" {...attributs}
      value={texte ?? String(valeur)}
      onChange={e => setTexte(e.target.value.replace(/\D/g, '').slice(0, 3))}
      onBlur={valider} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
  )
}

/**
 * Etape 4 d'un compte rendu, premiere page (`/compte-rendu/:id/notes`,
 * maquette v115 Notes) : les notes des tests, ou des modules pour une
 * certification. Complet, le bloc se replie sur sa synthese (Voir /
 * Modifier). Les notes s'enregistrent au fil de la saisie.
 */
export default function EtapeNotes() {
  const pg = usePageEvaluation('Les notes des tests', 'notes')
  const { id, cr, b, pret, code, titre, statut, etapes, pageCr, depuis, fil, h1, entete, enregistre, ailleurs } = pg
  const { session, synthese, erreurOuverture, lectureSeule } = cr
  const certif = estCertification(b)
  const presents = presentsDe(b)
  const baremes = baremesDe(b)
  const pct = !!b.notesEnPourcentage
  const seuil = seuilDe(b)
  const etat = etatNotes(b, synthese, certif)
  const avis = etatAvis(b)
  const { mode, choisir, saisir } = useModeBloc(etat.complet, lectureSeule)
  const maj = patch => { saisir(); pg.maj(patch) }

  const { menuClasseurs, exportEnCours, fichierImport, importer, importInfo, setImportInfo } = useClasseursEvaluation({
    brouillon: b, maj, session, onEnregistrer: cr.sauver,
  })

  // Effacer se rattrape : le bandeau garde les notes d'avant et « Annuler »
  // les remet. `reinitialiseLe` fait enregistrer le brouillon meme vide.
  const [annulable, setAnnulable] = useState(null)
  const [confirmer, setConfirmer] = useState(false)
  const boutonEffacer = useRef(null)
  const sansNotes = p => (certif
    ? { ...p, notesModules: {}, elearning: {} }
    : { ...p, entreeBrut: '', sortieTheoBrut: '', sortiePratBrut: '' })
  function effacerNotes(p) {
    setAnnulable({
      texte: p ? `Notes de ${nomDe(p)} effacées.` : 'Toutes les notes sont effacées.',
      avant: { participants: b.participants },
    })
    maj(v => ({
      participants: v.participants.map(x => ((p ? x.id === p.id : x.present !== false) ? sansNotes(x) : x)),
      reinitialiseLe: new Date().toISOString(),
    }))
  }
  function annuler() {
    if (!annulable) return
    maj(annulable.avant)
    setAnnulable(null)
  }

  if (erreurOuverture) return <ErreurOuverture fil={fil} message={erreurOuverture} />
  if (ailleurs) return <Navigate to={ailleurs} replace />

  const modifier = (idP, champ, valeur) => maj(v => ({
    participants: v.participants.map(p => (p.id === idP ? { ...p, [champ]: nettoyerNote(valeur) } : p)),
  }))
  const majBareme = (cle, n) => maj({ baremes: { ...baremesDe({ baremes: b.baremes }), [cle]: n } })
  // Passer des points au pourcentage convertit les notes deja saisies.
  function basculer(vers) {
    if (vers === pct) return
    const points = baremesDe({ baremes: b.baremes })
    maj(v => ({
      notesEnPourcentage: vers,
      participants: (v.participants || []).map(p => {
        const q = { ...p }
        for (const col of COLONNES_NOTES) {
          const max = points[col.bareme]
          q[col.champ] = vers ? convertirNote(p[col.champ], max, 100) : convertirNote(p[col.champ], 100, max)
        }
        return q
      }),
    }))
  }

  const aDesNotes = presents.some(p => (certif
    ? Object.values(p.notesModules || {}).some(rempli) || Object.values(p.elearning || {}).some(rempli)
    : [p.entreeBrut, p.sortieTheoBrut, p.sortiePratBrut].some(rempli)))
  const chiffres = chiffresNotes(synthese, certif)
  const valides = certif ? (synthese.reussis ?? 0) : synthese.saisis - (synthese.enRetrait ?? 0)
  const saisie = mode === 'modifier'
  const unite = e => (pct ? '%' : `/${virgule(baremes[e.bareme])}`)
  const sur = e => (pct ? 'en pourcentage' : `sur ${virgule(baremes[e.bareme])}`)

  const tableau = (
    <div className="crn-tbw">
      <table className="crn-tb">
        <caption className="crm-vh">Les notes de chaque stagiaire</caption>
        <thead>
          <tr className="crn-bareme">
            <th scope="row">
              <span className="crn-bareme-h">
                <span>Barème</span>
                <span className="crn-seg" role="group" aria-label="Saisie des notes">
                  <button type="button" aria-pressed={!pct} onClick={() => basculer(false)}>Points</button>
                  <button type="button" aria-pressed={pct} onClick={() => basculer(true)}>%</button>
                </span>
              </span>
            </th>
            {EPREUVES.map(e => (
              <td key={e.bareme} className="crn-c">
                {pct ? <span className="crn-cent">100 %</span> : (
                  <span className="crn-sfx">
                    <ChampEntier valeur={baremes[e.bareme]} min={1} max={200} aria-label={`Note maximale, ${e.titre}`}
                      onValider={n => majBareme(e.bareme, n)} />
                    <span className="crn-u" aria-hidden="true">pts</span>
                  </span>
                )}
              </td>
            ))}
            <td colSpan={2} className="crn-bareme-n">{pct ? 'Notes saisies en pourcentage' : 'Note maximale de chaque épreuve'}</td>
          </tr>
          <tr>
            <th scope="col" className="crn-qui-h">
              Stagiaires <BadgeStatut statut={etat.badge.statut}>{etat.badge.libelle}</BadgeStatut>
            </th>
            {EPREUVES.map(e => (
              <th key={e.champ} scope="col" className="crn-c">{e.titre} <span className="crn-hu">{unite(e)}</span></th>
            ))}
            <th scope="col" className="crn-c">Progrès</th>
            <th scope="col">Note finale</th>
          </tr>
        </thead>
        <tbody>
          {presents.map(p => {
            const nom = nomDe(p)
            const c = calculer(p, baremes, seuil)
            const ligne = etatLigneNote(p, c)
            return (
              <tr key={p.id}>
                <th scope="row">
                  <span className="crn-qui"><span className="cra-av" aria-hidden="true">{initialesDe(p)}</span>{nom}</span>
                </th>
                {EPREUVES.map(e => {
                  const max = baremes[e.bareme]
                  const faux = horsBareme(p[e.champ], max)
                  const aCompleter = e.champ !== 'entreeBrut' && ligne.ton === 'attente' && !rempli(p[e.champ])
                  const idErreur = `crn-err-${p.id}-${e.champ}`
                  return (
                    <td key={e.champ} className="crn-c">
                      <span className="crn-sfx">
                        <input id={`note-${p.id}-${e.champ}`} type="text" inputMode="decimal"
                          className={`crn-in${aCompleter ? ' crn-in--manque' : ''}`}
                          value={p[e.champ] ?? ''} onChange={ev => modifier(p.id, e.champ, ev.target.value)}
                          aria-label={`${e.titre} ${sur(e)}, ${nom}${aCompleter ? ', à compléter' : ''}`}
                          aria-invalid={faux || undefined} aria-describedby={faux ? idErreur : undefined} />
                        <span className="crn-u" aria-hidden="true">{unite(e)}</span>
                      </span>
                      {faux && <span className="crn-err" id={idErreur} role="alert">Maximum {virgule(max)}{pct ? ' %' : ''}</span>}
                    </td>
                  )
                })}
                <td className="crn-c">
                  <span className={`crn-calc${c.progression == null ? ' crn-calc--na' : c.progression >= 0 ? ' crn-calc--pos' : ' crn-calc--neg'}`}>
                    {progresEnPoints(c.progression)}
                  </span>
                </td>
                <td className="crn-fin">
                  <span className={`crn-calc${c.scoreFinal == null ? ' crn-calc--na' : ''}`}>{noteFinale(c.scoreFinal)}</span>
                  {ligne.manque.length > 0 && <span className="crm-vh"> : manque {ligne.manque.join(' et ')}</span>}
                  {ligne.ton && <span className={`crn-v crn-v--${ligne.ton}`}>{ligne.libelle}</span>}
                </td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Moyenne du groupe</th>
            {EPREUVES.map(e => (
              <td key={e.champ} className="crn-c">
                <span className="crn-sfx"><span className="crn-gv">{moyenneAuBareme(synthese[e.moyenne], baremes[e.bareme])}</span>
                  <span className="crn-u">{unite(e)}</span></span>
              </td>
            ))}
            <td className="crn-c">{progresEnPoints(synthese.progression)}</td>
            <td className="crn-fin">
              <span className="crn-calc">{noteFinale(synthese.scoreFinal)}</span>
              <span className="crn-gsub">{piedValides(valides, synthese.saisis)}</span>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  )

  return (
    <CadreModule fil={fil} className="cre crn">
      <AlertesCompteRendu cr={cr} module />
      <LectureSeule.Provider value={lectureSeule || !saisie}>
        <div className="cre-cols">
          <section className="crm-carte cre-carte" aria-labelledby="crn-titre">
            <AnnonceChargement enCours={!pret} texte="Chargement des notes…" />
            <div className="cre-entete" ref={entete}>
              <h1 id="crn-titre" ref={h1} tabIndex={-1}>Étape 4 sur 5 · Les notes des tests</h1>
              {pret && <BadgeStatut statut={etat.badge.statut} />}
              <p className="cre-enregistre">{enregistre && <><Coche /> {enregistre}</>}</p>
              <AnnonceEnregistrement saisieA={pg.saisieA} enregistreA={cr.enregistreA} />
            </div>

            {!pret ? (
              <div className="crp-attente">{[0, 1, 2].map(i => <span key={i} className="crm-squelette" />)}</div>
            ) : (
              <section className="cre-bloc" aria-labelledby="crn-bloc">
                <div className="cre-bh">
                  <h2 id="crn-bloc" tabIndex={-1}>Les notes</h2>
                  <BadgeStatut statut={etat.badge.statut}>{etat.badge.libelle}</BadgeStatut>
                  <ActionsBloc complet={etat.complet} lecture={lectureSeule} mode={mode} choisir={choisir}
                    controle="crn-corps" />
                </div>

                {!presents.length && <p className="cre-texte">Aucun stagiaire présent : rien à noter.</p>}

                {presents.length > 0 && mode === null && (
                  <SyntheseChiffres libelle="Synthèse des notes" chiffres={[
                    { libelle: 'Notes saisies', valeur: chiffres.notes, ton: etat.complet ? 'ok' : 'cours' },
                    { libelle: 'Moyenne du groupe', valeur: noteFinale(chiffres.moyenne),
                      ton: chiffres.moyenne == null ? 'nul' : chiffres.moyenne >= seuil ? 'ok' : 'cours' },
                    { libelle: `Validés au seuil (${seuil} %)`, valeur: chiffres.valides,
                      ton: !synthese.saisis ? 'nul' : valides === synthese.saisis ? 'ok' : 'cours' },
                  ]} />
                )}

                {presents.length > 0 && mode !== null && (
                  <div id="crn-corps" className="crn-corps">
                    {saisie && (
                      <div className="crn-outils">
                        <p className="cre-texte crn-consigne">
                          {certif ? 'Recopiez la note de chaque module, pour chaque candidat.'
                            : 'Recopiez les notes des copies ; le progrès et la note finale (moyenne de la sortie théorie et de la pratique) se calculent.'}
                        </p>
                        <span className="crn-reglages">
                          <label className="crn-seuil" htmlFor="crn-seuil">Seuil de réussite</label>
                          <ChampEntier id="crn-seuil" valeur={seuil} min={1} max={100} onValider={n => maj({ seuil: n })} />
                          <span aria-hidden="true">%</span>
                          <span className="crn-sep" aria-hidden="true" />
                          <MenuExcel className="crm-btn crm-btn--s crm-btn--sm crn-excel" libelle="Excel"
                            disabled={exportEnCours}
                            choix={[
                              { libelle: 'Importer un fichier Excel', detail: 'Résultats ou évaluation, reconnu automatiquement',
                                action: () => fichierImport.current?.click() },
                              { groupe: 'Télécharger en Excel' }, ...menuClasseurs(false),
                              { groupe: 'Télécharger un modèle vide' }, ...menuClasseurs(true),
                            ]} />
                          <input ref={fichierImport} type="file" hidden
                            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                            onChange={e => { importer(e.target.files?.[0]); e.target.value = '' }} />
                        </span>
                      </div>
                    )}
                    {exportEnCours && <p className="cre-note" role="status">Préparation du fichier Excel…</p>}
                    {importInfo && (
                      <p className={`crv-bandeau${importInfo.ok ? '' : ' crv-bandeau--ko'}`} role="status">
                        <span>{importInfo.texte}</span>
                        <button type="button" className="crv-bandeau-x" aria-label="Masquer" onClick={() => setImportInfo(null)}>
                          <Icone nom="croix" />
                        </button>
                      </p>
                    )}
                    <BandeauAnnuler annulable={annulable} onAnnuler={annuler} onFermer={() => setAnnulable(null)} />

                    <fieldset className="cre-champs crn-champs" disabled={!saisie}>
                      <legend className="crm-vh">{saisie ? 'Saisie des notes' : 'Les notes, en consultation'}</legend>
                      {certif ? <SaisieCertification brouillon={b} maj={maj} onEffacer={effacerNotes} /> : tableau}
                    </fieldset>

                    {saisie && (
                      <div className="cra-pied">
                        <small className="cre-note">Les notes s’enregistrent au fil de la saisie.</small>
                        <button ref={boutonEffacer} type="button" className="crm-btn crm-btn--s crm-btn--sm cra-act"
                          disabled={!aDesNotes} onClick={() => setConfirmer(true)}>
                          <Icone nom="corbeille" />Effacer toutes les notes
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </section>
            )}

            <div className="cre-pied">
              <Link className="crm-btn crm-btn--p" to={pageCr}>Revenir à {code}</Link>
              {pret && (
                <Link className="crm-btn crm-btn--s cre-suivante" to={versAvis(id)} state={{ depuis }}
                  aria-label="Suite de l’étape 4 : l’avis des stagiaires">
                  L’avis des stagiaires <span aria-hidden="true">›</span></Link>
              )}
            </div>
          </section>

          {pret && (
            <div className="cre-cote">
              <CarteContexte id={id} code={code} titre={titre} statut={statut} etapes={etapes} courante={3} depuis={depuis}>
                <SommaireEvaluations id={id} notes={etat.badge} avis={avis.badge} affiche="notes" depuis={depuis} />
              </CarteContexte>
            </div>
          )}
        </div>
      </LectureSeule.Provider>
      <Confirmer ouvert={confirmer} retour={boutonEffacer} onAnnuler={() => setConfirmer(false)}
        onConfirmer={() => { setConfirmer(false); effacerNotes(null) }}
        titre="Effacer toutes les notes ?" action="Effacer"
        texte={`Les notes des ${presents.length} stagiaires seront effacées. Les questionnaires ne sont pas touchés, et vous pourrez annuler juste après.`} />
    </CadreModule>
  )
}
