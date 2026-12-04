/**
 * Les adresses du module (tranche 1) : redirections des anciennes pages de
 * liste vers « Tous les comptes rendus », et pont de la page d'un compte
 * rendu vers l'assistant tant que ses etapes ne sont pas refaites.
 */
import { ETAPES } from './etapesCompteRendu'

/** Anciennes adresses → onglet de la liste. */
export const REDIRECTIONS = {
  '/portail/compte-rendu': '/',
  '/portail/compte-rendu/en-cours': '/?onglet=en-cours',
  '/portail/compte-rendu/a-documenter': '/?onglet=a-rediger',
  '/portail/compte-rendu/mes-rapports': '/?onglet=termines',
}

/**
 * `/compte-rendu/:id[?etape=N&telecharger=1]` → l'assistant actuel sur ce
 * compte rendu, a l'etape demandee. Les autres parametres sont ignores.
 */
export function versAssistant(id, recherche = '') {
  const entree = new URLSearchParams(recherche)
  const p = new URLSearchParams({ session: id })
  const etape = Number.parseInt(entree.get('etape'), 10)
  if (etape >= 1 && etape <= ETAPES.length) p.set('etape', String(etape))
  if (entree.get('telecharger') === '1') p.set('telecharger', '1')
  return `/portail/compte-rendu/nouveau?${p}`
}
