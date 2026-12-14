/**
 * Conservation des comptes rendus en cours.
 *
 * Une session se documente rarement d'un trait : le formateur saisit
 * les notes le vendredi, ajoute les photos le lundi — et pas forcement
 * sur le meme poste. Le brouillon est donc conserve par le serveur
 * (`/cr-donnees/brouillons`, service d'apercu pour l'instant, `cfao-core`
 * a terme), rattache au compte du formateur.
 *
 * Le navigateur en garde une copie : la saisie reste fluide et survit a
 * une coupure du serveur. Chaque ecriture part aux deux ; a la lecture,
 * la version la plus recente l'emporte, d'ou qu'elle vienne.
 *
 * Le stockage peut echouer — navigation privee, quota plein, serveur
 * arrete. Chaque acces est garde : un brouillon non synchronise est un
 * desagrement, une page blanche est une panne.
 */
import { compteRenduTermine, pagesARemplir } from './pagesRapport'
import { SESSIONS_FORMATEUR } from '../data/mock_sessions_formateur'
import { estSessionReferentiel, sessionDepuisBrouillon } from './brouillonSession'
import { adresse } from '../lib/adresse'
import { etapeDe } from './etapesCompteRendu'
import { lecteurSeulement, profilRetenu } from './roles'
import { ecrireVisite, lireVisite, surOubli } from './memoireVisite'

const CLE_ANCIENNE = 'cfao.comptes-rendus'
const API = adresse('/cr-donnees/brouillons')

/** Le compte connecte : ses brouillons ne sont qu'a lui (le serveur le tient de la session). */
function utilisateur() {
  return profilRetenu()?.id || null
}

const cle = () => `${CLE_ANCIENNE}.${utilisateur() || 'anonyme'}`

function lire() {
  try {
    const brut = localStorage.getItem(cle())
    if (brut) return JSON.parse(brut)
    // Les brouillons d'avant le rattachement au compte : repris par le
    // premier compte qui ouvre ce navigateur.
    const ancien = localStorage.getItem(CLE_ANCIENNE)
    if (ancien && utilisateur()) {
      localStorage.setItem(cle(), ancien)
      localStorage.removeItem(CLE_ANCIENNE)
      return JSON.parse(ancien)
    }
    return {}
  } catch {
    return {}
  }
}

function ecrire(tout) {
  try {
    localStorage.setItem(cle(), JSON.stringify(tout))
    return true
  } catch {
    return false
  }
}

/**
 * Le motif d'un refus d'enregistrement, tel que le service le donne :
 * 400 (`erreur`, par exemple un stagiaire qui n'est pas de la session)
 * ou 403 (`detail`).
 */
async function motifDuRefus(r) {
  let corps = null
  try { corps = await r.json() } catch { /* corps absent ou illisible */ }
  if (r.status === 403) {
    return 'Vous n’avez pas le droit d’enregistrer ce compte rendu : il ne vous est pas rattaché.'
  }
  const precis = typeof corps?.erreur === 'string' ? corps.erreur : ''
  if (/hors session/i.test(precis)) {
    return 'Enregistrement refusé : un stagiaire de ce compte rendu ne fait pas partie de la session. '
      + 'Rouvrez la session depuis la liste pour reprendre ses stagiaires.'
  }
  return precis ? `Enregistrement refusé : ${precis}.` : 'Enregistrement refusé par le service.'
}

/**
 * Un appel au serveur ; `null` s'il ne repond pas. Un envoi (PUT)
 * refuse en 400 ou 403 renvoie `{ refus: true, statut, message }` : les
 * autres appels n'ont pas a le distinguer d'une panne.
 */
async function serveur(chemin, options = {}) {
  const u = utilisateur()
  if (!u) return null
  try {
    const r = await fetch(`${API}${chemin}`, {
      ...options,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    })
    if (r.status === 404) return undefined
    if (r.status === 409) return { ...(await r.json()), conflit: true }
    // Tenu par un autre poste : la saisie n'est pas perdue, elle reste ici.
    if (r.status === 423) {
      try { return { ...(await r.json()), verrouille: true } } catch { return { verrouille: true, verrou: null } }
    }
    if (['PUT', 'DELETE'].includes(options.method) && (r.status === 400 || r.status === 403)) {
      return { refus: true, statut: r.status, message: await motifDuRefus(r) }
    }
    if (!r.ok) return null
    return await r.json()
  } catch {
    return null
  }
}

const rempli = v => (Array.isArray(v) ? v.length > 0
  : v && typeof v === 'object' ? Object.values(v).some(rempli)
    : v != null && String(v).trim() !== '')

/**
 * Le brouillon porte-t-il quelque chose que le formateur a saisi ?
 *
 * Choisir une session du planning, ou ouvrir le formulaire de saisie
 * libre, ne suffit pas : ce qui vient du planning se retrouve sans
 * brouillon, et une carte « Saisie interrompue » sur un formulaire vide
 * ne reprend rien. Compte ce qui ne s'invente pas : les notes, la
 * satisfaction, les textes, les photos, les journees, les objectifs —
 * et pour une saisie libre, l'intitule, le code, le lieu ou un nom de stagiaire.
 */
export function aDuContenu(b) {
  if (!b) return false
  const notes = (b.participants || []).some(p => aDesNotes(p) || rempli(p.elearning))
  const saisieLibre = b.manuel && (rempli(b.intitule) || rempli(b.codeFormation) || rempli(b.lieu)
    || (b.participants || []).some(p => rempli(p.nom) || rempli(p.prenom)))
  return notes || saisieLibre
    || rempli(b.satisfaction) || rempli(b.textes) || rempli(b.photos)
    || rempli(b.photoGroupe) || rempli(b.jours) || rempli(b.objectifs)
    || rempli(b.legendes)
    // Pour une saisie libre, toucher un champ sans rien y ecrire marquait
    // les infos modifiees : un compte rendu vide restait alors en cours.
    || (!b.manuel && b.infosModifiees === true)
    // Des notes effacees a dessein : le brouillon doit s'enregistrer
    // quand meme, sinon l'ancienne version reviendrait au chargement.
    || rempli(b.reinitialiseLe)
}

/** Des notes de tests, ou de modules pour une certification. */
function aDesNotes(p) {
  return rempli(p.entreeBrut) || rempli(p.sortieTheoBrut) || rempli(p.sortiePratBrut)
    || rempli(p.notesModules)
}

/*
 * Deux onglets, ou deux postes, ouverts sur le meme compte rendu.
 *
 * L'heure d'un poste ne dit pas qui a vu la derniere version : une copie
 * ancienne, retouchee, etait re-datee et ecrasait le travail fait
 * ailleurs. Le serveur numerote donc chaque version (`revision`) et cet
 * onglet retient celle dont sa saisie est partie (`bases`). Un envoi parti
 * d'une version depassee est refuse ; l'onglet le signale au formateur,
 * qui reprend la version la plus recente ou garde la sienne en
 * connaissance de cause. `ECRIVAIN` distingue cet onglet : ses propres
 * envois s'enchainent sans conflit.
 */
const ECRIVAIN = Math.random().toString(36).slice(2, 12)
const bases = new Map()
// Ce que cet onglet a lu ou ecrit en dernier, par brouillon : sans
// changement depuis, il n'a rien a envoyer.
const vus = new Map()
const signer = b => JSON.stringify({
  ...b, _id: undefined, modifieLe: undefined, revision: undefined, ecrivain: undefined, ecrivainCompte: undefined,
  identServeur: undefined,
})
const rev = b => Number(b?.revision) || 0
const base = (id, b) => (bases.has(id) ? bases.get(id) : rev(b))
/** La revision dont la saisie de cet onglet est partie. */
export const baseDe = id => (bases.has(id) ? bases.get(id) : rev(lire()[id]))

/**
 * L'identifiant du brouillon cote serveur : celui du compte rendu deja
 * ouvert pour la session par un autre formateur (adoption), a defaut le
 * meme que dans ce navigateur.
 */
export const identServeur = id => lire()[id]?.identServeur || id

// Les envois qui n'ont pas abouti (panne, verrou tenu ailleurs) : la saisie
// reste ici et repart au retour (`renvoyer`).
const nonEnvoyes = new Set()
// Les postes dont le dernier envoi est reste sans reponse.
const horsConnexion = new Set()

// Un canal d'ecoute par brouillon, meme patron que `surveillerRefus`.
function canal() {
  const parId = new Map()
  return {
    prevenir: (id, valeur) => (parId.get(id) || new Set()).forEach(f => f(valeur)),
    surveiller: (id, quand) => {
      if (!id) return () => {}
      if (!parId.has(id)) parId.set(id, new Set())
      parId.get(id).add(quand)
      return () => parId.get(id)?.delete(quand)
    },
  }
}
const canalVerrou = canal()
const canalAdoption = canal()
const canalConnexion = canal()

/** Previent `quand(verrou)` quand un envoi est refuse faute du verrou. */
export const surveillerVerrou = canalVerrou.surveiller
/** Previent `quand(brouillonDistant)` quand un autre compte rendu existe deja pour la session. */
export const surveillerAdoption = canalAdoption.surveiller
/** Previent `quand(false)` quand le serveur ne repond plus, `quand(true)` au premier envoi reussi ensuite. */
export const surveillerConnexion = canalConnexion.surveiller

function signalerConnexion(id, ok) {
  if (ok === !horsConnexion.has(id)) return
  if (ok) horsConnexion.delete(id)
  else horsConnexion.add(id)
  canalConnexion.prevenir(id, ok)
}

/** Une saisie attend d'etre envoyee : en file, ou restee sans reponse. */
export const aEnvoyer = id => nonEnvoyes.has(id) || enFile.has(id)

// Version, puis date : la date ne departage que deux copies d'une meme
// version — une saisie faite ici hors connexion, par exemple.
const plusRecent = (a, b) => (rev(a) !== rev(b) ? rev(a) > rev(b)
  : String(a?.modifieLe || '') > String(b?.modifieLe || ''))

// Les ecrans ouverts sur un brouillon, prevenus d'un conflit.
const ecoutes = new Map()
function signaler(id, recent) {
  (ecoutes.get(id) || new Set()).forEach(f => f(recent))
}

// Les ecrans prevenus d'un envoi refuse par le service (400, 403), ou
// de la reprise des envois (`null`).
const ecoutesRefus = new Map()
function signalerRefus(id, message) {
  (ecoutesRefus.get(id) || new Set()).forEach(f => f(message))
}

/** Previent `quand(message)` d'un enregistrement refuse, puis `quand(null)` des qu'il passe. */
export function surveillerRefus(id, quand) {
  if (!id) return () => {}
  if (!ecoutesRefus.has(id)) ecoutesRefus.set(id, new Set())
  ecoutesRefus.get(id).add(quand)
  return () => ecoutesRefus.get(id)?.delete(quand)
}

// Une version ecrite ailleurs, plus avancee que celle de cet onglet.
const depassePar = (id, b) => b && b.ecrivain !== ECRIVAIN && bases.has(id) && rev(b) > bases.get(id)

// Les ecrans prevenus qu'un envoi accepte a ete corrige par le serveur
// (champs reimposes depuis le referentiel) et que la copie d'ici l'a repris.
const ecoutesReprise = new Map()

/**
 * Previent `quand(reprise, envoye)` quand la copie de cet onglet devient la
 * version corrigee par le serveur. L'ecran ne la prend que si sa saisie n'a
 * pas bouge depuis l'envoi (`inchangeDepuis`), sinon il garde sa frappe.
 */
export function surveillerReprise(id, quand) {
  if (!id) return () => {}
  if (!ecoutesReprise.has(id)) ecoutesReprise.set(id, new Set())
  ecoutesReprise.get(id).add(quand)
  return () => ecoutesReprise.get(id)?.delete(quand)
}

/** Vrai si `b` est, au contenu pres, ce qui a ete envoye. */
export const inchangeDepuis = (b, envoye) => signer(b) === signer(envoye)

// Apres un envoi accepte : si la copie d'ici n'a pas bouge depuis l'envoi
// (meme contenu, donc meme session), elle devient la version du serveur.
// Sinon rien n'est fusionne : la saisie faite pendant la requete, ou le
// changement de session, part au prochain envoi, que le serveur corrigera
// a son tour.
function reprendre(id, copie, envoye, distant) {
  if (signer(copie) !== signer(envoye) || String(distant?.sessionId ?? '') !== String(envoye?.sessionId ?? '')) {
    return copie
  }
  if (signer(distant) === signer(envoye)) return copie
  return {
    ...distant, _id: copie._id ?? id, ecrivain: ECRIVAIN,
    ...(copie.identServeur ? { identServeur: copie.identServeur } : {}),
  }
}

// Les envois au serveur, un par brouillon : la saisie en declenche un
// toutes les secondes et demie, inutile d'en empiler.
const enAttente = new Map()
const enFile = new Map()
// Chaque adoption ouvre une nouvelle generation : la reponse d'un envoi
// parti avant elle ne concerne plus la version affichee.
const generations = new Map()
const nouvelleGeneration = id => generations.set(id, (generations.get(id) || 0) + 1)
// Les envois partis et encore sans reponse : rendre le verrou avant leur
// reponse ferait refuser (423) un PUT double par le DELETE.
const enVol = new Map()
function partir(id) {
  const envoi = expedier(id)
  if (!enVol.has(id)) enVol.set(id, new Set())
  const vols = enVol.get(id)
  vols.add(envoi)
  const fin = () => {
    vols.delete(envoi)
    if (!vols.size && enVol.get(id) === vols) enVol.delete(id)
  }
  envoi.then(fin, fin)
  return envoi
}
async function expedier(id) {
  clearTimeout(enAttente.get(id))
  enAttente.delete(id)
  const brouillon = enFile.get(id)
  enFile.delete(id)
  if (!brouillon) return
  // Un compte rendu adopte s'ecrit sous son identifiant serveur ; la cle
  // d'ici (`identServeur`) reste locale et n'arrive jamais au serveur.
  const { identServeur: _local, ...envoye } = brouillon
  const generation = generations.get(id)
  const corps = { ...envoye, _id: identServeur(id), revision: base(id, brouillon), ecrivain: ECRIVAIN }
  // `keepalive` : l'envoi aboutit meme si l'onglet se ferme.
  const r = await serveur(`/${encodeURIComponent(identServeur(id))}`,
    { method: 'PUT', body: JSON.stringify(corps), keepalive: true })
  if (generations.get(id) !== generation) return
  if (r === null) {
    // Le serveur ne repond pas : la saisie reste ici, en souffrance.
    nonEnvoyes.add(id)
    signalerConnexion(id, false)
  } else if (r?.verrouille) {
    nonEnvoyes.add(id)
    signalerConnexion(id, true)
    canalVerrou.prevenir(id, r)
  } else if (r?.refus) {
    signalerRefus(id, r.message)
  } else if (r?.conflit && r.adoption) {
    // Un autre compte rendu existe deja pour cette session : l'ecran
    // propose de l'adopter, ce n'est pas un conflit de versions.
    canalAdoption.prevenir(id, r.brouillon)
  } else if (r?.conflit) {
    signaler(id, r.brouillon)
  } else if (r && r.ecrit === false && !r.brouillon) {
    // Supprime sur un autre poste pendant la saisie d'ici : la saisie
    // n'est pas perdue, elle repart comme un nouveau brouillon (revision 0).
    if (base(id, brouillon) === 0) return
    bases.set(id, 0)
    const tout = lire()
    if (tout[id]) {
      tout[id] = { ...tout[id], revision: 0 }
      ecrire(tout)
    }
    envoyer(id, { ...brouillon, revision: 0 })
  } else if (r?.ecrit && r.brouillon) {
    nonEnvoyes.delete(id)
    signalerConnexion(id, true)
    signalerRefus(id, null)
    const n = rev(r.brouillon)
    bases.set(id, Math.max(n, bases.get(id) || 0))
    const tout = lire()
    // La copie d'ici prolonge cet envoi : elle en prend le numero et ce
    // que le serveur a reimpose.
    if (tout[id]?.ecrivain === ECRIVAIN) {
      let copie = reprendre(id, tout[id], brouillon, r.brouillon)
      if (rev(copie) < n) copie = { ...copie, revision: n }
      if (copie !== tout[id]) {
        const repris = signer(copie) !== signer(tout[id])
        tout[id] = copie
        ecrire(tout)
        if (repris) {
          vus.set(id, signer(copie))
          ;(ecoutesReprise.get(id) || new Set()).forEach(f => f(copie, brouillon))
        }
      }
    }
  }
}
function envoyer(id, brouillon) {
  // Le lecteur consulte : rien de ce qu'il ouvre ne repart au service.
  if (lecteurSeulement(profilRetenu()) || enConsultation(id)) return
  clearTimeout(enAttente.get(id))
  enFile.set(id, brouillon)
  enAttente.set(id, setTimeout(() => partir(id), 800))
}

/**
 * Renvoie tout de suite la copie d'ici : au retour du verrou ou de la
 * connexion, la saisie gardee en souffrance repart. Vrai si le serveur l'a prise.
 */
export async function renvoyer(id) {
  const copie = lire()[id]
  if (!copie) return false
  envoyer(id, { ...copie, revision: base(id, copie) })
  await partir(id)
  return !nonEnvoyes.has(id)
}

/**
 * Fait partir tout de suite ce qui attend : la saisie en file, ou celle
 * restee sans reponse. A attendre avant de rendre le verrou, sinon l'envoi
 * arrive apres et le serveur le refuse (423) : la saisie ne reste qu'ici.
 */
export async function viderEnvoi(id) {
  // Un envoi deja parti (frappe, onglet masque) est attendu, puis ce qui
  // reste repart : la saisie faite pendant sa requete, ou celle qu'il a
  // laissee en souffrance. Trois tours au plus : rien ne retient le verrou
  // indefiniment.
  for (let tour = 0; tour < 3; tour++) {
    const vols = [...(enVol.get(id) || [])]
    if (vols.length) {
      await Promise.allSettled(vols)
      continue
    }
    if (enFile.has(id)) {
      await partir(id)
      continue
    }
    if (nonEnvoyes.has(id)) await renvoyer(id)
    return
  }
}

// Onglet ferme ou masque : ce qui attendait part tout de suite.
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => [...enFile.keys()].forEach(partir))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') [...enFile.keys()].forEach(partir)
  })
}

/**
 * Enregistre un brouillon sous son identifiant de session — seulement
 * s'il porte une saisie. Un brouillon redevenu vide est retire.
 */
/**
 * `termineLe` ne survit pas a une page redevenue a remplir : l'ecran et
 * le serveur (statut du planning) suivent la meme marque (DECISIONS 30/11).
 */
function sansTermineSiIncomplet(b) {
  if (!b?.termineLe || pagesARemplir(b, sessionDuBrouillon(b)) === 0) return b
  const { termineLe, ...reste } = b
  return reste
}

export function enregistrer(id, saisie) {
  if (!id) return false
  const brouillon = sansTermineSiIncomplet(saisie)
  const tout = lire()
  // Un brouillon vide n'est jamais ecrit, et n'efface jamais rien.
  // Il effacait autrefois la copie existante : choisir une deuxieme fois
  // une session deja commencee repartait d'une page blanche, et cette
  // page blanche supprimait le travail enregistre, ici et sur le serveur.
  // Seule la corbeille (`oublier`) supprime un brouillon.
  if (!aDuContenu(brouillon)) return true
  // Rien n'a change : on ne re-date pas, sinon une copie ancienne
  // ouverte sur un autre poste passerait pour la plus recente.
  // Ni par rapport a la copie de ce navigateur, ni par rapport a ce que
  // cet onglet a lu ou ecrit en dernier : un onglet reste ouvert, qu'on
  // ferme, ne renvoie pas sa vieille copie par-dessus celle d'un autre.
  const signature = signer(brouillon)
  if (vus.get(id) === signature) return true
  if (tout[id] && signer(tout[id]) === signature) return true
  // Un autre onglet de ce navigateur a enregistre une version plus
  // avancee : la copie de cet onglet est perimee, elle n'ecrase rien.
  if (!bases.has(id)) bases.set(id, rev(brouillon))
  if (depassePar(id, tout[id])) {
    signaler(id, tout[id])
    return false
  }
  const date = {
    ...brouillon, _id: id, modifieLe: new Date().toISOString(),
    revision: bases.get(id), ecrivain: ECRIVAIN,
  }
  // L'identifiant cote serveur d'une adoption survit aux saisies suivantes.
  if (tout[id]?.identServeur && !date.identServeur) date.identServeur = tout[id].identServeur
  tout[id] = date
  vus.set(id, signature)
  envoyer(id, date)
  return ecrire(tout)
}

/** Le brouillon d'une session tel que ce navigateur le connait, ou `null`. */
export function recuperer(id) {
  return lire()[id] || null
}

/**
 * Supprime sur un autre poste : meme regle que le service. Une copie deja
 * numerotee descend du brouillon supprime ; une copie jamais enregistree
 * est un nouveau brouillon. Sans revision connue, la date departage.
 * Retire de `tout` les copies perimees.
 */
function appliquerSuppressions(tout, reponse) {
  const revisions = reponse?.revisionsSupprimees || {}
  Object.entries(reponse?.supprimes || {}).forEach(([id, le]) => {
    if (!tout[id]) return
    const perimee = revisions[id] != null
      ? base(id, tout[id]) > 0
      : String(tout[id].modifieLe || '') <= le
    if (perimee && enFile.has(id)) {
      // Une saisie d'ici attend de partir : elle repart comme un nouveau
      // brouillon, comme dans `partir`.
      bases.set(id, 0)
      tout[id] = { ...tout[id], revision: 0 }
      enFile.set(id, { ...enFile.get(id), revision: 0 })
    } else if (perimee) {
      delete tout[id]
      clearTimeout(enAttente.get(id))
      enAttente.delete(id)
      enFile.delete(id)
      bases.delete(id)
      vus.delete(id)
    }
  })
}

/**
 * Le brouillon d'une session, cote serveur si sa version est plus
 * recente — celle d'un autre poste. Renvoie `null` si rien de mieux.
 */
export async function recupererDuServeur(id) {
  const distant = await serveur(`/${encodeURIComponent(identServeur(id))}`)
  let local = recuperer(id)
  if (distant === undefined && local) {
    // Absent du serveur : supprime ailleurs ? La copie d'ici ne doit pas
    // le faire revenir.
    const liste = await serveur('')
    if (liste?.supprimes) {
      const tout = lire()
      appliquerSuppressions(tout, liste)
      ecrire(tout)
      local = tout[id] || null
    }
  }
  if (!distant || (local && !plusRecent(distant, local))) {
    // La saisie de cet onglet repart de la copie d'ici.
    if (local) {
      bases.set(id, rev(local))
      vus.set(id, signer(local))
    }
    return null
  }
  return adopter(id, distant)
}

/** Cet onglet repart d'une version : celle du serveur ou d'un autre onglet. */
export function adopter(id, version) {
  bases.set(id, rev(version))
  vus.set(id, signer(version))
  const tout = lire()
  // L'identifiant cote serveur d'une adoption passee survit a la version reprise.
  const ident = tout[id]?.identServeur
  if (ident && !version.identServeur) version = { ...version, identServeur: ident }
  tout[id] = version
  ecrire(tout)
  // La version reprise remplace la saisie : plus rien ne reste a renvoyer,
  // ni en attente d'envoi, ni en souffrance.
  clearTimeout(enAttente.get(id))
  enAttente.delete(id)
  enFile.delete(id)
  nonEnvoyes.delete(id)
  nouvelleGeneration(id)
  signalerConnexion(id, true)
  return version
}

/**
 * Le formateur garde la saisie de cet onglet face a une version plus
 * recente : elle repart de cette version, et l'ecrase donc sciemment.
 */
export function garder(id, brouillon, recente) {
  bases.set(id, rev(recente))
  const date = {
    ...brouillon, _id: id, modifieLe: new Date().toISOString(),
    revision: rev(recente), ecrivain: ECRIVAIN,
  }
  const tout = lire()
  if (tout[id]?.identServeur && !date.identServeur) date.identServeur = tout[id].identServeur
  tout[id] = date
  ecrire(tout)
  vus.set(id, signer(brouillon))
  envoyer(id, date)
  return date
}

/**
 * Un autre compte rendu existe deja pour la session : cet onglet reprend
 * le sien. La saisie d'ici n'est pas jetee, elle est mise de cote.
 */
export function adopterAdoption(id, distant) {
  const locale = lire()[id]
  // La copie mise de cote par cette adoption seule (`null` sans saisie).
  const copie = aDuContenu(locale) ? locale : null
  if (copie) mettreDeCote(id, copie)
  const v = { ...distant, identServeur: distant._id || id }
  bases.set(id, rev(distant))
  vus.set(id, signer(v))
  clearTimeout(enAttente.get(id))
  enAttente.delete(id)
  enFile.delete(id)
  nonEnvoyes.delete(id)
  nouvelleGeneration(id)
  signalerConnexion(id, true)
  const tout = lire()
  tout[id] = v
  ecrire(tout)
  return { version: v, copie }
}

/*
 * Les copies mises de cote : une saisie que la version du serveur remplace
 * (adoption, verrou perdu) n'est jamais ecrasee, le formateur peut la
 * telecharger. Cinq par compte rendu, les plus recentes.
 */
const cleCopies = () => `${cle()}.copies`

/** Les formateurs de chaque compte rendu, tels que le service les donne (filtre des listes). */
const cleFormateurs = () => `${cle()}.formateurs`

/**
 * Les comptes rendus d'autres formateurs que ce compte lit sans les
 * modifier (formateur qui a aussi le droit de lecture) : le service les
 * donne avec la liste et refuse de les ecrire.
 */
const cleConsultation = () => `${cle()}.consultation`

// A la deconnexion (decision du 14/12, revue securite m3) : rien ne reste
// sur l'appareil, tous comptes confondus (brouillons, copies, caches, appel ;
// voir `oublierAppareil`). Ce qui attendait encore un envoi est abandonne :
// `saisiesEnAttente` permet d'avertir avant.
surOubli(() => {
  enFile.clear()
  nonEnvoyes.clear()
})

/** Les saisies pas encore prises par le service : comptes rendus et appels gardes ici. */
export function saisiesEnAttente() {
  const ids = new Set([...nonEnvoyes, ...enFile.keys()])
  let appels = 0
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      if (localStorage.key(i)?.startsWith('cfao-appel:')) appels += 1
    }
  } catch { /* stockage indisponible : rien n'y attend */ }
  return { comptesRendus: [...ids], appels }
}

/** Tente d'envoyer tout ce qui attend, `delai` ms au plus. */
export async function envoyerCeQuiAttend(delai = 3000) {
  const { comptesRendus } = saisiesEnAttente()
  await Promise.race([
    Promise.allSettled(comptesRendus.map(viderEnvoi)),
    new Promise(fin => setTimeout(fin, delai)),
  ])
}

function lireConsultation() {
  try {
    const liste = JSON.parse(localStorage.getItem(cleConsultation()) || '[]')
    return Array.isArray(liste) ? liste : []
  } catch {
    return []
  }
}

/** Ce compte rendu est-il en consultation (lu, jamais ecrit ni supprime d'ici) ? */
export function enConsultation(id) {
  if (!id) return false
  const liste = lireConsultation()
  return liste.includes(String(id)) || liste.includes(String(identServeur(id)))
}

function lireFormateurs() {
  try {
    return JSON.parse(localStorage.getItem(cleFormateurs()) || '{}') || {}
  } catch {
    return {}
  }
}

function lireCopies() {
  try {
    return JSON.parse(localStorage.getItem(cleCopies()) || '{}') || {}
  } catch {
    return {}
  }
}

/** Garde `copie` a part ; deux fois la meme de suite ne compte qu'une fois. */
export function mettreDeCote(id, copie) {
  if (!id || !copie) return
  const tout = lireCopies()
  const liste = tout[id] || []
  if (liste.length && signer(liste[liste.length - 1].copie) === signer(copie)) return
  tout[id] = [...liste, { le: new Date().toISOString(), copie }].slice(-5)
  try { localStorage.setItem(cleCopies(), JSON.stringify(tout)) } catch { /* quota plein */ }
}

/** Les copies mises de cote pour ce compte rendu, de la plus ancienne a la plus recente. */
export const copiesDeCote = id => lireCopies()[id] || []

/** Fait telecharger `copie` par le navigateur, en fichier JSON. */
export function telechargerCopie(copie, nom) {
  if (typeof document === 'undefined') return
  const blob = new Blob([JSON.stringify(copie, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const lien = document.createElement('a')
  lien.href = url
  lien.download = nom
  document.body.appendChild(lien)
  lien.click()
  lien.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

/** Charge l'historique des modifications ; `[]` sans historique, `null` si le serveur ne repond pas. */
export async function chargerHistorique(id) {
  const r = await serveur(`/${encodeURIComponent(identServeur(id))}/historique`)
  if (r === undefined) return []
  return r && Array.isArray(r.historique) ? r.historique : null
}

/**
 * Previent `quand(recente)` des que la copie ouverte dans cet onglet
 * est depassee : envoi refuse par le serveur, enregistrement d'un autre
 * onglet de ce navigateur, ou version d'un autre poste constatee au
 * retour sur l'onglet. Renvoie de quoi cesser d'ecouter.
 */
export function surveiller(id, quand) {
  if (!id) return () => {}
  if (!ecoutes.has(id)) ecoutes.set(id, new Set())
  ecoutes.get(id).add(quand)
  const autreOnglet = e => {
    if (e.key !== cle()) return
    const b = lire()[id]
    if (depassePar(id, b)) quand(b)
  }
  const retour = async () => {
    if (document.visibilityState !== 'visible') return
    const distant = await serveur(`/${encodeURIComponent(identServeur(id))}`)
    if (distant && !distant.conflit && depassePar(id, distant)) quand(distant)
  }
  window.addEventListener('storage', autreOnglet)
  document.addEventListener('visibilitychange', retour)
  return () => {
    ecoutes.get(id)?.delete(quand)
    window.removeEventListener('storage', autreOnglet)
    document.removeEventListener('visibilitychange', retour)
  }
}

const SUPPRESSION_REFUSEE = 'Un collègue modifie ce compte rendu : il ne peut pas être supprimé maintenant.'
const SUPPRESSION_INTERDITE = 'Ce compte rendu ne peut pas être supprimé depuis votre compte.'
const SUPPRESSION_ECHOUEE = 'Le brouillon n’a pas pu être supprimé : vérifiez la connexion, puis réessayez.'

/**
 * Efface un brouillon, ici et sur le serveur, seulement si le serveur l'a
 * effacé (2xx) ou ne le connait pas (404). Sinon rien n'est effacé et le
 * motif est renvoyé : compte rendu qu'un autre formateur modifie (423, que
 * `surveillerRefus` reçoit aussi), refus ou panne. `null` quand c'est fait.
 */
export async function oublier(id) {
  const ident = identServeur(id)
  const r = await serveur(`/${encodeURIComponent(ident)}`, { method: 'DELETE' })
  if (r?.verrouille) {
    signalerRefus(id, SUPPRESSION_REFUSEE)
    return SUPPRESSION_REFUSEE
  }
  if (r?.refus) return SUPPRESSION_INTERDITE
  if (r !== undefined && !r?.supprime) return SUPPRESSION_ECHOUEE
  const tout = lire()
  delete tout[id]
  ecrire(tout)
  clearTimeout(enAttente.get(id))
  enAttente.delete(id)
  enFile.delete(id)
  nonEnvoyes.delete(id)
  bases.delete(id)
  vus.delete(id)
  return null
}

/**
 * Rapproche ce navigateur et le serveur : les brouillons d'un autre
 * poste arrivent, ceux saisis ici hors connexion partent. Pour chaque
 * brouillon, la version la plus recente l'emporte. Renvoie la liste a
 * jour, ou `null` si le serveur ne repond pas.
 */
export async function synchroniser() {
  const reponse = await serveur('')
  const distants = reponse?.brouillons
  if (!Array.isArray(distants)) return null
  const tout = lire()
  appliquerSuppressions(tout, reponse)
  // Avant les envois : une copie d'ici d'un compte rendu en consultation ne repart pas.
  try {
    localStorage.setItem(cleConsultation(), JSON.stringify(
      Array.isArray(reponse.consultation) ? reponse.consultation.map(String) : []))
  } catch { /* quota plein */ }
  const presents = new Set()
  distants.forEach(d => {
    // Un compte rendu adopte garde sa cle d'ici, differente de son identifiant serveur.
    const id = Object.keys(tout).find(k => d._id && tout[k]?.identServeur === d._id) || d._id || d.sessionId
    if (!id) return
    presents.add(id)
    if (!tout[id] || plusRecent(d, tout[id])) {
      tout[id] = tout[id]?.identServeur ? { ...d, identServeur: tout[id].identServeur } : d
    } else if (plusRecent(tout[id], d)) envoyer(id, tout[id])
  })
  Object.entries(tout).forEach(([id, b]) => {
    if (!presents.has(id) && aDuContenu(b)) envoyer(id, { ...b, _id: id })
  })
  ecrire(tout)
  if (reponse.formateurs && typeof reponse.formateurs === 'object') {
    try { localStorage.setItem(cleFormateurs(), JSON.stringify(reponse.formateurs)) } catch { /* quota plein */ }
  }
  ecrireVisite('brouillonsSynchro', true)
  return brouillonsEnregistres()
}

/**
 * Vrai quand ce navigateur a deja ete rapproche du serveur pendant la
 * visite : ses brouillons sont fiables, la page les montre sans attendre
 * la synchronisation suivante.
 */
export function dejaSynchronise() {
  return lireVisite('brouillonsSynchro') === true
}

/** Les brouillons en cours, du plus recent au plus ancien. */
export function brouillonsEnregistres() {
  const tout = lire()
  // Les brouillons vides enregistres avant cette regle disparaissent.
  const vides = Object.keys(tout).filter(id => !aDuContenu(tout[id]))
  if (vides.length) {
    vides.forEach(id => delete tout[id])
    ecrire(tout)
  }
  const noms = lireFormateurs()
  return Object.entries(tout)
    .map(([id, b]) => {
      const presents = (b.participants || []).filter(p => p.present !== false)
      return {
        id,
        formateurs: noms[b.identServeur || id] || [],
        consultation: enConsultation(id),
        // L'id d'une saisie manuelle (`manuel-<horodatage>`) n'est pas un
        // titre presentable : mieux vaut dire que rien n'est encore saisi.
        session: b.intitule || (b.sessionId?.startsWith('manuel-') ? null : b.sessionId),
        code: b.codeFormation || '',
        codeSession: b.numeroSession || '',
        manuel: !!b.manuel,
        debut: b.debut || '',
        fin: b.fin || '',
        marque: b.marque || '',
        lieu: b.lieu || '',
        pays: b.pays || '',
        effectif: presents.length,
        notes: presents.filter(aDesNotes).length,
        certification: b.type === 'certification',
        horsCatalogue: !!b.horsCatalogue,
        // Ancien compte rendu que la reprise n'a pu rattacher a aucune session (D10).
        horsReferentiel: b.horsReferentiel ? (b.horsReferentielMotif || 'aucune session reconnue') : null,
        modifieLe: b.modifieLe,
        phase: etapeDe(b),
        // Termine : produit complet (`termineLe`, pose a la production du
        // PowerPoint quand plus aucune page n'est a remplir), la meme marque
        // que le statut du serveur. Une page videe ensuite la retire
        // (`enregistrer`) : le compte rendu redevient en cours.
        termine: compteRenduTermine(b, sessionDuBrouillon(b)),
        termineLe: b.termineLe || b.modifieLe,
      }
    })
    .sort((a, b) => String(b.modifieLe).localeCompare(String(a.modifieLe)))
}

/**
 * La session d'un brouillon : celle qu'il decrit (saisie manuelle, ou
 * session du référentiel dont il garde l'identite), ou celle du planning.
 */
export function sessionDuBrouillon(b) {
  if (b.manuel || estSessionReferentiel(b.sessionId)) return sessionDepuisBrouillon(b)
  return SESSIONS_FORMATEUR.find(s => s.id === b.sessionId) || null
}

/** Un compte rendu termine quitte les saisies en cours pour l'archive. */
export const estTermine = b => !!b?.termine
