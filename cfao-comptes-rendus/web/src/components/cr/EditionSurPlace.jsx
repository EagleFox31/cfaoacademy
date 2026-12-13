import { useEffect, useRef, useState } from 'react'
import useRedactionRapport from '../../hooks/useRedactionRapport'
import EditeurParticipants from '../compte-rendu/EditeurParticipants'
import EditeurJournee, { MAX_PHOTOS_JOUR } from '../compte-rendu/EditeurJournee'
import EditeurBilan from '../compte-rendu/EditeurBilan'
import RemarquesResultats from '../compte-rendu/RemarquesResultats'
import BoutonsRedaction, { AlertePerime } from '../compte-rendu/BoutonsRedaction'
import { MAX_PHOTOS, idDisposition, modeLegende as modeLegendeDe } from '../../data/dispositions_photos'
import { chiffresSuffisants, formateursInitiaux } from '../../utils/pagesRapport'
import { photosApresAjout } from '../../utils/etapeObjectifs'
import { apercusLocaux, champsSurPlace, editionModifiee, issueEdition } from '../../utils/editionSurPlace'
import '../../styles/compte-rendu.css'

/** L'aide du pied de formulaire (v115) : ce qui ne se modifie pas ici. */
const AIDE = { sousTitre: 'Titre, dates, lieu et formateurs viennent de l’étape 1.' }

const Croix = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"
    strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
)

/**
 * « En modification » (v115 `RapportEdition`) : le formulaire d'une page du
 * rapport, ouvert sous le bandeau de sa carte. On y modifie ce qui se fait
 * sur place (sous-titre, photos, remarques, bilan, appreciation) sur une
 * copie du compte rendu : « Enregistrer » envoie ce qui a change, la croix
 * ferme sans rien ecrire. Quel que soit le chemin de fermeture (croix,
 * « En modification », page retiree, lecture seule…), le demontage libere
 * les apercus locaux que plus rien ne montre.
 */
export default function EditionSurPlace({ carte, b, session, sortante = false, onEnregistrer, onFermer, onModifie }) {
  const [original] = useState(b)
  const [ed, setEd] = useState(b)
  const maj = patch => setEd(v => ({ ...v, ...(typeof patch === 'function' ? patch(v) : patch) }))

  // Tous les apercus passes par la copie, et l'issue retenue.
  const vus = useRef(new Set())
  const sortie = useRef({ ed: b, enregistrer: false })
  useEffect(() => {
    apercusLocaux(ed).forEach(u => vus.current.add(u))
    sortie.current.ed = ed
  }, [ed])
  // La page sait si fermer sans enregistrer perdrait quelque chose.
  useEffect(() => { onModifie?.(editionModifiee(original, ed)) }, [ed, original, onModifie])
  useEffect(() => () => {
    const { ed: edite, enregistrer } = sortie.current
    issueEdition({ original, edite, vus: vus.current, enregistrer }).liberer.forEach(u => URL.revokeObjectURL(u))
  // Au demontage seulement : `original` ne change pas.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const { redaction, majTexte } = useRedactionRapport(ed, maj, session)
  const page = carte.page
  const champs = champsSurPlace(carte.cle)
  const textes = ed.textes || {}
  const valeur = (cle, defaut) => textes[`${page.cle}.${cle}`] ?? defaut
  const titreId = `crr-ed-t-${carte.cle}`

  // Le premier champ recoit le focus a l'ouverture (le titre s'il n'y en a pas).
  const cadre = useRef(null)
  useEffect(() => {
    const el = cadre.current
    const champ = el?.querySelector('.crr-ed-b input:not([type="file"]):not([hidden]), .crr-ed-b textarea')
    ;(champ || el?.querySelector('h4'))?.focus()
  }, [])

  // Les photos de la page (jour, bilan), comme dans l'assistant.
  const rubrique = page.rubrique
  const photos = (rubrique && ed.photos?.[rubrique]) || []
  const plafond = /^jour-\d+$/.test(rubrique || '') ? MAX_PHOTOS_JOUR : MAX_PHOTOS
  const majPhotos = suite => maj(v => ({ photos: { ...(v.photos || {}), [rubrique]: suite(v.photos?.[rubrique] || []) } }))
  const majPhoto = (idPhoto, patch) => majPhotos(l => l.map(p => (p.id === idPhoto ? { ...p, ...patch } : p)))
  const propsPhotos = rubrique ? {
    photos,
    disposition: idDisposition(ed.dispositions?.[rubrique]),
    modeLegende: modeLegendeDe(ed, rubrique),
    legende: ed.legendes?.[page.cle],
    onModeLegende: m => maj(v => ({ modesLegende: { ...(v.modesLegende || {}), [rubrique]: m } })),
    onLegende: t => maj(v => ({ legendes: { ...(v.legendes || {}), [page.cle]: t } })),
    // Les apercus se creent ici, hors de la mise a jour (qu'un rejeu de React
    // ne cree pas de blob perdu).
    onAjouter: f => {
      const suite = photosApresAjout(photos, f, undefined, undefined, plafond)
      majPhotos(() => suite)
    },
    onRetirer: idPhoto => majPhotos(l => l.filter(p => p.id !== idPhoto)),
    onReordonner: suite => majPhotos(() => suite),
    onDisposition: d => maj(v => ({ dispositions: { ...(v.dispositions || {}), [rubrique]: d } })),
    onLegender: (idPhoto, t) => majPhoto(idPhoto, { legende: t }),
    onCadrer: (idPhoto, c) => majPhoto(idPhoto, { cadrage: c }),
  } : {}

  // Pendant la sortie, le formulaire ne fait plus rien (clavier compris).
  function fermer() {
    if (!sortante) onFermer(false)
  }
  function enregistrer() {
    if (sortante) return
    const { patch } = issueEdition({ original, edite: ed, vus: vus.current, enregistrer: true })
    sortie.current = { ed, enregistrer: true }
    if (patch) onEnregistrer(patch)
    onFermer(true)
  }

  const ficheBloc = champs === 'appreciation' ? page.blocs?.[0] : null
  const cleAppreciation = ficheBloc && `${page.cle}.${ficheBloc.cle}`

  return (
    <section className={`crr-ed${sortante ? ' crr-ed--sortie' : ''}`} ref={cadre} aria-labelledby={titreId} id={`crr-ed-${carte.cle}`}>
      <div className="crr-ed-h">
        <h4 id={titreId} tabIndex={-1}>Modifier la page {carte.n} · {carte.titre}</h4>
        <button type="button" className="crr-ed-x" aria-label="Fermer sans enregistrer" onClick={fermer}><Croix /></button>
      </div>

      <div className="crr-ed-b">
        {champs === 'sousTitre' && (
          <label className="cr-field">
            <span className="cr-field-label">Sous-titre <span className="cr-obj-facultatif">facultatif</span></span>
            <input className="cr-input" value={valeur('sousTitre', page.sousTitre || '')}
              placeholder="Rien à préciser"
              onChange={e => majTexte(`${page.cle}.sousTitre`, e.target.value)} />
          </label>
        )}

        {champs === 'participants' && (
          <EditeurParticipants
            formateurs={ed.formateurs || formateursInitiaux(session)}
            stagiaires={(ed.participants || []).filter(p => p.present !== false)}
            photoGroupe={ed.photoGroupe}
            seulementPhotos sansLiberation
            onFormateurs={v => maj({ formateurs: v })}
            onPhotoGroupe={v => maj({ photoGroupe: v })} />
        )}

        {champs === 'photos' && (
          <EditeurJournee seulementPhotos jour={Number(page.cle.slice(5))} journee={ed.jours?.[page.cle.slice(5)]}
            onJournee={() => {}} {...propsPhotos} />
        )}

        {champs === 'remarques' && (
          <RemarquesResultats cle={page.cle} valeur={valeur} onTexte={majTexte} redaction={redaction} />
        )}

        {champs === 'bilan' && (
          <EditeurBilan blocs={page.blocs} textes={textes} onTexte={majTexte} redaction={redaction} {...propsPhotos} />
        )}

        {ficheBloc && (
          <div className="cr-fiche-appreciation">
            <div className="cr-redac-entete">
              <label className="cr-field-label" htmlFor={`crr-ap-${page.cle}`}>{ficheBloc.titre}</label>
              <BoutonsRedaction
                aTexte={!!String(valeur(ficheBloc.cle, ficheBloc.texte) || '').trim()}
                enCours={redaction.redigeant === cleAppreciation}
                desactive={!chiffresSuffisants(page.calcul)}
                raison="Saisissez d’abord les notes (étape 4)"
                onRediger={() => redaction.proposer(page, ficheBloc.cle)}
                peutAnnuler={cleAppreciation in redaction.avant}
                onAnnuler={() => redaction.annuler(cleAppreciation)} />
            </div>
            <textarea id={`crr-ap-${page.cle}`} className="cr-textarea cr-res-texte"
              value={valeur(ficheBloc.cle, ficheBloc.texte)}
              placeholder="Ce que ce stagiaire maîtrise, ce qu’il doit travailler"
              onChange={e => majTexte(cleAppreciation, e.target.value)} />
            <AlertePerime cle={cleAppreciation} redaction={redaction}
              onRediger={() => redaction.proposer(page, ficheBloc.cle)} />
            {redaction.panne && (
              <p className="cr-redac-panne">Le service de rédaction ne répond pas : écrivez l’appréciation, ou réessayez.</p>
            )}
            {page.sousTitre && <p className="crr-ed-aide">Notes reprises de l’étape 4 : {page.sousTitre}.</p>}
          </div>
        )}
      </div>

      <div className="crr-ed-a">
        <p className="crr-ed-aide" role="status">
          {redaction.redigeant ? 'Rédaction en cours…' : AIDE[champs] || ''}
        </p>
        <button type="button" className="crm-btn crm-btn--p crm-btn--sm" onClick={enregistrer} disabled={!!redaction.redigeant}>
          Enregistrer</button>
      </div>
    </section>
  )
}
