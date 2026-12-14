import { useEffect, useRef, useState } from 'react'
import { chargerHistorique } from '../../utils/brouillonsCompteRendu'

/**
 * L'historique d'un compte rendu partage, en lecture seule : qui a
 * modifie quoi, et quand. Le plus recent en premier, comme le serveur le donne.
 */

// Les rubriques du compte rendu, dans les mots du formateur.
const LIBELLES = {
  intitule: 'Intitulé de la formation',
  codeFormation: 'Code de la formation',
  marque: 'Marque',
  lieu: 'Lieu',
  pays: 'Pays',
  debut: 'Date de début',
  fin: 'Date de fin',
  nbJours: 'Nombre de jours',
  numeroSession: 'Numéro de session',
  seuil: 'Seuil de réussite',
  type: 'Type de compte rendu',
  horsCatalogue: 'Formation hors catalogue',
  participants: 'Stagiaires',
  formateurs: 'Formateurs',
  formateur: 'Formateur',
  photos: 'Photos',
  photoGroupe: 'Photo de groupe',
  dispositions: 'Dispositions des photos',
  legendes: 'Légendes des photos',
  parties: 'Pages du compte rendu',
  satisfaction: 'Satisfaction',
  modules: 'Modules',
  baremes: 'Barèmes',
  objectifs: 'Objectifs',
  marquageObjectifs: 'Marquage des objectifs',
  fichesValidees: 'Fiches validées',
  bilanValide: 'Bilan validé',
  bilanVu: 'Bilan relu',
  termineLe: 'Compte rendu terminé',
  verrou: 'Verrou libéré',
}

// Les textes, par page puis par bloc : `textes.couverture.titre`.
const LIBELLES_TEXTES = {
  couverture: 'Page de garde',
  cloture: 'Dernière page',
  objectifs: 'Objectifs',
  resultats: 'Résultats',
  satisfaction: 'Satisfaction',
  bilan: 'Bilan',
  participants: 'Stagiaires',
  appreciation: 'Appréciation du formateur',
  commentaireProgression: 'Commentaire sur la progression',
  commentaireAcquisition: 'Commentaire sur les acquis',
}

// Ce que l'outil tient pour lui : l'etape atteinte, l'identite cote service,
// les notes brutes saisies, les filtres de la liste. Jamais montre.
const TECHNIQUES = new Set([
  'phase', 'atteinte', 'identServeur', 'infosModifiees', 'sessionId', 'manuel',
  'q', 'mois', '_id', 'modifieLe', 'revision', 'ecrivain', 'ecrivainCompte', 'empreintes', 'reinitialiseLe',
])

/** La cle d'une ligne : une revision peut revenir, jamais avec la meme heure et la meme place. */
export const cleDeLigne = (e, i) => `${e.revision}-${e.le}-${i}`

const majuscule = t => t.charAt(0).toUpperCase() + t.slice(1)

/**
 * Le nom d'une rubrique modifiee, tel qu'on le dit au formateur. Vide pour
 * une rubrique technique : elle ne se montre pas.
 */
export function libelleRubrique(rubrique) {
  const chemin = String(rubrique ?? '')
  if (!chemin) return ''
  const segments = chemin.split('.').filter(Boolean)
  const premier = segments[0] || chemin
  const dernier = segments.at(-1) || chemin
  if (TECHNIQUES.has(premier) || /Brut$/.test(dernier)) return ''
  if (premier === 'legendes' || premier === 'modesLegende') return LIBELLES.legendes
  if (premier === 'jours') return segments[1] ? `Jour ${segments[1]}` : 'Déroulé'
  if (premier === 'textes') {
    const texte = segments.slice(1)
    if (/^fiche-/.test(texte[0] || '')) return 'Appréciation d’un stagiaire'
    return LIBELLES_TEXTES[texte[0]] || LIBELLES_TEXTES[texte.at(-1)]
      || (texte.length ? majuscule(texte.at(-1)) : 'Textes')
  }
  return LIBELLES[chemin] || LIBELLES[premier] || LIBELLES[dernier] || majuscule(dernier)
}

/** Ce qu'une ligne d'historique dit avoir change ; une mise a jour sans rubrique visible se dit telle. */
export function resumeDeLigne(ligne) {
  const noms = [...new Set((ligne?.rubriques || []).map(libelleRubrique).filter(Boolean))]
  return noms.length ? noms.join(', ') : 'Mise à jour technique'
}

const FOCALISABLES = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * Le prochain element a focaliser sur Tab / Maj+Tab dans le panneau, ou
 * `null` quand le navigateur peut suivre son ordre : le focus ne sort pas.
 */
export function cibleDeTab(elements, actif, retour) {
  if (!elements.length) return null
  const premier = elements[0]
  const dernier = elements.at(-1)
  const dedans = elements.includes(actif)
  if (retour) return !dedans || actif === premier ? dernier : null
  return !dedans || actif === dernier ? premier : null
}

function quand(iso) {
  const d = iso ? new Date(iso) : null
  return d && !Number.isNaN(d.getTime())
    ? d.toLocaleString('fr-FR', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    })
    : ''
}

/**
 * `charger` : la source de l'historique ; l'administration passe la sienne
 * (resume sans contenu), le formateur garde celle de son compte rendu.
 */
export default function PanneauHistorique({ id, onFermer, charger = chargerHistorique }) {
  // `null` : le serveur ne repond pas.
  const [liste, setListe] = useState(undefined)
  const [essai, setEssai] = useState(0)
  const titre = useRef(null)
  const panneau = useRef(null)

  useEffect(() => {
    let actif = true
    setListe(undefined)
    charger(id)
      .then(l => { if (actif) setListe(l) })
      .catch(() => { if (actif) setListe(null) })
    return () => { actif = false }
  }, [id, essai, charger])

  // Le focus va au titre : le lecteur d'ecran annonce le panneau. A la
  // fermeture, il retourne a ce qui l'avait ouvert (le bouton « Historique »).
  useEffect(() => {
    const ouvreur = document.activeElement
    titre.current?.focus()
    return () => { if (ouvreur?.isConnected) ouvreur.focus?.() }
  }, [])

  useEffect(() => {
    const surTouche = e => {
      if (e.key === 'Escape') return onFermer()
      if (e.key !== 'Tab' || !panneau.current) return
      // Le focus reste dans le panneau, dans les deux sens.
      const elements = [...panneau.current.querySelectorAll(FOCALISABLES)].filter(el => !el.disabled)
      if (!elements.length) {
        e.preventDefault()
        titre.current?.focus()
        return
      }
      const cible = cibleDeTab(elements, document.activeElement, e.shiftKey)
      if (cible) {
        e.preventDefault()
        cible.focus()
      }
    }
    document.addEventListener('keydown', surTouche)
    return () => document.removeEventListener('keydown', surTouche)
  }, [onFermer])

  return (
    <div className="cr-histo-fond" onClick={e => { if (e.target === e.currentTarget) onFermer() }}>
      <section ref={panneau} className="cr-histo" role="dialog" aria-modal="true" aria-labelledby="cr-histo-titre">
        <header className="cr-histo-tete">
          <h2 id="cr-histo-titre" className="cr-histo-titre" tabIndex={-1} ref={titre}>
            Historique des modifications
          </h2>
          <button type="button" className="cr-btn cr-btn--ghost" onClick={onFermer}>
            Fermer
          </button>
        </header>

        {liste === undefined && <p className="cr-histo-etat" role="status">Chargement…</p>}
        {liste === null && (
          <div className="cr-histo-etat" role="alert">
            <p>L’historique ne se charge pas.</p>
            <button type="button" className="cr-btn cr-btn--primary" onClick={() => setEssai(n => n + 1)}>
              Réessayer
            </button>
          </div>
        )}
        {Array.isArray(liste) && liste.length === 0 && (
          <p className="cr-histo-etat">Aucune modification enregistrée.</p>
        )}
        {Array.isArray(liste) && liste.length > 0 && (
          <ul className="cr-histo-liste">
            {liste.map((e, i) => (
              <li key={cleDeLigne(e, i)} className="cr-histo-ligne">
                <p className="cr-histo-qui">
                  {e.auteurNom || 'Auteur inconnu'}
                  {quand(e.le) && ` · ${quand(e.le)}`}
                </p>
                <p className="cr-histo-quoi">
                  {resumeDeLigne(e)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
