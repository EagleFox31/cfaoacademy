import BoutonsRedaction, { AlertePerime } from './BoutonsRedaction'

/**
 * Les deux commentaires libres de la page des resultats.
 *
 * Le modele les pose sous chaque graphique de la diapositive 17 :
 * `Rectangle 21` sous le taux de progression, `Rectangle 30` sous le
 * taux d'acquisition. Les textes d'invite reprennent les tournures du
 * modele, que le formateur adapte.
 */
const COMMENTAIRES_RESULTATS = [
  {
    cle: 'commentaireProgression',
    titre: 'Remarque sur la progression',
    exemple: 'Votre constat sur la progression du groupe',
  },
  {
    cle: 'commentaireAcquisition',
    titre: 'Remarque sur l’acquisition des compétences',
    exemple: 'Votre constat sur les compétences acquises',
  },
]

/** Les remarques de la page des resultats, avec leur redaction assistee
 *  (assistant et page « Le rapport »). `cle` : la cle de la page. */
export default function RemarquesResultats({ cle: page, valeur, onTexte, redaction }) {
  return (
    <div className="cr-res-commentaires">
      {COMMENTAIRES_RESULTATS.map(c => {
        const cle = `${page}.${c.cle}`
        const ch = redaction?.chiffres
        const possible = c.cle === 'commentaireProgression'
          ? ch?.progression != null
          : ch?.scoreFinal != null && ch?.saisis > 0
        const type = c.cle === 'commentaireProgression' ? 'progression' : 'acquisition'
        return (
          <div key={c.cle} className="cr-res-commentaire">
            <div className="cr-redac-entete">
              <label className="cr-field-label" htmlFor={`cr-${c.cle}`}>{c.titre}</label>
              <BoutonsRedaction
                aTexte={!!valeur(c.cle, '').trim()}
                enCours={redaction?.redigeant === type}
                desactive={!possible}
                raison="Saisissez d’abord les notes (étape 4)"
                onRediger={() => redaction?.constat(c.cle)}
                peutAnnuler={cle in (redaction?.avant || {})}
                onAnnuler={() => redaction?.annuler(cle)} />
            </div>
            <textarea id={`cr-${c.cle}`} className="cr-textarea cr-res-texte"
              value={valeur(c.cle, '')}
              placeholder={redaction?.defauts?.[c.cle] || c.exemple}
              onChange={e => onTexte(cle, e.target.value)} />
            <AlertePerime cle={cle} redaction={redaction}
              onRediger={() => redaction?.constat(c.cle)} />
          </div>
        )
      })}
      {redaction?.panne && (
        <p className="cr-redac-panne">
          Le service de rédaction ne répond pas : écrivez la remarque, ou réessayez.
        </p>
      )}
    </div>
  )
}
