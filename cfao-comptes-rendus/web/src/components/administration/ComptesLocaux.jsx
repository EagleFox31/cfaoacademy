import { useCallback, useEffect, useState } from 'react'
import { libelleDe } from '../../utils/roles'
import { confirmationEtatCompte, confirmationMotDePasse } from '../../utils/textesConfirmation'
import Confirmer from '../cr/Confirmer'
import useConfirmation from '../../hooks/useConfirmation'
import {
  basculer, creerCompte, estMoi, lireComptes, modifierCompte, nomComplet, nouveauMotDePasse, texteTrace,
} from '../../utils/comptesLocaux'

const VIDE = { identifiant: '', firstName: '', lastName: '', roles: [] }

/** Les cases des rôles, dans l'ordre du service ; `bloque` : case non modifiable. */
function CasesRoles({ ordre, roles, onChange, bloque = () => false, nom }) {
  return (
    <fieldset className="cr-admin-roles">
      <legend>Rôles</legend>
      {ordre.map(r => (
        <label key={r}>
          <input type="checkbox" name={nom} checked={roles.includes(r)} disabled={bloque(r)}
            onChange={e => onChange(basculer(roles, r, e.target.checked, ordre))} />
          {libelleDe(r)}
        </label>
      ))}
    </fieldset>
  )
}

/** Le mot de passe tiré par le service, montré une seule fois. */
function MotDePasseUnique({ identifiant, motDePasse, onFermer }) {
  const [copie, setCopie] = useState('')
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(motDePasse)
      setCopie('Copié.')
    } catch {
      setCopie('Copie impossible : sélectionnez le mot de passe.')
    }
  }
  return (
    <div className="cr-admin-mdp">
      <p>
        Mot de passe de <strong>{identifiant}</strong>, affiché une seule fois. Transmettez-le à la personne :
        il ne pourra plus être relu.
      </p>
      <div className="cr-admin-mdp-ligne">
        <code>{motDePasse}</code>
        <button type="button" className="cr-btn cr-btn--primary cr-btn--petit" onClick={copier}>Copier</button>
        <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit" onClick={onFermer}>C’est noté</button>
      </div>
      <p className="cr-panel-hint" aria-live="polite">{copie}</p>
    </div>
  )
}

/**
 * Les comptes du module (D4), au superadmin seul : créer, changer les
 * rôles, désactiver ou réactiver (jamais supprimer), donner un nouveau mot
 * de passe. Le service décide de chaque action (Cerbos `compte_local`) et
 * refuse au superadmin de se désactiver ou de perdre son rôle.
 */
export default function ComptesLocaux({ user }) {
  // `undefined` : chargement ; `null` : refusé ou géré ailleurs ; `false` : erreur.
  const [donnees, setDonnees] = useState(undefined)
  const [message, setMessage] = useState('')
  const [enCours, setEnCours] = useState('')
  const [secret, setSecret] = useState(null)
  const [nouveau, setNouveau] = useState(null)
  const { confirmer, fenetre } = useConfirmation()
  const [edition, setEdition] = useState(null)

  const charger = useCallback(() => {
    lireComptes().then(setDonnees).catch(() => setDonnees(false))
  }, [])
  useEffect(() => { charger() }, [charger])

  const agir = async (cle, action, reussite) => {
    setEnCours(cle)
    setMessage('')
    try {
      const r = await action()
      reussite(r)
      charger()
      return true
    } catch (e) {
      setMessage(`Échec : ${e.message}`)
      return false
    } finally {
      setEnCours('')
    }
  }

  const creer = async e => {
    e.preventDefault()
    const ok = await agir('_creation', () => creerCompte(nouveau), r => {
      setSecret({ identifiant: r.compte.identifiant, motDePasse: r.motDePasse })
      setMessage(`Compte ${r.compte.identifiant} créé.`)
    })
    if (ok) setNouveau(null)
  }

  const changerEtat = async c => {
    if (!await confirmer(confirmationEtatCompte(c.identifiant, nomComplet(c), c.actif))) return
    agir(c.identifiant, () => modifierCompte(c.identifiant, { actif: !c.actif }),
      () => setMessage(`Compte ${c.identifiant} ${c.actif ? 'désactivé' : 'réactivé'}.`))
  }

  const motDePasse = async c => {
    if (!await confirmer(confirmationMotDePasse(c.identifiant))) return
    agir(c.identifiant, () => nouveauMotDePasse(c.identifiant),
      r => {
        setSecret({ identifiant: c.identifiant, motDePasse: r.motDePasse })
        setMessage(`Nouveau mot de passe de ${c.identifiant} affiché ci-dessus.`)
      })
  }

  const enregistrerRoles = async () => {
    const ok = await agir(edition.identifiant, () => modifierCompte(edition.identifiant, { roles: edition.roles }),
      () => setMessage(`Rôles de ${edition.identifiant} enregistrés.`))
    if (ok) setEdition(null)
  }

  if (donnees === null) return null
  const ordre = donnees?.roles || []
  const comptes = donnees?.comptes || []

  return (
    <div className="cr-panel">
      <div className="cr-panel-head">
        <h2 className="cr-panel-title">Comptes</h2>
        <p className="cr-panel-hint">
          Les comptes du module. Un compte n’est jamais supprimé : désactivé, il ne se connecte plus.
        </p>
      </div>

      {donnees === undefined && <p className="cr-panel-hint" role="status">Chargement…</p>}
      {donnees === false && (
        <div role="alert">
          <p className="cr-admin-alerte">La liste des comptes ne se charge pas.</p>
          <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit" onClick={charger}>Réessayer</button>
        </div>
      )}

      {donnees && (
        <>
          {secret && <MotDePasseUnique {...secret} onFermer={() => setSecret(null)} />}

          {nouveau ? (
            <form className="cr-admin-compte-form" onSubmit={creer}>
              <label className="cr-admin-fichier">
                Identifiant
                <input required minLength={2} maxLength={64} pattern="[A-Za-z0-9][A-Za-z0-9._\-]{1,63}" autoComplete="off"
                  value={nouveau.identifiant} onChange={e => setNouveau({ ...nouveau, identifiant: e.target.value })} />
              </label>
              <label className="cr-admin-fichier">
                Prénom
                <input required maxLength={80} value={nouveau.firstName}
                  onChange={e => setNouveau({ ...nouveau, firstName: e.target.value })} />
              </label>
              <label className="cr-admin-fichier">
                Nom
                <input required maxLength={80} value={nouveau.lastName}
                  onChange={e => setNouveau({ ...nouveau, lastName: e.target.value })} />
              </label>
              <CasesRoles ordre={ordre} roles={nouveau.roles} nom="nouveau-roles"
                onChange={roles => setNouveau({ ...nouveau, roles })} />
              <div className="cr-admin-cr-actions">
                <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit" onClick={() => setNouveau(null)}>
                  Annuler
                </button>
                <button type="submit" className="cr-btn cr-btn--primary cr-btn--petit"
                  disabled={enCours === '_creation' || nouveau.roles.length === 0}>
                  {enCours === '_creation' ? 'Création…' : 'Créer le compte'}
                </button>
              </div>
            </form>
          ) : (
            <div className="cr-admin-cr-outils">
              <p className="cr-panel-hint">
                {comptes.length} compte{comptes.length > 1 ? 's' : ''}
                {comptes.some(c => !c.actif) ? ` · ${comptes.filter(c => !c.actif).length} désactivé(s)` : ''}
              </p>
              <button type="button" className="cr-btn cr-btn--primary cr-btn--petit"
                onClick={() => { setNouveau({ ...VIDE }); setMessage('') }}>
                Nouveau compte
              </button>
            </div>
          )}

          <p className="cr-panel-hint" role="status" aria-live="polite">{message}</p>
          <div className="cr-table-wrap">
            <table className="cr-journal">
              <thead>
                <tr><th>Identifiant</th><th>Nom</th><th>Rôles</th><th>État</th><th aria-label="Actions" /></tr>
              </thead>
              <tbody>
                {comptes.map(c => {
                  const moi = estMoi(c, user)
                  const occupe = enCours === c.identifiant
                  const edite = edition?.identifiant === c.identifiant
                  return (
                    <tr key={c.identifiant} className={c.actif ? undefined : 'cr-admin-inactif'}>
                      <td>{c.identifiant}{moi ? ' (vous)' : ''}</td>
                      <td>{nomComplet(c)}</td>
                      <td>
                        {edite ? (
                          <>
                            <CasesRoles ordre={ordre} roles={edition.roles} nom={`roles-${c.identifiant}`}
                              bloque={r => moi && r === 'superadmin'}
                              onChange={roles => setEdition({ ...edition, roles })} />
                            {c.autresRoles?.length > 0 && (
                              <p className="cr-panel-hint">
                                Conservés : {c.autresRoles.join(', ')} (rôles hors de cet écran).
                              </p>
                            )}
                            <div className="cr-admin-cr-actions">
                              <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit"
                                onClick={() => setEdition(null)}>Annuler</button>
                              <button type="button" className="cr-btn cr-btn--primary cr-btn--petit"
                                disabled={occupe || edition.roles.length === 0} onClick={enregistrerRoles}>
                                Enregistrer
                              </button>
                            </div>
                          </>
                        ) : ([...c.roles.map(libelleDe), ...(c.autresRoles || [])].join(', ') || '—')}
                      </td>
                      <td>{c.actif ? 'Actif' : 'Désactivé'}</td>
                      <td className="cr-admin-cr-actions">
                        {!edite && (
                          <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit" disabled={occupe}
                            onClick={() => setEdition({ identifiant: c.identifiant, roles: [...c.roles] })}>
                            Rôles
                          </button>
                        )}
                        <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit" disabled={occupe || !c.actif}
                          onClick={() => motDePasse(c)}>
                          Nouveau mot de passe
                        </button>
                        {!moi && (
                          <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit" disabled={occupe}
                            onClick={() => changerEtat(c)}>
                            {c.actif ? 'Désactiver' : 'Réactiver'}
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {donnees.traces?.length > 0 && (
            <details className="cr-admin-detail">
              <summary>Dernières actions</summary>
              <ul className="cr-admin-traces">
                {donnees.traces.map((t, i) => <li key={i}>{texteTrace(t)}</li>)}
              </ul>
            </details>
          )}
        </>
      )}
      <Confirmer {...fenetre} />
    </div>
  )
}
