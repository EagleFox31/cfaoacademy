import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icone } from './BlocAppel'
import { versAvis, versEtape } from '../../utils/adressesModule'
import { modeBloc } from '../../utils/etapeEvaluations'

/**
 * Le mode d'un bloc de l'etape 4 (notes, questionnaires) : `null` replie
 * sur sa synthese, `'voir'` sans saisie, `'modifier'` en saisie. Complet,
 * il s'ouvre replie ; incomplet, en saisie (en consultation s'il est en
 * lecture seule). `saisir()` fixe le mode a la premiere saisie : le bloc
 * ne se replie pas sous les doigts quand la derniere note arrive.
 */
export function useModeBloc(complet, lecture) {
  const [choisi, setChoisi] = useState(undefined)
  const mode = modeBloc(choisi, complet, lecture)
  return { mode, choisir: setChoisi, saisir: () => setChoisi(m => (m === undefined ? 'modifier' : m)) }
}

/** Les actions de l'en-tete d'un bloc complet : Voir / Modifier / Replier. */
export function ActionsBloc({ complet, lecture, mode, choisir, controle }) {
  if (!complet) return null
  const classe = 'crm-btn crm-btn--s crm-btn--sm cra-act'
  return (
    <span className="cre-pousse cra-actions">
      {/* Memes cles : le bouton presse reste en place et garde le focus. */}
      {mode !== 'modifier' && (
        <button key="voir" type="button" className={classe} aria-expanded={mode === 'voir'} aria-controls={controle}
          onClick={() => choisir(mode === 'voir' ? null : 'voir')}>
          <Icone nom={mode === 'voir' ? 'replier' : 'oeil'} />{mode === 'voir' ? 'Replier' : 'Voir'}
        </button>
      )}
      {!lecture && (mode === 'modifier' ? (
        <button key="modifier" type="button" className={classe} aria-expanded="true" aria-controls={controle}
          onClick={() => choisir(null)}>
          <Icone nom="replier" />Replier
        </button>
      ) : (
        <button key="modifier" type="button" className={classe}
          aria-expanded={mode === 'voir' ? undefined : 'false'} aria-controls={mode === 'voir' ? undefined : controle}
          onClick={() => choisir('modifier')}>
          <Icone nom="crayon" />Modifier
        </button>
      ))}
    </span>
  )
}

const POINT = { ok: 'p', cours: 'r', ko: 'a', nul: 'nul' }

/** La synthese repliee d'un bloc : trois chiffres du groupe, sans rang. */
export function SyntheseChiffres({ chiffres, libelle }) {
  return (
    <div className="cra-synthese crv-synthese">
      <ul className="cra-chiffres" aria-label={libelle}>
        {chiffres.map(c => (
          <li key={c.libelle} className={`cra-chiffre cra-chiffre--${POINT[c.ton] || 'nul'}`}>
            <span>{c.libelle}</span>
            <strong>{c.valeur}</strong>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Le bandeau d'un effacement qui se rattrape (`refAnnuler` : son bouton « Annuler »). */
export function BandeauAnnuler({ annulable, onAnnuler, onFermer, refAnnuler }) {
  if (!annulable) return null
  return (
    <p className="crv-bandeau" role="status">
      <span>{annulable.texte}</span>
      <button ref={refAnnuler} type="button" className="crm-btn crm-btn--s crm-btn--sm" onClick={onAnnuler}>Annuler</button>
      <button type="button" className="crv-bandeau-x" aria-label="Masquer" onClick={onFermer}>
        <Icone nom="croix" />
      </button>
    </p>
  )
}

const PASTILLE = { termine: 'ok', en_cours: 'cours', a_rediger: 'vide' }
const ETAT = { termine: 'fait', en_cours: 'en-cours', a_rediger: 'a-faire' }

/**
 * Le sommaire « Les deux évaluations » de la carte laterale : les notes et
 * l'avis, chacun avec son avancement, la page affichee marquee.
 */
export function SommaireEvaluations({ id, notes, avis, affiche, depuis }) {
  const pages = [
    { cle: 'notes', libelle: 'Les notes des tests', vers: versEtape(id, 4), badge: notes },
    { cle: 'avis', libelle: 'L’avis des stagiaires', vers: versAvis(id), badge: avis },
  ]
  const faites = pages.filter(p => p.badge.statut === 'termine').length
  return (
    <nav className="crj-som" aria-labelledby="crv-som-titre">
      <div className="crj-som-h">
        <h3 id="crv-som-titre">Les deux évaluations</h3>
        <p className="crj-som-c">{faites} sur 2 terminée{faites > 1 ? 's' : ''}</p>
      </div>
      <ol className="crj-som-l">
        {pages.map((p, i) => {
          const ici = p.cle === affiche
          return (
            <li key={p.cle}>
              <Link className={`crj-som-i crj-som-i--${ETAT[p.badge.statut]}`} to={p.vers} state={{ depuis }}
                aria-current={ici ? 'page' : undefined}>
                <span className={`crj-som-n crj-som-n--${PASTILLE[p.badge.statut]}`} aria-hidden="true">{i + 1}</span>
                <span className="crj-som-t">{p.libelle}</span>
                <span className="crj-som-e">{p.badge.libelle}</span>
                {ici && <span className="crm-vh">, page affichée</span>}
              </Link>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
