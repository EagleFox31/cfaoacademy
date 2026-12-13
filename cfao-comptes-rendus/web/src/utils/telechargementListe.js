import { chargerSession } from '../data/sessionsReferentiel'
import { recuperer, recupererDuServeur } from './brouillonsCompteRendu'
import { estSessionReferentiel, sessionDuRapport, syntheseDu } from './brouillonSession'
import { nomCompteRendu } from './exportEvaluation'
import { compteRenduTermine, composerPages } from './pagesRapport'
import { photosATransmettre, photosTransmises, refsConservees } from './photosService'
import { corpsDuRapport } from './productionRapport'

/**
 * Le telechargement lance depuis « Tous les comptes rendus » (P1 = a) : le
 * PowerPoint se prepare sans quitter la liste, avec les memes fonctions que
 * la page « Le rapport », donc le meme fichier. Rien n'est ecrit dans le
 * compte rendu.
 */

/**
 * Le corps du PowerPoint d'un compte rendu et son nom, d'apres le brouillon
 * et sa session (`connue`, sauf saisie manuelle : celle du référentiel ou
 * du planning, pour le code de session et le formateur). `{ repli }` quand
 * seule la page peut le produire : compte rendu introuvable, non termine
 * (rouvert depuis l'affichage de la liste), session non lue, photo que le serveur ne conserve pas encore, ou aucune page.
 */
export function rapportDepuisBrouillon(b, connue = null) {
  if (!b) return { repli: 'introuvable' }
  if (!b.manuel && !connue) return { repli: 'session' }
  const session = sessionDuRapport(b, connue)
  if (!compteRenduTermine(b, session)) return { repli: 'termine' }
  const photos = photosATransmettre(b)
  const refsPhotos = refsConservees(photos)
  if (!photosTransmises(photos, refsPhotos)) return { repli: 'photos' }
  const synthese = syntheseDu(b)
  const corps = corpsDuRapport({ pages: composerPages(b, session, synthese), brouillon: b, session, synthese, refsPhotos })
  if (!corps.pages.length) return { repli: 'vide' }
  return { corps, nom: nomCompteRendu(b, session) }
}

/**
 * Lit le compte rendu `id` (la version du serveur si elle est plus recente,
 * sinon la copie de ce navigateur) et sa session (`sessions` de la liste,
 * sinon le service), puis prepare son PowerPoint (`rapportDepuisBrouillon`).
 * Une lecture qui echoue renvoie `{ repli: 'lecture' }`.
 */
export async function preparerDepuisLaListe(id, sessions = [], {
  lire = async i => (await recupererDuServeur(i)) || recuperer(i),
  session = chargerSession,
} = {}) {
  try {
    const b = await lire(id)
    if (!b) return { repli: 'introuvable' }
    let connue = b.manuel ? null : sessions.find(s => s.id === b.sessionId) || null
    if (!connue && !b.manuel && estSessionReferentiel(b.sessionId)) {
      connue = await session(b.sessionId).catch(() => null)
    }
    // Le brouillon et sa session servent aussi a la fiche Excel, qui
    // n'attend ni la fin du compte rendu ni ses photos.
    const sa = b.manuel || connue ? sessionDuRapport(b, connue) : null
    return { ...rapportDepuisBrouillon(b, connue), brouillon: b, session: sa }
  } catch {
    return { repli: 'lecture' }
  }
}
