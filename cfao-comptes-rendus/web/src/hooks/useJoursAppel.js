import { useEffect, useState } from 'react'
import { joursConnus, lireJours } from '../utils/appelQuotidien'
import { estSessionReferentiel } from '../utils/brouillonSession'

/** La session dont on lit l'appel : celle du referentiel, jamais une saisie libre. */
export const sessionDAppel = b => (!b?.manuel && estSessionReferentiel(b?.sessionId) ? String(b.sessionId) : null)

/**
 * Les jours d'appel d'un compte rendu (`lireJours`), pour l'etat des
 * journees. Les derniers jours lus pendant la visite servent en attendant
 * la relecture ; undefined tant qu'aucun n'est connu ; null en cas d'echec et
 * pour une saisie libre : les journees se calculent alors sans l'appel.
 * `relance` : changer sa valeur relit les jours (apres un enregistrement,
 * ou « Reessayer » apres un echec : la relecture repasse alors par undefined).
 */
export default function useJoursAppel(b, relance = 0) {
  const session = sessionDAppel(b)
  const [lus, setLus] = useState(null)
  useEffect(() => {
    if (!session) return undefined
    let actif = true
    setLus(p => (p?.session === session && p.jours === null ? { session, jours: undefined } : p))
    lireJours(session)
      .then(jours => { if (actif) setLus({ session, jours }) })
      // Une relecture qui echoue garde les jours deja connus.
      .catch(() => { if (actif) setLus(p => (p?.session === session && p.jours ? p : { session, jours: null })) })
    return () => { actif = false }
  }, [session, relance])
  if (!session) return null
  return lus?.session === session ? lus.jours : joursConnus(session)
}
