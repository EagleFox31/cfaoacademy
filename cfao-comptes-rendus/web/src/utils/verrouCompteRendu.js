/**
 * Le verrou d'un compte rendu partage.
 *
 * Un compte rendu lie a une session du référentiel peut etre ouvert par
 * plusieurs formateurs : un seul le modifie a la fois, les autres le lisent.
 * Le serveur tient le verrou ; ce module le prend, le garde vivant par un
 * signe de vie, et dit a l'ecran dans quel etat il est :
 *
 *   edition   ce poste detient le verrou : la saisie est ouverte ;
 *   lecture   un autre le tient : on consulte, sans rien modifier ;
 *   libre     personne ne le tient : l'ecran propose « Modifier » ;
 *   horsLigne le serveur ne repond plus : la frappe continue en local pour
 *             qui detient le verrou (`detient`), les autres restent lecteurs ;
 *   perime    au retour, le verrou est perdu et la version du serveur a
 *             bouge pendant qu'une saisie attendait de partir : la saisie
 *             est mise de cote, jamais ecrasee.
 *
 * Un poste endormi (veille, onglet gele) perd son verrou sans le savoir :
 * le retour — ecart d'horloge, `online`, onglet de nouveau visible —
 * redemande donc toujours l'etat au serveur avant de reprendre la saisie.
 */
import { adresse } from '../lib/adresse'
import {
  aEnvoyer, baseDe, identServeur, mettreDeCote, recuperer, renvoyer, viderEnvoi,
} from './brouillonsCompteRendu'

const API = adresse('/cr-donnees/brouillons')
const SIGNE_DE_VIE = 30000
// Un tick qui arrive bien plus tard que prevu : le poste dormait.
const ECART_VEILLE = 60000

const referentiel = id => /^\d+$/.test(String(id ?? ''))

// Les saisies faites depuis le dernier signe de vie : le serveur libere un
// verrou resté sans saisie pendant quinze minutes.
const saisies = new Set()
/** A appeler a chaque saisie : le prochain signe de vie la declare. */
export const noterSaisie = id => { saisies.add(id) }

// Les suivis en cours, par compte rendu : pour reprendre ou prendre le
// verrou depuis l'ecran sans attendre le prochain signe de vie.
const actifs = new Map()
/** Redemande tout de suite l'etat du verrou (un envoi refuse faute de verrou, par exemple). */
export const reprendreMaintenant = id => actifs.get(id)?.reprise()
/** Vrai tant que ce poste redemande l'etat du verrou : un conflit d'alors n'en est pas un. */
export const repriseEnCours = id => actifs.get(id)?.enReprise() ?? false

// Les liberations en cours, par compte rendu : la page suivante (changement
// d'etape) attend que la precedente ait envoye sa saisie et rendu le verrou,
// sinon ce DELETE tardif lui retirerait le verrou qu'elle vient de prendre.
// Attente bornee : un serveur qui ne repond plus ne fige pas l'ecran. Passe
// ce delai, la liberation renonce a son DELETE (la page suivante a pris le
// relais) ; un DELETE deja parti qui aboutit tard est rattrape par le signe
// de vie suivant (423, puis reprise du verrou sur la meme version).
export const ATTENTE_LIBERATION = 5000
const liberations = new Map()
function apresLiberation(id) {
  const l = liberations.get(id)
  if (!l) return Promise.resolve()
  let minuteur
  const delai = new Promise(fin => {
    minuteur = setTimeout(() => { l.depassee = true; fin() }, ATTENTE_LIBERATION)
  })
  return Promise.race([l.enCours, delai]).finally(() => clearTimeout(minuteur))
}

const adresseVerrou = id => `${API}/${encodeURIComponent(identServeur(id))}/verrou`

/**
 * Un appel au serveur : `{ status, json }` pour 2xx, 404 ou 423, `null`
 * pour tout le reste — le serveur ne repond pas, ou mal.
 */
async function appel(url, options = {}) {
  try {
    const r = await fetch(url, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      ...options,
    })
    const bon = r.status === 404 || r.status === 423 || (r.status >= 200 && r.status < 300)
    if (!bon) return null
    let json = null
    try { json = await r.json() } catch { /* corps absent ou illisible */ }
    return { status: r.status, json }
  } catch {
    return null
  }
}

const lecture = v => ({ mode: 'lecture', detenteurNom: v?.detenteurNom, prisLe: v?.prisLe })
const passif = v => (v?.libre ? { mode: 'libre', revision: v.revision } : lecture(v))

/** Prend le verrou : `edition` si le serveur l'accorde, sinon l'etat de celui qui le tient. */
export async function prendre(id) {
  await apresLiberation(id)
  const r = await appel(adresseVerrou(id), { method: 'POST' })
  let etat
  // Sans reponse, ce poste ne sait rien : il ne detient pas le verrou.
  if (!r) etat = { mode: 'horsLigne', detient: false }
  else if (r.status === 423) etat = lecture(r.json?.verrou)
  else etat = { mode: 'edition' }
  actifs.get(id)?.synchroniser(etat)
  return etat
}

/**
 * Suit le verrou de `id` et previent `quand(etat)` de chaque changement.
 * Renvoie de quoi arreter : le verrou est alors libere s'il est detenu.
 */
export function suivreVerrou(id, quand, { horloge = Date } = {}) {
  if (!referentiel(id)) {
    quand({ mode: 'libre' })
    return () => {}
  }

  let arrete = false
  let mode = null
  // Ce poste detient (ou croit detenir) le verrou : a liberer en partant.
  let detient = false
  // Le serveur ne connait pas encore ce compte rendu : la saisie est
  // ouverte, et le premier envoi le cree et en donne le verrou. Rien a
  // liberer tant que le serveur ne l'a pas confirme.
  let creation = false
  let enReprise = false
  let enTick = false
  let dernierTick = horloge.now()
  let dernierEtat = ''
  // La saisie est gardee ici, la version du serveur est restee illisible.
  let perimeSansDistant = false
  // Le verrou detenu avant un depart de page mis en cache (`pagehide` persistant).
  let detenuAvantDepart = false

  function emettre(etat) {
    if (arrete) return
    mode = etat.mode
    dernierEtat = JSON.stringify(etat)
    perimeSansDistant = etat.mode === 'perime' && !etat.distant
    quand(etat)
  }

  // Hors ligne, la saisie ne reste ouverte que pour qui peut ecrire : celui
  // qui detient le verrou, ou qui cree le compte rendu. Un lecteur qui perd
  // le reseau reste lecteur.
  const horsLigne = () => {
    if (mode !== 'horsLigne') emettre({ mode: 'horsLigne', detient: detient || creation })
  }

  // Le premier envoi qui cree le compte rendu donne le verrou a ce poste avant
  // le prochain signe de vie : une revision connue suffit a le savoir.
  function liberer() {
    if (!detient && !(creation && baseDe(id) > 0)) return undefined
    detient = false
    creation = false
    const l = { depassee: false }
    l.enCours = (async () => {
      // La saisie en attente part d'abord, verrou encore detenu : l'ecran qui
      // se ferme l'enregistre dans le meme instant (`sauver` au demontage).
      // A la fermeture de l'onglet, la page peut disparaitre avant la reponse
      // du PUT (`keepalive`) : le DELETE ne part alors pas et le verrou expire
      // cote serveur. L'envoyer sans attendre rouvrirait la course ou il
      // double le PUT, qui serait refuse (423) : la saisie compte davantage.
      await Promise.resolve()
      try { await viderEnvoi(id) } catch { /* elle reste ici, en souffrance */ }
      if (l.depassee) return
      try {
        await fetch(adresseVerrou(id), { method: 'DELETE', credentials: 'same-origin', keepalive: true })
      } catch { /* le verrou expirera de lui-meme */ }
    })()
    liberations.set(id, l)
    l.enCours.then(() => { if (liberations.get(id) === l) liberations.delete(id) })
    return l.enCours
  }

  // Ce poste vient de prendre le verrou : l'etat est a jour, la saisie s'ouvre.
  async function enEdition() {
    if (arrete) return liberer()
    detient = true
    creation = false
    emettre({ mode: 'edition' })
    if (aEnvoyer(id)) await renvoyer(id)
  }

  async function demarrer() {
    await apresLiberation(id)
    if (arrete) return
    const r = await appel(adresseVerrou(id))
    if (arrete) return
    if (!r) {
      // Une premiere saisie, jamais partie : rien d'autre ne peut l'ecrire.
      creation = baseDe(id) === 0
      return horsLigne()
    }
    // Pas encore de brouillon cote serveur : le premier envoi le cree et
    // donne le verrou a son createur. D'ici la, rien n'est a liberer.
    if (r.status === 404) {
      creation = true
      return emettre({ mode: 'edition' })
    }
    const v = r.json || {}
    if (v.detenu) {
      detient = true
      return emettre({ mode: 'edition' })
    }
    if (!v.libre) return emettre(lecture(v))
    const p = await appel(adresseVerrou(id), { method: 'POST' })
    if (!p) return horsLigne()
    if (p.status === 423) return emettre(lecture(p.json?.verrou))
    detient = true
    if (arrete) return liberer()
    emettre({ mode: 'edition' })
  }

  // Le serveur ne connait plus ce compte rendu (supprime ailleurs, ou jamais
  // cree) : seul celui qui ecrit ici peut le recreer, un lecteur reste lecteur.
  function introuvable() {
    if (mode !== 'edition' && !detient && !creation) return
    detient = false
    creation = true
    if (mode !== 'edition') emettre({ mode: 'edition' })
  }

  async function reprise() {
    if (arrete || enReprise) return
    enReprise = true
    try {
      await apresLiberation(id)
      if (arrete) return
      const r = await appel(adresseVerrou(id))
      if (arrete) return
      if (!r) return horsLigne()
      if (r.status === 404) return introuvable()
      let v = r.json || {}
      if (v.detenu) return await enEdition()
      // Libre, et rien n'a bouge depuis la derniere version vue ici : ce
      // poste reprend le verrou qu'il avait perdu.
      if (v.libre && detient && Number(v.revision) === baseDe(id)) {
        const p = await appel(adresseVerrou(id), { method: 'POST' })
        if (arrete) return
        if (!p) return horsLigne()
        if (p.status !== 423) return await enEdition()
        v = p.json?.verrou || {}
      }
      detient = false
      creation = false
      if (aEnvoyer(id) || perimeSansDistant) {
        // Une saisie n'est pas partie et la version du serveur a bouge : on
        // montre la version du serveur, la saisie est gardee a part.
        const base = baseDe(id)
        const copie = recuperer(id)
        mettreDeCote(id, copie)
        const d = await appel(`${API}/${encodeURIComponent(identServeur(id))}`)
        if (arrete) return
        const distant = d?.status === 200 ? d.json : null
        // Deux causes distinctes : la version du serveur a avance (modifie
        // ailleurs), ou un collegue a pris le verrou sur la meme version.
        const ailleurs = !!distant && Number(distant.revision) !== base
        return emettre({
          mode: 'perime', copie, distant, ailleurs, detenteurNom: v.detenteurNom,
        })
      }
      emettre(passif(v))
    } finally {
      enReprise = false
    }
  }

  async function tick() {
    if (arrete || enTick) return
    enTick = true
    try {
      const maintenant = horloge.now()
      const ecart = maintenant - dernierTick
      dernierTick = maintenant
      if (ecart > ECART_VEILLE || mode === 'horsLigne' || perimeSansDistant) return await reprise()
      if (mode === 'edition') {
        const saisie = saisies.delete(id)
        const r = await appel(adresseVerrou(id), { method: 'PATCH', body: JSON.stringify({ saisie }) })
        if (arrete) return
        if (!r) {
          if (saisie) saisies.add(id)
          return horsLigne()
        }
        if (r.status === 423) return await reprise()
        // Le premier envoi a cree le compte rendu : le verrou est a ce poste.
        if (r.status === 200) {
          detient = true
          creation = false
        }
      } else if (mode === 'lecture' || mode === 'libre') {
        const r = await appel(adresseVerrou(id))
        if (arrete) return
        if (!r) return horsLigne()
        if (r.status === 200 && r.json && JSON.stringify(passif(r.json)) !== dernierEtat) emettre(passif(r.json))
      }
    } finally {
      enTick = false
    }
  }

  const minuteur = setInterval(tick, SIGNE_DE_VIE)
  const retour = () => { reprise() }
  const visible = () => { if (document.visibilityState === 'visible') reprise() }
  // Une page mise en cache par le navigateur (`persisted`) peut revenir par
  // le bouton « precedent » : le verrou est libere maintenant, le suivi
  // continue et reprend au retour. Sinon la page est perdue : on arrete.
  const depart = e => {
    if (!e?.persisted) return arreter()
    detenuAvantDepart = detient
    liberer()
  }
  const revenu = e => {
    if (!e?.persisted || arrete) return
    detient = detenuAvantDepart
    detenuAvantDepart = false
    reprise()
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('online', retour)
    window.addEventListener('pagehide', depart)
    window.addEventListener('pageshow', revenu)
    document.addEventListener('visibilitychange', visible)
  }

  function arreter() {
    if (arrete) return
    arrete = true
    clearInterval(minuteur)
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', retour)
      window.removeEventListener('pagehide', depart)
      window.removeEventListener('pageshow', revenu)
      document.removeEventListener('visibilitychange', visible)
    }
    if (actifs.get(id) === suivi) actifs.delete(id)
    liberer()
  }

  const suivi = {
    reprise,
    enReprise: () => enReprise,
    synchroniser: etat => {
      if (arrete) return
      mode = etat.mode
      if (etat.mode === 'edition') {
        detient = true
        creation = false
      }
    },
  }
  actifs.set(id, suivi)
  demarrer()
  return arreter
}
