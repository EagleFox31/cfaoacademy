import { useEffect, useRef, useState } from 'react'
import useAppelDuJour from '../../hooks/useAppelDuJour'
import BadgeStatut from './BadgeStatut'
import {
  adresseJustificatif, choixDe, correctionValide, initiales, LIBELLE_SEGMENT, libelleHistorique,
  peutJustifier, resumeBlocAppel,
} from '../../utils/appelQuotidien'
import '../../styles/appel.css'

const heure = iso => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
const SEGMENT = { present: 'p', retard: 'r', absent: 'a', absent_excuse: 'a' }

/**
 * Le bloc « L'appel » de la page d'un jour (maquette Jour) : badge
 * « Pas commencé / n sur N / Terminé », compte en direct, une ligne par
 * stagiaire avec trois segments. Replie a l'ouverture quand l'appel est
 * complet (« Modifier l'appel »). Les choix partent seuls ; « Valider
 * l'appel », la correction d'un appel valide et les justificatifs restent
 * des gestes du formateur. En consultation, les statuts se lisent.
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
    enregistrerCorrection, justifier, retirerJustif, enregistrer,
  } = a
  // Le compte suit les choix a l'ecran ; le badge, l'appel enregistre (comme celui du jour).
  const resume = resumeBlocAppel(vue.inscrits)
  const badge = resumeBlocAppel(appel?.inscrits)
  // Un bouton qui disparait apres son geste (une fois l'envoi fini et l'ecran
  // redessine) rend le focus au titre du bloc ; s'il reste, le focus y reste.
  const titre = useRef(null)
  const puisTitre = geste => async e => {
    const bouton = e.currentTarget
    await geste()
    setTimeout(() => { if (!bouton.isConnected) titre.current?.focus() }, 0)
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
        <h2 id="cra-titre" ref={titre} tabIndex={-1}>L’appel</h2>
        {appel && <BadgeStatut statut={badge.statut}>{badge.libelle}</BadgeStatut>}
        {appel && vue.inscrits.length > 0 && (
          <span className="cre-pousse cra-actions">
            {!ferme && !lecture && vue.restants > 0 && (
              <button type="button" className="crm-btn crm-btn--s crm-btn--sm" disabled={envoi}
                onClick={puisTitre(marquerTousPresents)}>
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

      {erreur && <p className="cr-appel-message cr-appel-message--erreur" role="alert">{erreur}</p>}
      {!erreur && !appel && <p className="cre-texte" role="status">Chargement de l’appel…</p>}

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
        <p className={`cr-appel-message cr-appel-message--${message.ton}`}
          role={message.ton === 'erreur' ? 'alert' : 'status'}>
          {message.texte}
          {(message.ton === 'erreur' || suspendu) && nbEnAttente > 0 && !lecture && !edition && (
            <button type="button" className="crm-btn crm-btn--s crm-btn--sm cra-reessayer" disabled={occupe}
              onClick={puisTitre(enregistrer)}>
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
                            checked={i.statut === s.cle} disabled={envoi || s.ancien}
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
                  <div className="cr-appel-justif cra-justif">
                    {justif ? (
                      <>
                        <a className="cr-appel-justif-lien" target="_blank" rel="noreferrer"
                          href={adresseJustificatif(session, jour, i.id, justif.le)}>
                          Voir le justificatif
                        </a>
                        <small>déposé par {justif.par || '—'} le {heure(justif.le)}</small>
                      </>
                    ) : <small>Aucun justificatif</small>}
                    {appel.peutFaire && (
                      <span className="cr-appel-justif-actions">
                        <label className={`crm-btn crm-btn--s crm-btn--sm${charge ? ' cra-inactif' : ''}`}>
                          {charge ? 'Envoi…' : justif ? 'Remplacer' : 'Joindre un justificatif'}
                          <input type="file" accept="image/*" className="cr-appel-fichier"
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
                            disabled={charge || envoi} onClick={() => retirerJustif(i.id, nom)}>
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
        <div className="cr-appel-correction cra-correction">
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
            <button type="button" className="crm-btn crm-btn--s crm-btn--sm" disabled={envoi} onClick={puisTitre(fermerCorrection)}>
              Annuler
            </button>
            <button type="button" className="crm-btn crm-btn--p crm-btn--sm"
              disabled={envoi || !correctionValide(changements, motif)} onClick={puisTitre(enregistrerCorrection)}>
              Enregistrer la correction
            </button>
          </div>
        </div>
      )}

      {appel && !ferme && !edition && (peutCorriger || !lecture) && vue.inscrits.length > 0 && (
        <div className="cra-pied">
          {peutCorriger ? (
            <button type="button" className="crm-btn crm-btn--s crm-btn--sm" disabled={envoi} onClick={puisTitre(ouvrirCorrection)}>
              Corriger l’appel
            </button>
          ) : (
            <>
              <small className="cre-note">
                {appel.aVenir ? 'Se valide le jour même.'
                  : vue.restants ? 'Chaque stagiaire doit avoir un statut pour valider.'
                    : 'Valider fige l’appel ; il se corrige ensuite avec un motif.'}
              </small>
              <button type="button" className="crm-btn crm-btn--p crm-btn--sm" disabled={!peutValider} onClick={puisTitre(valider)}>
                Valider l’appel
              </button>
            </>
          )}
        </div>
      )}

      {appel?.historique?.length > 0 && (
        <details className="cr-appel-historique cra-historique">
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
    </section>
  )
}
