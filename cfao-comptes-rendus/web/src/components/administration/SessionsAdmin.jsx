import { useState } from 'react'
import { confirmationRetirer } from '../../utils/textesConfirmation'
import Confirmer from '../cr/Confirmer'
import useConfirmation from '../../hooks/useConfirmation'
import {
  ajouterAnimateur, ajouterStagiaire, champsChanges, chercherSessions, corrigerSession, formulaireDe, lieuAvecPays, lireFiche,
  marquerAbsent, messageEchec, modifierAnimateur, nbJours, retirerAnimateur, retirerStagiaire, texteCorrection,
} from '../../utils/sessionsAdmin'

// Lignes de résultats affichées au plus ; au-delà, on demande d'affiner la recherche.
const LISTE_MAX = 100
const dateFr = iso => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('fr-FR') : '')

/** Le bandeau qui dit d'où vient la session et ce qui est figé. */
function Bandeau({ session, motifs }) {
  const commencee = motifs.includes('commencee') && (
    <p className="cr-admin-bandeau">
      Les comptes rendus déjà créés gardent l’en-tête et la liste de stagiaires copiés à leur création.
      Retirer un formateur ou changer son compte change qui accède au compte rendu partagé.
    </p>
  )
  if (motifs.includes('planning')) {
    return (
      <>
        <p className="cr-admin-bandeau">
          Session venue du planning : il fait foi. Corrigez l’en-tête, les dates et les formateurs dans le planning ;
          ici, seuls les stagiaires se corrigent.
        </p>
        {commencee}
      </>
    )
  }
  return (
    <>
      <p className="cr-admin-bandeau">
        Session venue du fichier référentiel : au prochain réimport, le fichier l’emporte sur cette correction.
        Corrigez aussi le fichier source. Attention : le réimport reconnaît une session à son numéro et à sa date
        de début ; après une correction du début, il recrée une seconde session à l’ancienne date.
        {motifs.includes('commencee') && ' Les dates sont figées : un compte rendu ou un appel existe déjà.'}
        {session.formation ? ' Le libellé vient de la formation rattachée.' : ''}
      </p>
      {commencee}
    </>
  )
}

/** En-tête et dates. */
function Entete({ fiche, agir, occupe }) {
  const { session, modifiable, formations, limites = {} } = fiche
  const [form, setForm] = useState(() => formulaireDe(session))
  const champs = champsChanges(formulaireDe(session), form, modifiable)
  const jours = nbJours(form.debut, form.fin)
  const datesKo = modifiable.dates && (jours === 0 || jours > limites.joursMax)
  const maj = c => e => setForm({ ...form, [c]: e.target.value })
  const enregistrer = e => {
    e.preventDefault()
    agir('entete', () => corrigerSession(session.id, champs), 'Session corrigée.')
  }
  const bloque = !modifiable.entete
  return (
    <form className="cr-admin-compte-form" onSubmit={enregistrer}>
      <label className="cr-admin-fichier">
        Formation
        <select value={form.formation} disabled={bloque} onChange={maj('formation')}>
          <option value="">(aucune)</option>
          {formations.map(f => <option key={f.code} value={f.code}>{f.code} · {f.libelle}</option>)}
        </select>
      </label>
      <label className="cr-admin-fichier">
        Libellé
        <input value={form.formation ? (formations.find(f => f.code === form.formation)?.libelle || '') : form.libelle}
          disabled={bloque || Boolean(form.formation)} maxLength={limites.libelle} onChange={maj('libelle')} />
      </label>
      <label className="cr-admin-fichier">
        Lieu
        <input value={form.lieu} disabled={bloque} maxLength={limites.lieu} onChange={maj('lieu')} />
      </label>
      <label className="cr-admin-fichier">
        Pays
        <input value={form.pays} disabled={bloque} maxLength={limites.pays} onChange={maj('pays')} />
      </label>
      <label className="cr-admin-fichier">
        Début
        <input type="date" value={form.debut} disabled={!modifiable.dates} onChange={maj('debut')} />
      </label>
      <label className="cr-admin-fichier">
        Fin
        <input type="date" value={form.fin} disabled={!modifiable.dates} onChange={maj('fin')} />
      </label>
      {datesKo && (
        <p className="cr-admin-alerte" role="alert">
          {!form.debut || !form.fin ? 'Indiquez le début et la fin.'
            : jours === 0 ? 'La fin précède le début.' : `${limites.joursMax} jours au plus (${jours} demandés).`}
        </p>
      )}
      <div className="cr-admin-cr-actions">
        <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit"
          disabled={!Object.keys(champs).length || Boolean(occupe)} onClick={() => setForm(formulaireDe(session))}>
          Annuler
        </button>
        <button type="submit" className="cr-btn cr-btn--primary cr-btn--petit"
          disabled={!Object.keys(champs).length || datesKo || Boolean(occupe)}>
          {occupe === 'entete' ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </div>
    </form>
  )
}

/** Les formateurs de la session. */
function Animateurs({ fiche, agir, occupe }) {
  const { session, modifiable, formateurs, limites = {} } = fiche
  const [nouveau, setNouveau] = useState({ nom: '', formateurId: '' })
  const bloque = !modifiable.animateurs
  const fige = bloque || Boolean(occupe)
  const { confirmer, fenetre } = useConfirmation()
  const ajouter = e => {
    e.preventDefault()
    agir('anim-ajout', () => ajouterAnimateur(session.id, nouveau), `Formateur ${nouveau.nom} ajouté.`)
      .then(ok => ok && setNouveau({ nom: '', formateurId: '' }))
  }
  const choisirCompte = id => {
    const f = formateurs.find(x => x.id === id)
    setNouveau({ formateurId: id, nom: nouveau.nom || f?.nom || '' })
  }
  return (
    <>
      <h3 className="cr-admin-rapport-titre">Formateurs</h3>
      <div className="cr-table-wrap">
        <table className="cr-journal">
          <thead>
            <tr>
              <th scope="col">Nom</th>
              <th scope="col">Compte rattaché</th>
              <th scope="col">Externe</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {(session.animateurs || []).map(a => (
              <tr key={a.pk}>
                <td>{a.nom}</td>
                <td>
                  <select aria-label={`Compte de ${a.nom}`} value={a.id || ''} disabled={fige}
                    onChange={e => agir(`anim-${a.pk}`, () => modifierAnimateur(session.id, a.pk, { formateurId: e.target.value }),
                      `Compte de ${a.nom} enregistré.`)}>
                    <option value="">(aucun)</option>
                    {formateurs.map(f => <option key={f.id} value={f.id}>{f.nom}</option>)}
                  </select>
                </td>
                <td>
                  <input type="checkbox" aria-label={`${a.nom} est externe`} checked={a.externe}
                    disabled={fige}
                    onChange={e => agir(`anim-${a.pk}`, () => modifierAnimateur(session.id, a.pk, { externe: e.target.checked }),
                      `${a.nom} : ${e.target.checked ? 'externe' : 'du centre'}.`)} />
                </td>
                <td className="cr-admin-cr-actions">
                  <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit" disabled={fige}
                    aria-label={`Retirer ${a.nom}`}
                    onClick={async () => (await confirmer(confirmationRetirer(a.nom, 'animateurs')))
                      && agir(`anim-${a.pk}`, () => retirerAnimateur(session.id, a.pk), `${a.nom} retiré.`)}>
                    Retirer
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!bloque && (
        <form className="cr-admin-compte-form" onSubmit={ajouter}>
          <label className="cr-admin-fichier">
            Compte formateur
            <select value={nouveau.formateurId} disabled={Boolean(occupe)} onChange={e => choisirCompte(e.target.value)}>
              <option value="">(aucun : externe)</option>
              {formateurs.map(f => <option key={f.id} value={f.id}>{f.nom}</option>)}
            </select>
          </label>
          <label className="cr-admin-fichier">
            Nom affiché
            <input value={nouveau.nom} maxLength={limites.animateur} required disabled={Boolean(occupe)}
              onChange={e => setNouveau({ ...nouveau, nom: e.target.value })} />
          </label>
          <div className="cr-admin-cr-actions">
            <button type="submit" className="cr-btn cr-btn--primary cr-btn--petit"
              disabled={!nouveau.nom.trim() || Boolean(occupe)}>
              Ajouter le formateur
            </button>
          </div>
        </form>
      )}
      <Confirmer {...fenetre} />
    </>
  )
}

/** Les stagiaires inscrits. */
function Stagiaires({ fiche, agir, occupe }) {
  const { session, limites = {} } = fiche
  const fige = Boolean(occupe)
  const { confirmer, fenetre } = useConfirmation()
  const vide = { nom: '', prenom: '', pays: session.paysHote || '' }
  const [nouveau, setNouveau] = useState(vide)
  const ajouter = e => {
    e.preventDefault()
    agir('stag-ajout', () => ajouterStagiaire(session.id, nouveau), `${nouveau.nom.toUpperCase()} inscrit.`)
      .then(ok => ok && setNouveau(vide))
  }
  return (
    <>
      <h3 className="cr-admin-rapport-titre">Stagiaires</h3>
      <div className="cr-table-wrap">
        <table className="cr-journal">
          <thead>
            <tr>
              <th scope="col">Nom</th>
              <th scope="col">Prénom</th>
              <th scope="col">Pays</th>
              <th scope="col">Absent</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {session.participants.map(p => (
              <tr key={p.id}>
                <td>{p.nom}</td>
                <td>{p.prenom}</td>
                <td>{p.pays}</td>
                <td>
                  <input type="checkbox" aria-label={`${p.nom} ${p.prenom} absent`} checked={p.absent}
                    disabled={fige}
                    onChange={e => agir(`stag-${p.id}`, () => marquerAbsent(session.id, p.id, e.target.checked),
                      `${p.nom} marqué ${e.target.checked ? 'absent' : 'présent'}.`)} />
                </td>
                <td className="cr-admin-cr-actions">
                  {p.retirable ? (
                    <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit" disabled={fige}
                      aria-label={`Retirer ${p.nom} ${p.prenom}`}
                      onClick={async () => (await confirmer(confirmationRetirer(`${p.nom} ${p.prenom}`, 'stagiaires')))
                        && agir(`stag-${p.id}`, () => retirerStagiaire(session.id, p.id), `${p.nom} retiré.`)}>
                      Retirer
                    </button>
                  ) : <span className="cr-panel-hint">Cité par un compte rendu ou un appel</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form className="cr-admin-compte-form" onSubmit={ajouter}>
        <label className="cr-admin-fichier">
          Nom
          <input value={nouveau.nom} maxLength={limites.nom} required disabled={fige} onChange={e => setNouveau({ ...nouveau, nom: e.target.value })} />
        </label>
        <label className="cr-admin-fichier">
          Prénom
          <input value={nouveau.prenom} maxLength={limites.prenom} disabled={fige} onChange={e => setNouveau({ ...nouveau, prenom: e.target.value })} />
        </label>
        <label className="cr-admin-fichier">
          Pays
          <input value={nouveau.pays} maxLength={limites.pays} disabled={fige} onChange={e => setNouveau({ ...nouveau, pays: e.target.value })} />
        </label>
        <div className="cr-admin-cr-actions">
          <button type="submit" className="cr-btn cr-btn--primary cr-btn--petit"
            disabled={!nouveau.nom.trim() || fige}>
            Inscrire le stagiaire
          </button>
        </div>
      </form>
      <Confirmer {...fenetre} />
    </>
  )
}

/** La fiche de correction d'une session. */
function Fiche({ fiche, setFiche, onFermer }) {
  const [message, setMessage] = useState('')
  const [erreur, setErreur] = useState('')
  const [enCours, setEnCours] = useState('')
  const [version, setVersion] = useState(0)
  const { session, motifs, corrections } = fiche

  const agir = async (cle, action, reussite) => {
    if (enCours) return false
    setEnCours(cle)
    setMessage('')
    setErreur('')
    try {
      setFiche(await action())
      if (cle === 'entete') setVersion(v => v + 1) // le formulaire d'en-tête repart de la fiche
      setMessage(reussite)
      return true
    } catch (e) {
      setErreur(messageEchec(e))
      return false
    } finally {
      setEnCours('')
    }
  }

  return (
    <div className="cr-admin-rapport">
      <div className="cr-admin-cr-outils">
        <h3 className="cr-admin-rapport-titre">
          {session.codeSession} · {session.moduleFormation}
          <span className="cr-admin-rapport-fichier"> — du {dateFr(session.debut)} au {dateFr(session.fin)}</span>
        </h3>
        <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit" disabled={Boolean(enCours)}
          onClick={onFermer}>Fermer</button>
      </div>
      <Bandeau session={session} motifs={motifs} />
      <p className="cr-panel-hint" role="status" aria-live="polite">{message}</p>
      {erreur && <p className="cr-admin-alerte" role="alert">{erreur}</p>}
      <Entete key={`e${version}`} fiche={fiche} agir={agir} occupe={enCours} />
      <Animateurs fiche={fiche} agir={agir} occupe={enCours} />
      <Stagiaires fiche={fiche} agir={agir} occupe={enCours} />
      <h3 className="cr-admin-rapport-titre">Corrections</h3>
      {corrections.length ? (
        <ul className="cr-admin-traces">
          {corrections.map((t, i) => <li key={`${t.le}-${i}`}>{texteCorrection(t)}</li>)}
        </ul>
      ) : <p className="cr-panel-hint">Aucune correction à la main.</p>}
    </div>
  )
}

/**
 * Correction à la main des sessions (D3), à l'administrateur du référentiel :
 * recherche, puis fiche (en-tête, dates, formateurs, stagiaires, trace).
 * Le numéro de session ne change jamais ; le service décide de chaque action.
 */

export default function SessionsAdmin() {
  const [q, setQ] = useState('')
  const [mois, setMois] = useState('')
  const [resultats, setResultats] = useState(null)
  const [fiche, setFiche] = useState(null)
  const [message, setMessage] = useState('')
  const [enCours, setEnCours] = useState(false)
  const [ouverture, setOuverture] = useState(null)

  const rechercher = async () => {
    setEnCours(true)
    setMessage('')
    try {
      setResultats(await chercherSessions({ q, mois }))
    } catch (err) {
      setMessage(`Échec de la recherche : ${err.message}`)
    } finally {
      setEnCours(false)
    }
  }
  const chercher = e => {
    e.preventDefault()
    rechercher()
  }
  // En fermant la fiche, la liste reprend les dates et le lieu corrigés.
  const fermer = () => {
    setFiche(null)
    if (resultats) rechercher()
  }

  const ouvrir = async id => {
    if (ouverture) return
    setOuverture(id)
    setMessage('')
    try {
      const f = await lireFiche(id)
      if (f) setFiche(f)
      else setMessage('Accès refusé.')
    } catch (err) {
      setMessage(messageEchec(err))
    } finally {
      setOuverture(null)
    }
  }

  return (
    <div className="cr-panel">
      <div className="cr-panel-head">
        <h2 className="cr-panel-title">Sessions</h2>
        <p className="cr-panel-hint">
          Corriger une session : libellé, dates, lieu, formateurs, stagiaires. Le numéro de session ne change pas ;
          chaque correction est tracée.
        </p>
      </div>
      <form className="cr-admin-cr-outils" onSubmit={chercher}>
        <label className="cr-admin-fichier">
          Rechercher (numéro, formation, lieu, formateur)
          <input type="search" value={q} onChange={e => setQ(e.target.value)} />
        </label>
        <label className="cr-admin-fichier">
          Mois
          <input type="month" value={mois} onChange={e => setMois(e.target.value)} />
        </label>
        <button type="submit" className="cr-btn cr-btn--primary cr-btn--petit" disabled={enCours}>
          {enCours ? 'Recherche…' : 'Chercher'}
        </button>
      </form>
      {message && <p className="cr-admin-alerte" role="alert">{message}</p>}
      {fiche ? (
        <Fiche fiche={fiche} setFiche={setFiche} onFermer={fermer} />
      ) : Array.isArray(resultats) && (
        resultats.length ? (
          <div className="cr-table-wrap">
            <table className="cr-journal">
              <thead>
                <tr>
                  <th scope="col">Session</th>
                  <th scope="col">Formation</th>
                  <th scope="col">Dates</th>
                  <th scope="col">Lieu</th>
                  <th scope="col">Origine</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {resultats.slice(0, LISTE_MAX).map(s => (
                  <tr key={s.id}>
                    <td>{s.codeSession}</td>
                    <td>{s.moduleFormation}</td>
                    <td>{dateFr(s.debut)} – {dateFr(s.fin)}</td>
                    <td>{lieuAvecPays(s.lieu, s.paysHote)}</td>
                    <td>{s.source === 'planning' ? 'Planning' : 'Fichier'}</td>
                    <td className="cr-admin-cr-actions">
                      <button type="button" className="cr-btn cr-btn--ghost cr-btn--petit" disabled={Boolean(ouverture)}
                        aria-label={`Corriger la session ${s.codeSession}`} onClick={() => ouvrir(s.id)}>
                        {ouverture === s.id ? 'Ouverture…' : 'Corriger'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {resultats.length > LISTE_MAX && (
              <p className="cr-panel-hint">{resultats.length} sessions : seules les {LISTE_MAX} premières sont montrées. Affinez la recherche.</p>
            )}
          </div>
        ) : <p className="cr-panel-hint">Aucune session ne correspond.</p>
      )}
    </div>
  )
}
