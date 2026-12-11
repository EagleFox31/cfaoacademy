import useAppelDuJour from '../../hooks/useAppelDuJour'
import {
  adresseJustificatif, choixDe, confirmationRetirer, confirmationValider, correctionValide, ETATS_APPEL, jourLong, LIBELLE_STATUT, libelleHistorique, peutJustifier,
} from '../../utils/appelQuotidien'
import '../../styles/appel.css'

const heure = iso => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })

/**
 * L'appel d'un jour d'une session : un statut par stagiaire (trois grands
 * boutons ; un ancien « Absent excusé » reste affiché). Les choix partent
 * seuls (`useAppelDuJour`) ; « Enregistrer » les envoie tout de suite,
 * « Valider l'appel » les envoie et fige le jour. Le serveur decide seul des
 * droits et du jour : l'ecran relaie ses refus. Un appel valide se corrige
 * (« Corriger l'appel » : statuts + motif) ; un retard ou une absence reçoit
 * un justificatif photographie ; l'historique se deplie sous la liste.
 *
 * Monte par l'etape « Journees » de l'assistant (`integre` : la barre
 * suit la liste ; sans `integre`, elle est fixee en bas de l'ecran). `onEnregistre` : voir `useAppelDuJour`.
 */
export default function AppelDuJour({ session, jour, onEnregistre, integre = false }) {
  const {
    appel, erreur, message, envoi, envoiAuto, valide, lecture, edition, choixOuverts, peutCorriger,
    vue, enregistres, nbEnAttente, changements, lignesChangees, motif, justifEnCours, occupe, peutValider,
    choisir, marquerTousPresents, enregistrer, valider, ouvrirCorrection, fermerCorrection, setMotif,
    enregistrerCorrection, justifier, retirerJustif,
  } = useAppelDuJour({ session, jour, onEnregistre })

  if (!jour) return null
  if (erreur) return <p className="cr-appel-message cr-appel-message--erreur" role="alert">{erreur}</p>

  const etat = ETATS_APPEL[appel?.etat] || ETATS_APPEL.a_faire

  return (
    <>
      <div className={`cr-panel cr-appel-panneau${integre ? ' cr-appel-panneau--integre' : ''}`}>
        <div className="cr-appel-tete">
          {integre
            ? <h4 className="cr-panel-title">{jourLong(jour)}</h4>
            : <h2 className="cr-panel-title">{jourLong(jour)}</h2>}
          <span className={`portal-status-chip ${etat.chip}`}>{etat.libelle}</span>
        </div>
        {appel && (
          <p className="cr-panel-hint">
            {valide ? `Validé par ${appel.validePar || '—'} le ${heure(appel.valideLe)}.`
              : !appel.peutFaire ? 'Lecture seule : l’appel est fait par les formateurs de la session.'
              : appel.aVenir ? 'Jour à venir : l’appel peut être préparé ; il se valide le jour même.'
              : appel.modifieLe ? `Enregistré par ${appel.modifiePar || '—'} le ${heure(appel.modifieLe)}.`
              : 'Choisissez un statut pour chaque stagiaire.'}
          </p>
        )}

        {message && (
          <p className={`cr-appel-message cr-appel-message--${message.ton}`}
            role={message.ton === 'erreur' ? 'alert' : 'status'}>{message.texte}</p>
        )}

        {!appel && <p className="cr-panel-hint">Chargement…</p>}
        {appel && vue.inscrits.length === 0 && <p className="cr-panel-hint">Aucun stagiaire inscrit.</p>}

        {appel && !lecture && vue.restants > 0 && (
          <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit cr-appel-tous"
            disabled={envoi} onClick={marquerTousPresents}>
            Marquer les {vue.restants} restants présents
          </button>
        )}

        {appel && (
          <ul className="cr-appel-liste">
            {vue.inscrits.map(i => {
              const nom = `${i.nom} ${i.prenom}`.trim()
              const justif = enregistres[i.id]?.justificatif || null
              // Un changement de statut pas encore enregistre masque « Joindre » : le serveur juge le statut enregistre.
              const justifiable = !edition && !i.modifie && peutJustifier(enregistres[i.id]?.statut)
              const occupe = justifEnCours === i.id
              const changee = edition ? lignesChangees.has(i.id) : i.modifie
              return (
                <li key={i.id} className={`cr-appel-ligne${changee ? ' cr-appel-ligne--modifiee' : ''}`}>
                  <div className="cr-appel-nom">
                    <strong>{nom}</strong>
                    {i.pays && <small>{i.pays}</small>}
                  </div>
                  {choixOuverts ? (
                    <div className="cr-appel-choix" role="radiogroup" aria-label={`Statut de ${nom}`}>
                      {choixDe(i.statut).map(s => (
                        <button key={s.cle} type="button" role="radio"
                          aria-checked={i.statut === s.cle}
                          className={`cr-appel-bouton cr-appel-bouton--${s.cle}`}
                          disabled={envoi || s.ancien}
                          onClick={() => choisir(i.id, s.cle)}>
                          {s.libelle}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span className={`cr-appel-statut cr-appel-statut--${i.statut || 'vide'}`}>
                      {LIBELLE_STATUT[i.statut] || '—'}
                    </span>
                  )}
                  {justifiable && (justif || appel.peutFaire) && (
                    <div className="cr-appel-justif">
                      {justif ? (
                        <>
                          <a className="cr-appel-justif-lien" target="_blank" rel="noreferrer"
                            href={adresseJustificatif(session, jour, i.id, justif.le)}>
                            Voir le justificatif
                          </a>
                          <small>déposé par {justif.par || '—'} le {heure(justif.le)}</small>
                        </>
                      ) : (
                        <small>Aucun justificatif</small>
                      )}
                      {appel.peutFaire && (
                        <span className="cr-appel-justif-actions">
                          <label className={`cr-btn cr-btn--ghost cr-btn--petit${occupe ? ' cr-btn--inactif' : ''}`}>
                            {occupe ? 'Envoi…' : justif ? 'Remplacer' : 'Joindre un justificatif'}
                            <input type="file" accept="image/*" className="cr-appel-fichier"
                              disabled={occupe || envoi}
                              aria-label={`${justif ? 'Remplacer' : 'Joindre'} le justificatif de ${nom}`}
                              onChange={e => {
                                const f = e.target.files?.[0]
                                e.target.value = ''
                                justifier(i.id, f)
                              }} />
                          </label>
                          {justif && (
                            <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit"
                              disabled={occupe || envoi} onClick={() => { if (window.confirm(`Retirer le justificatif ? ${confirmationRetirer(nom)}`)) retirerJustif(i.id) }}>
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

        {appel && peutCorriger && !edition && (
          <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit cr-appel-corriger"
            disabled={envoi} onClick={ouvrirCorrection}>
            Corriger l’appel
          </button>
        )}

        {appel && edition && (
          <div className="cr-appel-correction">
            <label htmlFor="cr-appel-motif"><strong>Motif de la correction</strong></label>
            <textarea id="cr-appel-motif" rows={2} maxLength={500} value={motif}
              placeholder="Pourquoi corriger cet appel ? (obligatoire)"
              onChange={e => setMotif(e.target.value)} />
            <small>
              {changements.length
                ? `${changements.length} statut${changements.length > 1 ? 's' : ''} modifié${changements.length > 1 ? 's' : ''}.`
                : 'Choisissez le nouveau statut des stagiaires concernés.'}
            </small>
            <div className="cr-appel-actions">
              <button type="button" className="cr-btn cr-btn--ghost" disabled={envoi} onClick={fermerCorrection}>
                Annuler
              </button>
              <button type="button" className="cr-btn cr-btn--primary"
                disabled={envoi || !correctionValide(changements, motif)} onClick={enregistrerCorrection}>
                Enregistrer la correction
              </button>
            </div>
          </div>
        )}

        {appel?.historique?.length > 0 && (
          <details className="cr-appel-historique">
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
      </div>

      {appel && !lecture && (
        <div className={`cr-appel-barre${integre ? ' cr-appel-barre--integree' : ''}`}>
          <div className={`${integre ? '' : 'container '}cr-appel-barre-int`}>
            <p className="cr-appel-compteur" aria-live="polite">
              {vue.restants ? `${vue.restants} sans statut` : 'Tous renseignés'}
              {envoiAuto ? <small> · enregistrement…</small>
                : nbEnAttente > 0 && <small> · {nbEnAttente} non envoyé{nbEnAttente > 1 ? 's' : ''}</small>}
            </p>
            <div className="cr-appel-actions">
              <button type="button" className="cr-btn cr-btn--ghost"
                disabled={occupe || !nbEnAttente} onClick={enregistrer}>
                Enregistrer
              </button>
              <button type="button" className="cr-btn cr-btn--primary"
                disabled={!peutValider}
                onClick={() => { if (window.confirm(`Valider l’appel ? ${confirmationValider(jour)}`)) valider() }}>
                Valider l’appel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
