import { useEffect, useRef, useState } from 'react'
import useAppelDuJour from '../../hooks/useAppelDuJour'
import BadgeStatut from './BadgeStatut'
import Confirmer from './Confirmer'
import { TRACE_COCHE } from './Coche'
import {
  adresseJustificatif, choixDe, confirmationPresence, confirmationRetirer, correctionValide, initiales, issueFermeture,
  LIBELLE_SEGMENT, peutJustifier, resumeBlocAppel,
} from '../../utils/appelQuotidien'

const heure = iso => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
const SEGMENT = { present: 'p', retard: 'r', absent: 'a', absent_excuse: 'a' }

/**
 * Le bloc « Présence » de la page d'un jour (recette R4) : badge
 * « Pas commencé / n sur N / Terminé », compte en direct, une ligne par
 * stagiaire. Avant enregistrement, trois segments par stagiaire ; les choix
 * partent seuls et « Enregistrer la présence » la fige (confirmation).
 * Enregistree, elle se replie : « Voir » (une ligne par stagiaire, ou l'on
 * joint les justificatifs, envoyes a « Enregistrer ») et « Modifier »
 * (statuts + motif). « Enregistrer » reste inactif tant que rien n'a change ;
 * un clic ou un focus hors du bloc enregistre et replie (sans motif, ou
 * pendant l'envoi des justificatifs, le clic est retenu). Le focus d'un
 * bouton qui disparait est rendu par `useFocusDeRepli` (page).
 */
export default function BlocAppel({ session, jour, onEnregistre }) {
  const a = useAppelDuJour({ session, jour, onEnregistre, differe: true })
  return <VueBlocAppel a={a} session={session} jour={jour} />
}

/** La vue seule, d'apres l'etat de `useAppelDuJour` (`a`) : rendue telle quelle dans les tests. */
export function VueBlocAppel({ a, session, jour }) {
  const {
    appel, erreur, message, envoi, envoiAuto, suspendu, valide, lecture, edition, mode, choixOuverts, peutCorriger,
    vue, enregistres, nbEnAttente, changements, lignesChangees, motif, justifEnCours, justifs = {}, nbJustifs = 0, occupe,
    peutValider, choisir, marquerTousPresents, valider, ouvrirCorrection, fermerCorrection, setMotif,
    enregistrerCorrection, ouvrirConsultation, fermer, enregistrerJustifs, justifier, retirerJustif, enregistrer, relire,
    suspendreEnvoiAuto,
  } = a
  // Le compte suit les choix a l'ecran ; le badge, l'appel enregistre (comme celui du jour).
  const resume = resumeBlocAppel(vue.inscrits)
  const badge = resumeBlocAppel(appel?.inscrits)
  // Geste a confirmer : { geste: 'valider' } ou { geste: 'retirer', id, nom } ;
  // `retour` : le bouton qui a ouvert la confirmation (il reprend le focus).
  const [demande, setDemande] = useState(null)
  const retour = useRef(null)
  const demander = d => e => { retour.current = e.currentTarget; setDemande(d) }
  // Confirmation ouverte : l'envoi automatique attend (sinon il croiserait la validation).
  useEffect(() => { suspendreEnvoiAuto?.(Boolean(demande)) }, [demande, suspendreEnvoiAuto])
  // Justificatif retire ou fichier annule : le focus va au champ « Justifier » de la meme ligne,
  // ou, s'il n'est pas affiche (justificatif enregistre), a l'action de la ligne.
  const [focusFichier, setFocusFichier] = useState(null)
  useEffect(() => {
    if (focusFichier === null) return
    const champ = document.getElementById(`cra-fichier-${jour}-${focusFichier}`)
      || document.querySelector(`[data-ligne="${focusFichier}"] .cra-justif .cra-act`)
    champ?.focus()
    setFocusFichier(null)
  }, [focusFichier, justifs, jour])
  const confirmer = () => {
    const d = demande
    setDemande(null)
    // Apres la fermeture (le focus revenu au bouton), le geste part.
    setTimeout(() => {
      if (d.geste === 'valider') valider()
      else {
        retirerJustif(d.id)
        setFocusFichier(d.id)
      }
    }, 0)
  }
  // Clic ou focus hors du bloc ouvert (Voir / Modifier) : enregistre ce qui a change, puis replie.
  // Rend vrai quand le geste est a retenir : justificatifs en cours d'envoi, ou motif manquant.
  const bloc = useRef(null)
  const horsDuBloc = useRef(null)
  horsDuBloc.current = () => {
    if (demande) return false
    const issue = issueFermeture({ mode, nbJustifs, changements, motif })
    fermer?.()
    return issue === 'justifs' || issue === 'motif'
  }
  useEffect(() => {
    if (!mode) return undefined
    // Dialogue (confirmation), barre de defilement de la page : pas un depart du bloc.
    const dehors = cible => Boolean(bloc.current) && !bloc.current.contains(cible)
      && cible !== document.documentElement && !cible?.closest?.('dialog') && !document.querySelector('dialog[open]')
    let pointe = null
    const retenir = e => { e.preventDefault(); e.stopPropagation() }
    const surPointeur = e => {
      pointe = e.target
      if (!dehors(e.target) || !horsDuBloc.current?.()) return
      // Le clic qui suit ne part pas (lien, autre jour) ; un glisser sans clic ne le laisse pas en place.
      document.addEventListener('click', retenir, { capture: true, once: true })
      const lever = () => setTimeout(() => document.removeEventListener('click', retenir, { capture: true }), 0)
      document.addEventListener('pointerup', lever, { once: true })
      document.addEventListener('pointercancel', lever, { once: true })
    }
    // Clavier (Tab) : le focus quitte le bloc ; un focus donne par le clic deja traite est ignore.
    const surFocus = e => {
      if (e.target === pointe) return
      if (dehors(e.target)) horsDuBloc.current?.()
    }
    document.addEventListener('pointerdown', surPointeur)
    document.addEventListener('focusin', surFocus)
    return () => {
      document.removeEventListener('pointerdown', surPointeur)
      document.removeEventListener('focusin', surFocus)
      document.removeEventListener('click', retenir, { capture: true })
    }
  }, [mode])
  // Justificatifs choisis ou modification pas encore enregistres : le navigateur demande avant de quitter.
  const nonEnregistre = (mode === 'voir' && nbJustifs > 0) || (mode === 'modifier' && changements.length > 0)
  useEffect(() => {
    if (!nonEnregistre) return undefined
    const avant = e => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', avant)
    return () => window.removeEventListener('beforeunload', avant)
  }, [nonEnregistre])
  // Avant enregistrement, replie ou non : decide a l'arrivee de l'appel (complet = replie), puis laisse au formateur.
  const [replie, setReplie] = useState(appel ? resume.complet : null)
  useEffect(() => {
    if (appel && replie === null) setReplie(resume.complet)
  }, [appel, replie, resume.complet])
  // Enregistree (ou lue seulement) : ouverte seulement par « Voir » ou « Modifier ».
  const ferme = lecture ? !mode : (replie ?? resume.complet)
  const consultation = lecture && !edition
  // Enregistrer sans motif : le bouton reste actif, le clic signale le motif et y place le curseur.
  const [motifManquant, setMotifManquant] = useState(false)
  useEffect(() => { if (!edition) setMotifManquant(false) }, [edition])
  const idMotif = `cra-motif-${jour}`
  // « Modifier » ouvre la correction : le curseur va au motif.
  useEffect(() => { if (edition) document.getElementById(idMotif)?.focus() }, [edition, idMotif])
  const enregistrerModif = () => {
    if (!correctionValide(changements, motif)) {
      setMotifManquant(true)
      document.getElementById(idMotif)?.focus()
      return
    }
    enregistrerCorrection()
  }
  const idListe = `cra-liste-${jour}`
  const idNoteVoir = `cra-note-voir-${jour}`
  // Enregistree et repliee : trois tuiles chiffrees, puis « Enregistree par… » et l'historique sur une ligne.
  const synthese = Boolean(appel && lecture && ferme && valide && vue.inscrits.length)
  const chiffres = [
    { cle: 'p', libelle: 'Présent', n: vue.inscrits.filter(i => i.statut === 'present').length },
    { cle: 'r', libelle: 'Retard', n: vue.inscrits.filter(i => i.statut === 'retard').length },
    { cle: 'a', libelle: 'Absent', n: vue.inscrits.filter(i => i.statut === 'absent' || i.statut === 'absent_excuse').length },
  ]
  const note = appel && (valide ? `Enregistrée par ${appel.validePar || '—'} le ${heure(appel.valideLe)}.`
    : !appel.peutFaire ? 'Lecture seule : la présence est faite par les formateurs de la session.'
      : appel.aVenir ? 'Jour à venir : la présence peut être préparée ; elle s’enregistre le jour même.'
        : 'Chaque choix est gardé au fur et à mesure.')
  const historique = note => <Historique jour={jour} entrees={appel?.historique} note={note} />

  // Ligne consultee : la piece (a gauche du badge), l'action, et si le badge passe a « Justifie ».
  const celluleJustif = (i, nom) => {
    const vide = { piece: null, action: null, justifie: false }
    const statut = enregistres[i.id]?.statut
    if (!peutJustifier(statut)) return vide
    const justif = enregistres[i.id]?.justificatif || null
    const choisi = justifs[i.id]
    const aRetirer = choisi === null
    const peutJoindre = valide && appel.peutFaire
    const bloque = envoi || justifEnCours !== null
    if (choisi) {
      return {
        justifie: true,
        piece: <span className="cra-justif-nom" title={choisi.name}><Trombone />{choisi.name}</span>,
        action: (
          <button type="button" className="crm-btn crm-btn--s crm-btn--sm cra-act" disabled={bloque}
            aria-label={`Ne pas joindre le fichier choisi pour ${nom}`}
            onClick={() => { retirerJustif(i.id); setFocusFichier(i.id) }}>
            <Icone nom="croix" />Annuler
          </button>
        ),
      }
    }
    if (justif && !aRetirer) {
      return {
        justifie: true,
        piece: (
          <a className="cra-justif-lien" target="_blank" rel="noreferrer"
            title={`Déposé par ${justif.par || '—'} le ${heure(justif.le)}`}
            href={adresseJustificatif(session, jour, i.id, justif.le)}>
            <Trombone />Justificatif<span className="crm-vh"> de {nom}</span>
          </a>
        ),
        action: peutJoindre && (
          <button type="button" className="crm-btn crm-btn--s crm-btn--sm cra-act" disabled={bloque}
            aria-label={`Retirer le justificatif de ${nom}`} onClick={demander({ geste: 'retirer', id: i.id, nom })}>
            <Icone nom="corbeille" />Retirer
          </button>
        ),
      }
    }
    if (!peutJoindre) return vide
    return {
      justifie: false,
      piece: aRetirer && <small>Retrait à enregistrer</small>,
      action: (
        <label className={`crm-btn crm-btn--s crm-btn--sm cra-act cra-joindre${bloque ? ' cra-inactif' : ''}`}>
          <Trombone />Justifier
          <input type="file" accept="image/*" className="cra-fichier" id={`cra-fichier-${jour}-${i.id}`}
            disabled={bloque} aria-label={`Joindre le justificatif de ${nom}`}
            onChange={e => {
              const f = e.target.files?.[0]
              e.target.value = ''
              justifier(i.id, f)
            }} />
        </label>
      ),
    }
  }

  return (
    <section className="cre-bloc cra" aria-labelledby="cra-titre" ref={bloc}>
      <div className="cre-bh">
        <h2 id="cra-titre" tabIndex={-1}>Présence</h2>
        {appel && <BadgeStatut statut={badge.statut}>{badge.libelle}</BadgeStatut>}
        {appel && vue.inscrits.length > 0 && (
          <span className="cre-pousse cra-actions">
            {!ferme && !lecture && vue.restants > 0 && (
              <button type="button" className="crm-btn crm-btn--s crm-btn--sm cra-act" disabled={envoi}
                onClick={marquerTousPresents}>
                <Icone nom="tous" />Tous présents
              </button>
            )}
            {!lecture && (
              <button type="button" className="crm-btn crm-btn--s crm-btn--sm cra-act" aria-expanded={!ferme}
                aria-controls={idListe} onClick={() => setReplie(!ferme)}>
                <Icone nom={ferme ? 'crayon' : 'replier'} />{ferme ? 'Modifier' : 'Replier'}
              </button>
            )}
            {/* Meme cle « bascule » : Voir devient Modifier (ou Replier) sur le meme bouton, qui garde le focus. */}
            {lecture && mode !== 'modifier' && (
              <>
                {mode === 'voir' && peutCorriger ? (
                  <button key="bascule" type="button" className="crm-btn crm-btn--s crm-btn--sm cra-act"
                    disabled={envoi} aria-disabled={nbJustifs > 0 || undefined}
                    aria-describedby={nbJustifs > 0 ? idNoteVoir : undefined}
                    onClick={() => { if (!nbJustifs) ouvrirCorrection() }}>
                    <Icone nom="crayon" />Modifier
                  </button>
                ) : (
                  <button key="bascule" type="button" className="crm-btn crm-btn--s crm-btn--sm cra-act"
                    aria-expanded={mode === 'voir'} aria-controls={idListe}
                    onClick={mode === 'voir' ? fermer : ouvrirConsultation}>
                    <Icone nom={mode === 'voir' ? 'replier' : 'oeil'} />{mode === 'voir' ? 'Replier' : 'Voir'}
                  </button>
                )}
                {!mode && peutCorriger && (
                  <button key="modifier" type="button" className="crm-btn crm-btn--s crm-btn--sm cra-act"
                    aria-expanded="false" aria-controls={idListe} onClick={ouvrirCorrection}>
                    <Icone nom="crayon" />Modifier
                  </button>
                )}
              </>
            )}
          </span>
        )}
      </div>

      {erreur && (
        <p className="cra-message cra-message--erreur" role="alert">
          {erreur}
          <button type="button" className="crm-btn crm-btn--s crm-btn--sm cra-reessayer" onClick={relire}>
            Réessayer
          </button>
        </p>
      )}
      {!erreur && !appel && <p className="cre-texte">Chargement de la présence…</p>}

      {appel && (
        <p className={synthese ? 'crm-vh' : 'cre-texte cra-compte'}>
          <span aria-live="polite">{resume.compte}</span>
          {envoiAuto && <span className="cra-envoi"> · enregistrement…</span>}
          {!envoiAuto && nbEnAttente > 0 && !lecture && (
            <span className="cra-envoi"> · {nbEnAttente} non envoyé{nbEnAttente > 1 ? 's' : ''}</span>
          )}
        </p>
      )}
      {synthese && (
        <div className="cra-synthese">
          <ul className="cra-chiffres" aria-hidden="true">
            {chiffres.map(c => (
              <li key={c.cle} className={`cra-chiffre cra-chiffre--${c.cle}${c.n ? '' : ' cra-chiffre--nul'}`}>
                <span>{c.libelle}{c.n > 1 ? 's' : ''}</span>
                <strong>{c.n}</strong>
              </li>
            ))}
          </ul>
          {historique(note)}
        </div>
      )}
      {appel && !synthese && <p className="cre-note">{note}</p>}
      {message && (
        <p className={`cra-message cra-message--${message.ton}`}
          role={message.ton === 'erreur' ? 'alert' : 'status'}>
          {message.texte}
          {(message.ton === 'erreur' || suspendu) && nbEnAttente > 0 && !lecture && !edition && (
            <button type="button" className="crm-btn crm-btn--s crm-btn--sm cra-reessayer" disabled={occupe}
              onClick={enregistrer}>
              Enregistrer maintenant
            </button>
          )}
        </p>
      )}

      {appel && vue.inscrits.length > 0 && (
        <ul className={`cra-liste${consultation ? ' cra-liste--lu' : ''}`} id={idListe} hidden={ferme}>
          {vue.inscrits.map(i => {
            const nom = `${i.nom || ''} ${i.prenom || ''}`.trim()
            const qui = (
              <>
                <span className="cra-av" aria-hidden="true">{initiales(nom)}</span>
                <span>{nom}{i.pays && <small>{i.pays}</small>}</span>
              </>
            )
            if (consultation) {
              const changee = Object.prototype.hasOwnProperty.call(justifs, i.id)
              const j = celluleJustif(i, nom)
              return (
                <li key={i.id} data-ligne={i.id} className={`cra-ligne${changee ? ' cra-ligne--modifiee' : ''}`}>
                  <div className="cra-stagiaire cra-stagiaire--lu">
                    <span className="cra-qui">{qui}</span>
                    <span className="cra-piece">{j.piece}</span>
                    {j.justifie ? (
                      <span className="cra-lu cra-o-j">
                        Justifié<span className="crm-vh"> ({LIBELLE_SEGMENT[i.statut]})</span>
                      </span>
                    ) : (
                      <span className={`cra-lu cra-o-${SEGMENT[i.statut] || 'vide'}`}>
                        {LIBELLE_SEGMENT[i.statut] || 'Non renseigné'}
                      </span>
                    )}
                    <span className="cra-justif">{j.action}</span>
                  </div>
                </li>
              )
            }
            const changee = edition ? lignesChangees.has(i.id) : i.modifie
            return (
              <li key={i.id} className={`cra-ligne${changee ? ' cra-ligne--modifiee' : ''}`}>
                <fieldset className="cra-stagiaire">
                  <legend>{qui}</legend>
                  {choixOuverts ? (
                    <div className="cra-seg">
                      {choixDe(i.statut).map(s => (
                        <label key={s.cle} className={`cra-o-${SEGMENT[s.cle]}`}>
                          <input type="radio" name={`cra-${jour}-${i.id}`} value={s.cle}
                            checked={i.statut === s.cle} disabled={s.ancien} aria-disabled={envoi || undefined}
                            onChange={() => choisir(i.id, s.cle)} />
                          <span>{LIBELLE_SEGMENT[s.cle]}</span>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <span className={`cra-lu cra-o-${SEGMENT[i.statut] || 'vide'}`}>
                      {LIBELLE_SEGMENT[i.statut] || 'Non renseigné'}
                    </span>
                  )}
                </fieldset>
              </li>
            )
          })}
        </ul>
      )}

      {appel && edition && (
        <div className="cra-correction">
          <label htmlFor={idMotif}><strong>Motif de la modification</strong></label>
          <textarea id={idMotif} rows={2} maxLength={500} value={motif}
            placeholder="Pourquoi modifier la présence ? (obligatoire)"
            aria-invalid={motifManquant || undefined} aria-describedby={motifManquant ? `${idMotif}-erreur` : undefined}
            onChange={e => { setMotif(e.target.value); setMotifManquant(false) }} />
          {motifManquant && (
            <p className="cra-motif-erreur" id={`${idMotif}-erreur`} role="alert">
              Indiquez le motif de la modification pour l’enregistrer.
            </p>
          )}
          <small>
            {changements.length
              ? `${changements.length} statut${changements.length > 1 ? 's' : ''} modifié${changements.length > 1 ? 's' : ''}.`
              : 'Choisissez le nouveau statut des stagiaires concernés.'}
          </small>
          <div className="cra-pied">
            <button type="button" className="crm-btn crm-btn--s crm-btn--sm cra-act" disabled={envoi} onClick={fermerCorrection}>
              <Icone nom="croix" />Annuler
            </button>
            <button type="button" className="crm-btn crm-btn--s crm-btn--sm cra-act"
              disabled={envoi || !changements.length} onClick={enregistrerModif}>
              <Icone nom="coche" />Enregistrer
            </button>
          </div>
        </div>
      )}

      {appel && mode === 'voir' && appel.peutFaire && valide && (
        <div className="cra-pied">
          <small className="cre-note" id={idNoteVoir}>
            {nbJustifs
              ? `${nbJustifs} justificatif${nbJustifs > 1 ? 's' : ''} à enregistrer (ou annuler) avant de modifier la présence.`
              : 'Joignez ici les justificatifs des absences et retards.'}
          </small>
          {nbJustifs > 0 && (
            <button type="button" className="crm-btn crm-btn--s crm-btn--sm cra-act" disabled={envoi} onClick={fermerCorrection}>
              <Icone nom="croix" />Annuler
            </button>
          )}
          <button type="button" className="crm-btn crm-btn--s crm-btn--sm cra-act" disabled={envoi || !nbJustifs}
            onClick={enregistrerJustifs}>
            <Icone nom="coche" />{envoi ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      )}

      {appel && !ferme && !lecture && vue.inscrits.length > 0 && (
        <div className="cra-pied">
          <small className="cre-note">
            {appel.aVenir ? 'S’enregistre le jour même.'
              : vue.restants ? 'Chaque stagiaire doit avoir un statut pour enregistrer.'
                : 'Une fois enregistrée, la présence se modifie avec un motif.'}
          </small>
          <button type="button" className="crm-btn crm-btn--s crm-btn--sm cra-act" disabled={!peutValider}
            onClick={demander({ geste: 'valider' })}>
            <Icone nom="coche" />Enregistrer la présence
          </button>
        </div>
      )}

      {!synthese && appel?.historique?.length > 0 && <div className="cra-synthese">{historique(null)}</div>}

      <Confirmer ouvert={Boolean(demande)} retour={retour} onAnnuler={() => setDemande(null)} onConfirmer={confirmer}
        enCours={envoiAuto} actionEnCours="Enregistrement des choix…"
        {...(demande?.geste === 'retirer' ? {
          titre: 'Retirer le justificatif ?', action: 'Retirer',
          texte: `${confirmationRetirer(demande.nom)} Le retrait part avec « Enregistrer ».`,
        } : {
          titre: 'Enregistrer la présence ?', action: 'Enregistrer',
          texte: confirmationPresence(jour),
        })} />
    </section>
  )
}

const TRACES = {
  trombone: 'M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9',
  crayon: 'M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4',
  oeil: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  coche: TRACE_COCHE,
  croix: 'M6 6l12 12M18 6L6 18',
  corbeille: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  tous: 'M3 12.5l4 4 8-9M11 16.5l1 1 9-10',
  replier: 'M6 15l6-6 6 6',
  deplier: 'M6 9l6 6 6-6',
}

const ACTION_JUSTIF = { depose: 'déposé', remplace: 'remplacé', retire: 'retiré' }
const Statut = ({ cle }) => (
  <span className={`cra-lu cra-o-${SEGMENT[cle] || 'vide'}`}>{LIBELLE_SEGMENT[cle] || '—'}</span>
)

/**
 * Pied de la carte « Présence » : la note a gauche, « Historique » a droite ;
 * deplie, les entrees s'ouvrent sous ce pied, dans la carte, sans deplacer le bouton.
 */
function Historique({ jour, entrees, note }) {
  const [ouvert, setOuvert] = useState(false)
  const zone = useRef(null)
  // Ouvert : un clic (ou un focus) hors du pied et de la liste le replie.
  useEffect(() => {
    if (!ouvert) return undefined
    const dehors = e => { if (!zone.current?.contains(e.target)) setOuvert(false) }
    const echap = e => { if (e.key === 'Escape') setOuvert(false) }
    document.addEventListener('pointerdown', dehors)
    document.addEventListener('focusin', dehors)
    document.addEventListener('keydown', echap)
    return () => {
      document.removeEventListener('pointerdown', dehors)
      document.removeEventListener('focusin', dehors)
      document.removeEventListener('keydown', echap)
    }
  }, [ouvert])
  const liste = Array.isArray(entrees) ? entrees : []
  if (!note && !liste.length) return null
  const id = `cra-histo-${jour}`
  return (
    <div ref={zone} className="cra-histo-zone">
      <div className="cra-bas">
        {note && <p className="cre-note">{note}</p>}
        {liste.length > 0 && (
          <button type="button" className="cra-histo-bouton" aria-expanded={ouvert} aria-controls={id}
            onClick={() => setOuvert(o => !o)}>
            Historique <span className="crm-compte">{liste.length}</span><Icone nom="deplier" />
          </button>
        )}
      </div>
      {liste.length > 0 && (
        <ol id={id} className="cra-histo" hidden={!ouvert}>
          {liste.map((h, n) => {
            const justif = h.type === 'justificatif'
            const changements = Array.isArray(h.changements) ? h.changements : []
            return (
              <li key={`${h.le}-${n}`} className={`cra-histo-entree${justif ? ' cra-histo-entree--justif' : ''}`}>
                <p className="cra-histo-qui">
                  <strong>{justif ? 'Justificatif' : 'Correction'}</strong>
                  <small>{h.auteur || '—'} · {heure(h.le)}</small>
                </p>
                <ul className="cra-histo-changements">
                  {changements.map((c, k) => (
                    <li key={`${c.nom}-${k}`}>
                      <span className="cra-qui">
                        <span className="cra-av" aria-hidden="true">{initiales(c.nom)}</span>
                        <span className="cra-histo-nom">{c.nom}</span>
                      </span>
                      {justif ? <span className="cra-histo-passage">Justificatif {ACTION_JUSTIF[c.action] || 'modifié'}</span> : (
                        <span className="cra-histo-passage">
                          <Statut cle={c.avant} /><span aria-label="devient">→</span><Statut cle={c.apres} />
                          {c.justificatifRetire && <small>justificatif retiré</small>}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
                {h.motif && <p className="cra-histo-motif"><span>Motif</span>{h.motif}</p>}
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}

/** Une icone de bouton (decorative), au trait comme le trombone. */
export function Icone({ nom }) {
  return (
    <svg className="cra-ico" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
      <path d={TRACES[nom]} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Le trombone des justificatifs (decoratif). */
function Trombone() {
  return <Icone nom="trombone" />
}
