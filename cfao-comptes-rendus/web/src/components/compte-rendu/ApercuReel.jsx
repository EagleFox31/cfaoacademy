import { useEffect, useRef, useState } from 'react'
import { signalerErreur } from '../../utils/journalErreurs'
import { adresse } from '../../lib/adresse'

/** Delai de frappe avant de convertir : sans lui chaque caractere lancerait une conversion. */
export const DIFFERE_APERCU = 400

/**
 * Lance la conversion de `demande` (`{ diapo, valeurs, voisines }`) apres le
 * differe de frappe et previent `pret(blob)` ou `echec(erreur)`. Renvoie de
 * quoi l'abandonner : une conversion depassee (autre page, demontage) est
 * abandonnee, pas seulement ignoree. Laissees en vol, elles occupaient les
 * connexions du navigateur et retardaient l'enregistrement du compte rendu
 * et le signe de vie du verrou.
 */
export function convertirPage(demande, { pret, echec }) {
  let annule = false
  const abandon = new AbortController()
  const minuteur = setTimeout(async () => {
    try {
      const r = await fetch(adresse('/apercu/page'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...demande, voisines: demande.voisines || [] }),
        signal: abandon.signal,
      })
      if (!r.ok) throw new Error(String(r.status))
      const blob = await r.blob()
      if (!annule) pret(blob)
    } catch (e) {
      if (!annule) echec(e)
    }
  }, DIFFERE_APERCU)
  return () => {
    annule = true
    clearTimeout(minuteur)
    abandon.abort()
  }
}

/**
 * L'image reelle de la diapositive, convertie depuis le modele.
 *
 * Le formateur doit voir la page telle qu'elle sortira de PowerPoint,
 * pas une reconstitution HTML qui s'en approche. Le service convertit
 * donc la vraie diapositive du modele, drapeaux remplis.
 *
 * La conversion prend une a trois secondes ; le cache du service rend
 * les suivantes immediates. Pendant qu'une nouvelle page se prepare,
 * l'ancienne image disparait : la garder affichee laissait croire que
 * la modification en cours etait deja visible, alors que ce n'etait
 * pas encore le cas. Un cadre neutre et un indicateur centre — icone
 * qui tourne, texte — disent sans ambiguite qu'une nouvelle version
 * arrive.
 *
 * Si le service ne repond pas, on le dit et on laisse la main au rendu
 * HTML : mieux vaut un apercu approchant que pas d'apercu du tout.
 *
 * `voisines` (`[{diapo, valeurs}]`) : les pages qui partagent ses tailles
 * de texte — les autres journees pour un jour, qui prennent toutes la
 * taille du plus long resume, comme dans le rapport.
 */
export default function ApercuReel({ diapo, valeurs, voisines, secours }) {
  const [image, setImage] = useState(null)
  const [etat, setEtat] = useState('attente')
  const dernier = useRef(0)

  useEffect(() => {
    if (!diapo) return undefined
    const marque = ++dernier.current

    // L'image affichee ne correspond plus : elle s'efface tout de suite,
    // sans attendre la fin du differe — sinon la page precedente resterait
    // visible le temps qu'il s'ecoule.
    setEtat('chargement')

    // Abandonnee au changement de page comme au demontage (`convertirPage`).
    return convertirPage({ diapo, valeurs, voisines }, {
      pret: blob => {
        if (marque !== dernier.current) return
        const url = URL.createObjectURL(blob)
        setImage(ancien => {
          if (ancien) URL.revokeObjectURL(ancien)
          return url
        })
        setEtat('pret')
      },
      echec: e => {
        setEtat('indisponible')
        signalerErreur("apercu d'une page", e, { diapo })
      },
    })
  }, [diapo, valeurs, voisines])

  if (etat === 'indisponible') {
    return (
      <div className="cr-apercu-reel cr-apercu-reel--secours">
        <p className="cr-apercu-avis">
          Aperçu PowerPoint indisponible : le service de conversion ne
          répond pas. Rendu approché ci-dessous.
        </p>
        {secours}
      </div>
    )
  }

  const chargement = etat === 'chargement'

  return (
    <div className="cr-apercu-reel">
      {image && !chargement ? (
        <img className="cr-apercu-image" src={image}
          alt="Aperçu de la page telle qu’elle sera dans le document" />
      ) : (
        <div className="cr-apercu-vide">
          {chargement && (
            <span className="cr-apercu-spinner" role="status">
              <span className="cr-apercu-roue" aria-hidden="true" />
              Actualisation de l’aperçu…
            </span>
          )}
        </div>
      )}
    </div>
  )
}
