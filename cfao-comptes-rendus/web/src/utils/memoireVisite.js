/**
 * Ce que la visite a deja lu du service, par compte, le temps de l'onglet
 * (`sessionStorage`) : apres un rechargement, la page montre tout de suite
 * le dernier etat connu puis le met a jour. Jamais une source de verite :
 * chaque valeur est relue aupres du service. La deconnexion efface tout.
 */
import { profilRetenu } from './roles'

const PREFIXE = 'cfao.cr.visite.'

const cle = (nom, compte) => `${PREFIXE}${compte}.${nom}`

/** Compte par defaut : le profil retenu a la connexion. */
const compteCourant = compte => compte ?? profilRetenu()?.id ?? null

/** La valeur retenue pour ce compte, ou `null`. */
export function lireVisite(nom, compte) {
  const qui = compteCourant(compte)
  if (qui == null) return null
  try {
    return JSON.parse(sessionStorage.getItem(cle(nom, qui)) || 'null')
  } catch {
    return null
  }
}

/** Retient `valeur` pour ce compte ; un stockage plein ou absent n'empeche rien. */
export function ecrireVisite(nom, valeur, compte) {
  const qui = compteCourant(compte)
  if (qui == null) return
  try {
    sessionStorage.setItem(cle(nom, qui), JSON.stringify(valeur))
  } catch { /* quota plein, navigation privee : la page relira le service */ }
}

/** Efface la memoire de la visite, tous comptes confondus (deconnexion). */
export function oublierVisite() {
  try {
    const cles = []
    for (let i = 0; i < sessionStorage.length; i += 1) cles.push(sessionStorage.key(i))
    cles.filter(k => k?.startsWith(PREFIXE)).forEach(k => sessionStorage.removeItem(k))
  } catch { /* stockage indisponible : rien a effacer */ }
}
