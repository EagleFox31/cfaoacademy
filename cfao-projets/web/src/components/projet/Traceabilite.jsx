import { useState } from 'react'
import { projets } from '../../lib/api'
import { useRequete } from '../../lib/hooks'
import DecisionsMetier from './DecisionsMetier'
import { dateHeure } from '../PageModule'

const LIBELLES = { en_cours_de_realisation: 'En cours de réalisation', etat_a_confirmer: 'État à confirmer' }

const CRITERES = { passed: 'Réussi', failed: 'Échec', pending: 'À vérifier' }
const HISTORIQUE = { ...LIBELLES, hors_catalogue: 'Retiré du catalogue', '': 'Première observation' }

function Historique({ projetId, depotId, fonctionnalite }) {
  const [avant, setAvant] = useState(undefined)
  const { donnees, erreur, chargement } = useRequete(() =>
    projets.historiqueTraceabilite(projetId, depotId, fonctionnalite, avant), [projetId, depotId, fonctionnalite, avant])
  return <div>
    {erreur && <p className="pj-erreur">{erreur.message}</p>}
    {chargement && <p className="pj-note">Chargement…</p>}
    {!chargement && !erreur && donnees?.transitions?.length === 0 && <p className="pj-note">Pas de changement enregistré.</p>}
    {!chargement && !erreur && <ul>{donnees?.transitions?.map((t,i) =>
      <li key={t.observe_le + ':' + i}>{dateHeure(t.observe_le)} · {HISTORIQUE[t.avant] || t.avant} → {HISTORIQUE[t.apres] || t.apres}</li>
    )}</ul>}
    {donnees?.suite && !chargement && <button className="pj-btn" type="button" onClick={() => setAvant(donnees.suite)}>Plus anciens</button>}
    {avant && <button className="pj-btn" type="button" onClick={() => setAvant(undefined)}>Derniers changements</button>}
  </div>
}

function Depot({ depot, projetId, peutDecider }) {
  const [decision, setDecision] = useState(null)
  const [historique, setHistorique] = useState(null)
  const [filtre, setFiltre] = useState('')
  const [recherche, setRecherche] = useState('')
  const p = depot.projection || {}
  const features = p.features || []
  const installation = p.deploiement || {}
  const criteria = p.qualification?.criteria || []
  const visibles = features.filter(f => (!filtre || filtre === f.maturity) &&
    (f.id + ' ' + f.description).toLowerCase().includes(recherche.toLowerCase()))
  const base = 'https://github.com/' + depot.repository.split('/').map(encodeURIComponent).join('/')
  return <section className="pj-panneau">
    <div className="pj-panneau-titre"><h2>{depot.repository}</h2><span className="pj-note">{features.length} fonctionnalités</span></div>
    <p className="pj-note">Dernière vérification : {dateHeure(depot.actualise_le)}. Les commits observés sont partiels.</p>
    {!depot.a_jour && <p role="status" className="pj-note">Données non actualisées : les états affichés ne sont pas confirmés aujourd’hui.</p>}
    <p className="pj-note">{p.qualification?.etat === 'observe' ? `${criteria.length} critère(s) de test cartographié(s) pour cette révision. Ce résultat ne qualifie pas toute la fonctionnalité.` : 'Aucun rapport de qualification vérifiable pour cette révision.'}</p>
    {installation.modules?.length > 0 && <section aria-label="Versions observées">
      <h3>Versions observées · {installation.environnement}</h3>
      <p className="pj-note">État lors de la dernière collecte, pas une mesure en temps réel. La présence d’une révision ne prouve pas la disponibilité fonctionnelle.</p>
      <ul>{installation.modules.map(m => <li key={m.module}>{m.module} : {({
        correspond:'Révision du catalogue observée', different:'Autre révision observée', mixte:'Plusieurs révisions observées',
        obsolete:'Observation périmée', inconnu:'Révision inconnue', indisponible:'Supervision indisponible'
      }[m.etat] || 'État inconnu')}{m.observed_at && <> · {dateHeure(m.observed_at)}</>}</li>)}</ul>
    </section>}
    {!features.length ? <div className="pj-vide">Aucune observation exploitable pour le moment.</div> : <>
      <div className="pj-formulaire-actions">
        <label className="pj-champ"><span>Rechercher une fonctionnalité</span><input value={recherche} onChange={e => setRecherche(e.target.value)} /></label>
        <label className="pj-champ"><span>État observé</span><select value={filtre} onChange={e => setFiltre(e.target.value)}>
          <option value="">Tous les états</option>{Object.entries(LIBELLES).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
        </select></label>
      </div>
      <p className="pj-note">{visibles.length} résultat(s). Une fusion ne prouve pas la mise en service.</p>
      <ul className="pj-taches">{visibles.map(f => <li className="pj-tache" key={f.id}>
        <div><div className="pj-tache-titre">{f.description}</div><div className="pj-tache-meta">{f.id} · {depot.a_jour ? (LIBELLES[f.maturity] || 'État à confirmer') : 'État à revalider'}</div>
          {criteria.filter(t => t.feature === f.id).map(t => <p className="pj-note" key={t.id}>{t.id.replaceAll('-', ' ')} : {CRITERES[t.result] || 'À vérifier'}{p.qualification?.run_id && <> · <a href={base + '/actions/runs/' + encodeURIComponent(p.qualification.run_id)} target="_blank" rel="noreferrer">Rapport CI</a></>}</p>)}
          <button className="pj-btn pj-btn--petit" type="button" aria-expanded={historique === f.id} onClick={() => setHistorique(historique === f.id ? null : f.id)}>Historique</button>
          {historique === f.id && <Historique key={f.id} projetId={projetId} depotId={depot.depot_id} fonctionnalite={f.id} />}
          {peutDecider && /^[a-f0-9]{40}$/.test(p.revision_catalogue || '') && <>
            <button className="pj-btn pj-btn--petit" type="button" aria-expanded={decision === f.id}
              onClick={() => setDecision(decision === f.id ? null : f.id)}>Décisions métier</button>
            {decision === f.id && <DecisionsMetier key={f.id + ':' + p.revision_catalogue} projetId={projetId}
              depotId={depot.depot_id} fonctionnalite={f.id} revisionCatalogue={p.revision_catalogue} aJour={depot.a_jour} />}
          </>}
          {f.observations?.length > 0 && <details><summary>{f.observations.length} preuve(s) technique(s)</summary><ul>
            {f.observations.map(o => <li key={o.kind + ':' + o.id}><a href={base + '/' + ({issue:'issues',pull_request:'pull',commit:'commit'}[o.kind]) + '/' + encodeURIComponent(o.id)} target="_blank" rel="noreferrer">{({issue:'Issue',pull_request:'PR',commit:'Commit'}[o.kind])} {o.kind === 'commit' ? String(o.id).slice(0,8) : '#' + o.id}</a></li>)}
          </ul></details>}
        </div>
      </li>)}</ul>
      {!visibles.length && <div className="pj-vide">Aucune fonctionnalité ne correspond aux filtres.</div>}
    </>}
  </section>
}

export default function Traceabilite({ projetId, peutDecider = false }) {
  const { donnees, erreur, chargement, recharger } = useRequete(() => projets.traceabilite(projetId), [projetId])
  return <div>
    <div className="pj-panneau-titre"><h2>Suivi des fonctionnalités</h2><button className="pj-btn" type="button" onClick={() => recharger()} disabled={chargement}>Actualiser</button></div>
    {erreur && <div className="pj-erreur">{erreur.message}</div>}
    {chargement && <div className="pj-chargement">Chargement…</div>}
    {donnees?.depots?.length === 0 && <div className="pj-vide">Aucun dépôt configuré pour le suivi des fonctionnalités.</div>}
    {!erreur && donnees?.depots?.map(d => <Depot key={d.depot_id} depot={d} projetId={projetId} peutDecider={peutDecider} />)}
  </div>
}
