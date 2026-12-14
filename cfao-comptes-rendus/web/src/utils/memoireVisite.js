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

// Les memoires tenues par d'autres modules (en memoire vive), oubliees avec la visite.
const oublis = new Set()

/** `oublier` sera appele quand la visite est oubliee (session finie ou deconnexion). */
export function surOubli(oublier) { oublis.add(oublier) }

// Ce que le portail garde sur l'appareil (brouillons, copies, caches, appels
// en attente) : seule la deconnexion l'efface, poste partage oblige.
const PREFIXES_APPAREIL = ['cfao.comptes-rendus', 'cfao-appel:']

/**
 * Efface la memoire de la visite (onglet), tous comptes confondus. Les
 * saisies gardees sur l'appareil restent : une session expiree, un service
 * lent ou en panne au demarrage ne doivent pas perdre un brouillon non envoye
 * (revue securite P2-1).
 */
export function oublierVisite() {
  oublis.forEach(oublier => {
    try { oublier() } catch { /* une memoire qui resiste n'empeche pas les autres */ }
  })
  try {
    const cles = []
    for (let i = 0; i < sessionStorage.length; i += 1) cles.push(sessionStorage.key(i))
    cles.filter(k => k?.startsWith(PREFIXE)).forEach(k => sessionStorage.removeItem(k))
  } catch { /* stockage indisponible : rien a effacer */ }
}

/** Deconnexion voulue : la visite et tout ce que le portail garde sur l'appareil. */
export function oublierAppareil() {
  oublierVisite()
  try {
    const cles = []
    for (let i = 0; i < localStorage.length; i += 1) cles.push(localStorage.key(i))
    cles.filter(k => PREFIXES_APPAREIL.some(p => k?.startsWith(p))).forEach(k => localStorage.removeItem(k))
  } catch { /* stockage indisponible : rien a effacer */ }
}
