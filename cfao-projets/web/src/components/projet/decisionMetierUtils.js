// Pas de décision automatique : seule la dernière décision de la révision choisie compte.
export const revisionValide = sha => typeof sha === 'string' && /^[a-f0-9]{40}$/.test(sha)

export function actionPermise({ derniere, aJour, revision, revisionCatalogue }) {
  if (derniere?.decision === 'approuvee') return 'revoquee'
  if (aJour && revision === revisionCatalogue && revisionValide(revision)) return 'approuvee'
  return null
}

// getRandomValues est aussi disponible sur les installations HTTP internes.
export function identifiantRequete(source = globalThis.crypto) {
  const octets = source.getRandomValues(new Uint8Array(16))
  octets[6] = (octets[6] & 15) | 64
  octets[8] = (octets[8] & 63) | 128
  const s = Array.from(octets, n => n.toString(16).padStart(2, '0')).join('')
  return [s.slice(0,8), s.slice(8,12), s.slice(12,16), s.slice(16,20), s.slice(20)].join('-')
}
