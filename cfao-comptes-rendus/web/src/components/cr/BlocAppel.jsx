import { useEffect, useRef, useState } from 'react'
import useAppelDuJour from '../../hooks/useAppelDuJour'
import BadgeStatut from './BadgeStatut'
import Confirmer from './Confirmer'
import {
  adresseJustificatif, choixDe, confirmationRetirer, confirmationValider, correctionValide, initiales, LIBELLE_SEGMENT, libelleHistorique,
  peutJustifier, resumeBlocAppel,
} from '../../utils/appelQuotidien'

const heure = iso => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
const SEGMENT = { present: 'p', retard: 'r', absent: 'a', absent_excuse: 'a' }

/**
 * Le bloc « L'appel » de la page d'un jour (maquette Jour) : badge
 * « Pas commencé / n sur N / Terminé », compte en direct, une ligne par
 * stagiaire avec trois segments. Replie a l'ouverture quand l'appel est
 * complet (« Modifier l'appel »). Les choix partent seuls ; « Valider
 * l'appel », la correction d'un appel valide et les justificatifs restent
 * des gestes du formateur (valider et retirer un justificatif passent par une
 * confirmation). En consultation, les statuts se lisent. Le focus d'un bouton
 * qui disparait est rendu par `useFocusDeRepli` (page).
 */
export default function BlocAppel({ session, jour, onEnregistre }) {
  const a = useAppelDuJour({ session, jour, onEnregistre })
  return <VueBlocAppel a={a} session={session} jour={jour} />
}

/** La vue seule, d'apres l'etat de `useAppelDuJour` (`a`) : rendue telle quelle dans les tests. */
export function VueBlocAppel({ a, session, jour }) {
  const {
    appel, erreur, message, envoi, envoiAuto, suspendu, valide, lecture, edition, choixOuverts, peutCorriger,
    vue, enregistres, nbEnAttente, changements, lignesChangees, motif, justifEnCours, occupe, peutValider,
    choisir, marquerTousPresents, valider, ouvrirCorrection, fermerCorrection, setMotif,
    enregistrerCorrection, justifier, retirerJustif, enregistrer, relire, suspendreEnvoiAuto,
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
  // Justificatif retire : le focus va au champ « Joindre » de la meme ligne, une fois actif.
  const [focusFichier, setFocusFichier] = useState(null)
  useEffect(() => {
    if (focusFichier === null || justifEnCours !== null) return
    document.getElementById(`cra-fichier-${jour}-${focusFichier}`)?.focus()
    setFocusFichier(null)
  }, [focusFichier, justifEnCours, jour])
  const confirmer = () => {
    const d = demande
    setDemande(null)
    // Apres la fermeture (le focus revenu au bouton), le geste part.
    setTimeout(() => {
      if (d.geste === 'valider') valider()
      else retirerJustif(d.id).then(() => setFocusFichier(d.id))
    }, 0)
  }
  // Replie ou non : decide a l'arrivee de l'appel (complet = replie), puis laisse au formateur.
  const [replie, setReplie] = useState(appel ? resume.complet : null)
  useEffect(() => {
    if (appel && replie === null) setReplie(resume.complet)
  }, [appel, replie, resume.complet])
  const ferme = !edition && (replie ?? resume.complet)
  const idListe = `cra-liste-${jour}`

  return (
    <section className="cre-bloc cra" aria-labelledby="cra-titre">
      <div className="cre-bh">
        <h2 id="cra-titre" tabIndex={-1}>L’appel</h2>
        {appel && <BadgeStatut statut={badge.statut}>{badge.libelle}</BadgeStatut>}
        {appel && vue.inscrits.length > 0 && (
          <span className="cre-pousse cra-actions">
            {!ferme && !lecture && vue.restants > 0 && (
              <button type="button" className="crm-btn crm-btn--s crm-btn--sm" disabled={envoi}
                onClick={marquerTousPresents}>
                Tous présents
              </button>
            )}
            {!edition && (
              <button type="button" className="crm-btn crm-btn--s crm-btn--sm" aria-expanded={!ferme}
                aria-controls={idListe} onClick={() => setReplie(!ferme)}>
                {ferme ? (lecture && !peutCorriger ? 'Voir l’appel' : 'Modifier l’appel') : 'Replier l’appel'}
              </button>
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
      {!erreur && !appel && <p className="cre-texte">Chargement de l’appel…</p>}

      {appel && (
        <p className="cre-texte cra-compte">
          <span aria-live="polite">{resume.compte}</span>
          {envoiAuto && <span className="cra-envoi"> · enregistrement…</span>}
          {!envoiAuto && nbEnAttente > 0 && !lecture && (
            <span className="cra-envoi"> · {nbEnAttente} non envoyé{nbEnAttente > 1 ? 's' : ''}</span>
          )}
        </p>
      )}
      {appel && (
        <p className="cre-note">
          {valide ? `Validé par ${appel.validePar || '—'} le ${heure(appel.valideLe)}.`
            : !appel.peutFaire ? 'Lecture seule : l’appel est fait par les formateurs de la session.'
              : appel.aVenir ? 'Jour à venir : l’appel peut être préparé ; il se valide le jour même.'
                : 'Chaque choix s’enregistre seul.'}
        </p>
      )}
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
        <ul className="cra-liste" id={idListe} hidden={ferme}>
          {vue.inscrits.map(i => {
            const nom = `${i.nom || ''} ${i.prenom || ''}`.trim()
            const justif = enregistres[i.id]?.justificatif || null
            // Un statut pas encore enregistre masque le justificatif : le serveur juge le statut enregistre.
            const justifiable = !edition && !i.modifie && peutJustifier(enregistres[i.id]?.statut)
            const charge = justifEnCours === i.id
            const changee = edition ? lignesChangees.has(i.id) : i.modifie
            return (
              <li key={i.id} className={`cra-ligne${changee ? ' cra-ligne--modifiee' : ''}`}>
                <fieldset className="cra-stagiaire">
                  <legend>
                    <span className="cra-av" aria-hidden="true">{initiales(nom)}</span>
                    <span>{nom}{i.pays && <small>{i.pays}</small>}</span>
                  </legend>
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
                {justifiable && (justif || appel.peutFaire) && (
                  <div className="cra-justif">
                    {justif ? (
                      <>
                        <a className="cra-justif-lien" target="_blank" rel="noreferrer"
                          href={adresseJustificatif(session, jour, i.id, justif.le)}>
                          Voir le justificatif
                        </a>
                        <small>déposé par {justif.par || '—'} le {heure(justif.le)}</small>
                      </>
                    ) : <small>Aucun justificatif</small>}
                    {appel.peutFaire && (
                      <span className="cra-justif-actions">
                        <label className={`crm-btn crm-btn--s crm-btn--sm${charge ? ' cra-inactif' : ''}`}>
                          {charge ? 'Envoi…' : justif ? 'Remplacer' : 'Joindre un justificatif'}
                          <input type="file" accept="image/*" className="cra-fichier" id={`cra-fichier-${jour}-${i.id}`}
                            disabled={charge || envoi}
                            aria-label={`${justif ? 'Remplacer' : 'Joindre'} le justificatif de ${nom}`}
                            onChange={e => {
                              const f = e.target.files?.[0]
                              e.target.value = ''
                              justifier(i.id, f)
                            }} />
                        </label>
                        {justif && (
                          <button type="button" className="crm-btn crm-btn--s crm-btn--sm"
                            disabled={charge || envoi} onClick={demander({ geste: 'retirer', id: i.id, nom })}>
                            Retirer
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {appel && edition && (
        <div className="cra-correction">
          <label htmlFor={`cra-motif-${jour}`}><strong>Motif de la correction</strong></label>
          <textarea id={`cra-motif-${jour}`} rows={2} maxLength={500} value={motif}
            placeholder="Pourquoi corriger cet appel ? (obligatoire)"
            onChange={e => setMotif(e.target.value)} />
          <small>
            {changements.length
              ? `${changements.length} statut${changements.length > 1 ? 's' : ''} modifié${changements.length > 1 ? 's' : ''}.`
              : 'Choisissez le nouveau statut des stagiaires concernés.'}
          </small>
          <div className="cra-pied">
            <button type="button" className="crm-btn crm-btn--s crm-btn--sm" disabled={envoi} onClick={fermerCorrection}>
              Annuler
            </button>
            <button type="button" className="crm-btn crm-btn--s crm-btn--sm"
              disabled={envoi || !correctionValide(changements, motif)} onClick={enregistrerCorrection}>
              Enregistrer la correction
            </button>
          </div>
        </div>
      )}

      {appel && !ferme && !edition && (peutCorriger || !lecture) && vue.inscrits.length > 0 && (
        <div className="cra-pied">
          {peutCorriger ? (
            <button type="button" className="crm-btn crm-btn--s crm-btn--sm" disabled={envoi} onClick={ouvrirCorrection}>
              Corriger l’appel
            </button>
          ) : (
            <>
              <small className="cre-note">
                {appel.aVenir ? 'Se valide le jour même.'
                  : vue.restants ? 'Chaque stagiaire doit avoir un statut pour valider.'
                    : 'Valider fige l’appel ; il se corrige ensuite avec un motif.'}
              </small>
              <button type="button" className="crm-btn crm-btn--s crm-btn--sm" disabled={!peutValider}
                onClick={demander({ geste: 'valider' })}>
                Valider l’appel
              </button>
            </>
          )}
        </div>
      )}

      {appel?.historique?.length > 0 && (
        <details className="cra-historique">
          <summary>Historique ({appel.historique.length})</summary>
          <ul>
            {appel.historique.map((h, n) => (
              <li key={`${h.le}-${n}`}>
                <span>{libelleHistorique(h)}</span>
                <small>{h.auteur || '—'} · {heure(h.le)}</small>
              </li>
            ))}
          </ul>
        </details>
      )}

      <Confirmer ouvert={Boolean(demande)} retour={retour} onAnnuler={() => setDemande(null)} onConfirmer={confirmer}
        enCours={envoiAuto} actionEnCours="Enregistrement des choix…"
        {...(demande?.geste === 'retirer' ? {
          titre: 'Retirer le justificatif ?', action: 'Retirer',
          texte: confirmationRetirer(demande.nom),
        } : {
          titre: 'Valider l’appel ?', action: 'Valider l’appel',
          texte: confirmationValider(jour),
        })} />
    </section>
  )
}
