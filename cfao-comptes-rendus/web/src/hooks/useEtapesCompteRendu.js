import { useCallback, useMemo } from 'react'
import { compteRenduTermine, etapeRemplie } from '../utils/pagesRapport'
import { journeesDe, resumeObjectifs } from '../utils/pageCompteRendu'
import { limiteDe, statutEtapes } from '../utils/statutEtapes'

/**
 * Ou en sont les cinq etapes d'un compte rendu : une seule regle pour la
 * page du compte rendu, les pages d'etape et l'assistant.
 * Renvoie `{ etapes, jours, commence, limite }` ; `limite` : l'index de la
 * derniere etape disponible. `joursAppel` (`useJoursAppel`, null sans
 * appel lu) : l'appel compte dans l'etat de chaque journee.
 */
export default function useEtapesCompteRendu(b, session, synthese, joursAppel = null) {
  const commence = Boolean(b.modifieLe)
  const jours = useMemo(() => journeesDe(b, session, joursAppel), [b, session, joursAppel])
  const remplie = useCallback(cle => (cle === 'session' ? Boolean(session?.moduleFormation && b.participants?.length)
    : cle === 'resultats' ? !!synthese.complet
      : etapeRemplie(cle, b, session, synthese)), [b, session, synthese])
  const termine = useMemo(() => compteRenduTermine(b, session), [b, session])
  const etapes = useMemo(() => statutEtapes(b, {
    remplie, termine,
    entamee: cle => (cle === 'session' ? commence
      : cle === 'objectifs' ? !!resumeObjectifs(b)
        : cle === 'journees' ? jours.some(j => j.statut !== 'a-faire')
          : cle === 'resultats' ? synthese.saisis > 0 : false),
  }), [b, synthese, jours, commence, remplie, termine])
  const limite = useMemo(() => limiteDe(b, remplie, termine), [b, remplie, termine])
  return { etapes, jours, commence, limite }
}
