import { useRef, useState } from 'react'
import { projets } from '../../lib/api'
import { useRequete } from '../../lib/hooks'
import { dateHeure } from '../PageModule'
import { actionPermise, identifiantRequete, revisionValide } from './decisionMetierUtils'

const LIBELLES = { approuvee: 'Approuvée', revoquee: 'Révoquée' }

function Journal({ projetId, depotId, fonctionnalite, revision, revisionCatalogue, aJour }) {
  const [avant, setAvant] = useState(undefined)
  const [motif, setMotif] = useState('')
  const [requete, setRequete] = useState(null)
  const [enCours, setEnCours] = useState(false)
  const [erreurEnvoi, setErreurEnvoi] = useState('')
  const verrou = useRef(false)
  const { donnees, erreur, chargement, recharger } = useRequete(() =>
    projets.decisionsTraceabilite(projetId, depotId, fonctionnalite, revision, avant),
    [projetId, depotId, fonctionnalite, revision, avant])
  const lignes = donnees?.decisions || []
  const derniere = !avant ? lignes[0] : null
  const action = !avant && !chargement && !erreur && donnees
    ? actionPermise({ derniere, aJour, revision, revisionCatalogue }) : null

  async function envoyer(e) {
    e.preventDefault()
    if (verrou.current) return
    let corps = requete
    if (!corps) {
      if (!action || !motif.trim()) return
      try {
        corps = { fonctionnalite, revision, decision: action, motif: motif.trim(),
          request_id: identifiantRequete(), precedent: derniere?.id ?? null }
      } catch {
        setErreurEnvoi('Impossible de générer un identifiant sécurisé.')
        return
      }
    }
    verrou.current = true
    setEnCours(true)
    setRequete(corps)
    setErreurEnvoi('')
    try {
      await projets.deciderTraceabilite(projetId, depotId, corps)
      setRequete(null)
      setMotif('')
      await recharger()
    } catch (exc) {
      if (exc.statut === 0 || exc.statut >= 500 || !exc.statut) {
        setErreurEnvoi('Résultat non confirmé. Réessayez la même décision pour éviter un doublon.')
      } else {
        setRequete(null)
        setErreurEnvoi(exc.message)
        await recharger()
      }
    } finally {
      verrou.current = false
      setEnCours(false)
    }
  }

  return <section aria-label="Journal des décisions métier">
    <p className="pj-note">Révision : <code>{revision}</code>. Cette décision ne prouve ni qualification complète ni mise en service.</p>
    {revision !== revisionCatalogue && <p className="pj-note">Révision historique : seule une révocation est possible.</p>}
    {erreur && <p role="alert" className="pj-erreur">{erreur.message}</p>}
    {chargement && <p className="pj-note" role="status">Chargement…</p>}
    {!chargement && !erreur && <>
      {!avant && <p><strong>{derniere ? LIBELLES[derniere.decision] : 'Aucune décision enregistrée'}</strong></p>}
      <ul>{lignes.map(d => <li key={d.id}>{dateHeure(d.decide_le)} · {LIBELLES[d.decision]} · {d.acteur}<p>{d.motif}</p></li>)}</ul>
    </>}
    {!requete && !enCours && !chargement && !erreur && donnees?.suite && <button className="pj-btn" type="button" onClick={() => setAvant(donnees.suite)}>Plus anciennes</button>}
    {avant && <button className="pj-btn" type="button" onClick={() => setAvant(undefined)}>Dernières décisions</button>}
    {(action || requete) && <form className="pj-formulaire" onSubmit={envoyer}>
      <label className="pj-champ"><span>Motif de la décision</span><textarea required maxLength={1000} value={motif}
        disabled={enCours || !!requete} onChange={e => setMotif(e.target.value)} /></label>
      <button className="pj-btn pj-btn--primaire" type="submit" disabled={enCours || (!requete && !motif.trim())}>
        {requete ? 'Réessayer la même décision' : action === 'revoquee' ? 'Révoquer cette approbation' : 'Approuver cette révision'}
      </button>
    </form>}
    {erreurEnvoi && <p role="alert" className="pj-erreur">{erreurEnvoi}</p>}
  </section>
}

export default function DecisionsMetier({ revisionCatalogue, ...props }) {
  const [historique, setHistorique] = useState('')
  const [revision, setRevision] = useState(revisionCatalogue)
  return <div className="pj-proposition">
    <form className="pj-formulaire" onSubmit={e => { e.preventDefault(); if (revisionValide(historique)) setRevision(historique) }}>
      <label className="pj-champ"><span>Consulter une autre révision (SHA complet)</span><input value={historique} maxLength={40} onChange={e => setHistorique(e.target.value)} /></label>
      <button type="submit" className="pj-btn" disabled={!revisionValide(historique)}>Consulter</button>
      {revision !== revisionCatalogue && <button type="button" className="pj-btn" onClick={() => setRevision(revisionCatalogue)}>Révision du catalogue</button>}
    </form>
    <Journal key={revision} {...props} revision={revision} revisionCatalogue={revisionCatalogue} />
  </div>
}
