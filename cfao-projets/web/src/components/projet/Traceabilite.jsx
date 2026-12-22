import { useState } from 'react'
import { projets } from '../../lib/api'
import { useRequete } from '../../lib/hooks'
import { dateHeure } from '../PageModule'

const LIBELLES = { en_cours_de_realisation: 'En cours de réalisation', etat_a_confirmer: 'État à confirmer' }

function Depot({ depot }) {
  const [filtre, setFiltre] = useState('')
  const [recherche, setRecherche] = useState('')
  const p = depot.projection || {}
  const features = p.features || []
  const visibles = features.filter(f => (!filtre || filtre === f.maturity) &&
    (f.id + ' ' + f.description).toLowerCase().includes(recherche.toLowerCase()))
  const base = 'https://github.com/' + depot.repository.split('/').map(encodeURIComponent).join('/')
  return <section className="pj-panneau">
    <div className="pj-panneau-titre"><h2>{depot.repository}</h2><span className="pj-note">{features.length} fonctionnalités</span></div>
    <p className="pj-note">Dernière vérification : {dateHeure(depot.actualise_le)}. Les commits observés sont partiels.</p>
    {!depot.a_jour && <p role="status" className="pj-note">Données non actualisées : les états affichés ne sont pas confirmés aujourd’hui.</p>}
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
          {f.observations?.length > 0 && <details><summary>{f.observations.length} preuve(s) technique(s)</summary><ul>
            {f.observations.map(o => <li key={o.kind + ':' + o.id}><a href={base + '/' + ({issue:'issues',pull_request:'pull',commit:'commit'}[o.kind]) + '/' + encodeURIComponent(o.id)} target="_blank" rel="noreferrer">{({issue:'Issue',pull_request:'PR',commit:'Commit'}[o.kind])} {o.kind === 'commit' ? String(o.id).slice(0,8) : '#' + o.id}</a></li>)}
          </ul></details>}
        </div>
      </li>)}</ul>
      {!visibles.length && <div className="pj-vide">Aucune fonctionnalité ne correspond aux filtres.</div>}
    </>}
  </section>
}

export default function Traceabilite({ projetId }) {
  const { donnees, erreur, chargement, recharger } = useRequete(() => projets.traceabilite(projetId), [projetId])
  return <div>
    <div className="pj-panneau-titre"><h2>Suivi des fonctionnalités</h2><button className="pj-btn" type="button" onClick={() => recharger()} disabled={chargement}>Actualiser</button></div>
    {erreur && <div className="pj-erreur">{erreur.message}</div>}
    {chargement && <div className="pj-chargement">Chargement…</div>}
    {donnees?.depots?.length === 0 && <div className="pj-vide">Aucun dépôt configuré pour le suivi des fonctionnalités.</div>}
    {!erreur && donnees?.depots?.map(d => <Depot key={d.depot_id} depot={d} />)}
  </div>
}
