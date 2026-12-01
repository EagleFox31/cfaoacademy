import { adresse } from '../lib/adresse'
/**
 * Les comptes du module (D4), réservés au superadmin : créer, changer les
 * rôles, désactiver ou réactiver (jamais supprimer), donner un nouveau mot
 * de passe. Le service tire le mot de passe au hasard et ne le renvoie
 * qu'une fois. Le service décide seul (ressource Cerbos `compte_local`).
 */
const ROUTE = adresse('/cr-donnees/administration/comptes')

/** Le message d'erreur du service, ou le code HTTP. */
async function echec(r) {
  let texte = ''
  try {
    texte = (await r.json()).erreur || ''
  } catch { /* corps vide */ }
  const e = new Error(texte || String(r.status))
  e.status = r.status
  return e
}

async function envoyer(url, methode, corps) {
  const r = await fetch(url, {
    method: methode,
    headers: corps ? { 'Content-Type': 'application/json' } : undefined,
    body: corps ? JSON.stringify(corps) : undefined,
  })
  if (!r.ok) throw await echec(r)
  return r.json()
}

/**
 * `{comptes, traces, roles}` ; `null` quand l'écran n'a pas lieu d'être :
 * accès refusé (403) ou comptes gérés par la plateforme (409).
 */
export async function lireComptes() {
  const r = await fetch(ROUTE)
  if (r.status === 403 || r.status === 409) return null
  if (!r.ok) throw await echec(r)
  return r.json()
}

/** Crée le compte ; renvoie `{compte, motDePasse}`. */
export const creerCompte = champs => envoyer(ROUTE, 'POST', champs)

/** Change les rôles, le nom ou l'état (`actif`) ; renvoie `{compte}`. */
export const modifierCompte = (identifiant, champs) =>
  envoyer(`${ROUTE}/${encodeURIComponent(identifiant)}`, 'PATCH', champs)

/** Tire un nouveau mot de passe ; renvoie `{motDePasse}`. */
export const nouveauMotDePasse = identifiant =>
  envoyer(`${ROUTE}/${encodeURIComponent(identifiant)}/mot-de-passe`, 'POST')

/** « Marie Fictive », ou l'identifiant faute de nom. */
export const nomComplet = c => `${c?.firstName || ''} ${c?.lastName || ''}`.trim() || c?.identifiant || ''

/** Le texte d'une trace : « 01/12/2026 14:05 · Equipe Technique · désactivation · f.b ». */
export function texteTrace(t) {
  const d = t?.le ? new Date(t.le) : null
  const le = d && !Number.isNaN(d.getTime())
    ? d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : ''
  return [le, t?.auteurNom || t?.auteur, t?.action, t?.cible].filter(Boolean).join(' · ')
}

/** Le compte affiché est celui de la personne connectée. */
export const estMoi = (c, user) =>
  Boolean(c && user && ((c.id && c.id === user.id) || (c.identifiant && c.identifiant === String(user.identifiant || '').toLowerCase())))

/** Coche ou décoche un rôle, dans l'ordre que donne le service. */
export function basculer(roles, role, coche, ordre) {
  const choisis = new Set(roles)
  if (coche) choisis.add(role)
  else choisis.delete(role)
  return ordre.filter(r => choisis.has(r))
}
