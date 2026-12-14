/**
 * L'appel quotidien d'une session (lots L3 et L4).
 *
 * Le serveur tient l'appel de chaque jour : `revision` pour la concurrence
 * (409 « conflit » si un collegue a enregistre entre-temps), validation
 * definitive, jour a venir non validable. Un appel valide se corrige avec un
 * motif (trace dans `historique`) ; une absence ou un retard peut recevoir un
 * justificatif photographie. Ce module parle a l'API et garde sur l'appareil
 * les choix pas encore partis : un reseau coupe dans la salle ne fait rien
 * perdre.
 */
import { adresse } from '../lib/adresse'
import { surOubli } from './memoireVisite'

export const STATUTS = [
  { cle: 'present', libelle: 'Présent' },
  { cle: 'retard', libelle: 'En retard' },
  { cle: 'absent', libelle: 'Absent' },
  { cle: 'absent_excuse', libelle: 'Absent excusé' },
]

export const LIBELLE_STATUT = Object.fromEntries(STATUTS.map(s => [s.cle, s.libelle]))

const MESSAGES = {
  conflit: 'L’appel a été enregistré par quelqu’un d’autre entre-temps. Vos choix sont reportés : vérifiez, puis enregistrez.',
  appel_valide: 'Cet appel a déjà été validé : il ne se modifie plus.',
  jour_a_venir: 'Un jour à venir ne se valide pas encore.',
  incomplet: 'Chaque stagiaire doit avoir un statut avant la validation.',
  pas_valide: 'Seul un appel validé se corrige.',
  motif: 'Le motif de la correction est obligatoire (entre 3 et 500 caractères).',
  aucun_changement: 'Aucun statut ne change : rien à corriger.',
  inscrit: 'Ce stagiaire ne fait pas partie de cet appel.',
  statut_inconnu: 'Ce statut n’existe pas.',
  statut: 'Un justificatif ne se joint qu’à un retard ou une absence.',
  sans_statut: 'Enregistrez d’abord le statut de ce stagiaire, puis joignez le justificatif.',
  introuvable: 'Ce justificatif ou ce stagiaire n’existe plus : l’appel affiché a été mis à jour.',
  image: 'La photo n’a pas pu être lue : reprenez-la (format JPEG ou PNG).',
}

/** Le motif d'un refus, dit comme le formateur le lit. */
export function messageAppel(statut, code) {
  if (code && MESSAGES[code]) return MESSAGES[code]
  if (statut === 0) return 'Pas de réseau : vos choix restent sur cet appareil et seront enregistrés dès le retour du réseau.'
  if (statut === 401) return 'Votre session a expiré : reconnectez-vous.'
  if (statut === 403) return 'Vous ne faites pas l’appel de cette session.'
  if (statut === 404) return 'Ce jour ne fait pas partie de la session.'
  if (statut === 400) return 'L’appel envoyé n’est pas valide.'
  return 'Le service ne répond pas. Réessayez dans un instant.'
}

export class ErreurAppel extends Error {
  constructor(statut, code = '', appel = null) {
    super(messageAppel(statut, code))
    this.name = 'ErreurAppel'
    this.statut = statut
    this.code = code
    this.appel = appel
  }
}

const racine = session => adresse(`/cr-donnees/sessions/${encodeURIComponent(session)}/appels`)

async function requete(url, { delai = 10000, ...options } = {}) {
  const controle = new AbortController()
  const minuterie = setTimeout(() => controle.abort(), delai)
  let r
  try {
    r = await fetch(url, {
      credentials: 'same-origin',
      signal: controle.signal,
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    })
  } catch {
    throw new ErreurAppel(0)
  } finally {
    clearTimeout(minuterie)
  }
  let corps = null
  try { corps = await r.json() } catch { /* corps vide ou illisible */ }
  if (!r.ok) throw new ErreurAppel(r.status, corps?.code || '', corps?.appel || null)
  return corps
}

// Les derniers jours d'appel lus, par session : la page suivante les montre
// tout de suite, puis les relit. Oublies a la deconnexion.
const joursLus = new Map()
surOubli(() => joursLus.clear())

/** Les jours d'appel tels qu'ils ont ete lus pour la derniere fois, ou `undefined`. */
export const joursConnus = session => (session == null ? undefined : joursLus.get(String(session)))

/** Les jours d'appel de la session : `[{ jour, etat, aVenir, inscrits, renseignes }]`. */
export async function lireJours(session) {
  const corps = await requete(racine(session))
  const jours = Array.isArray(corps?.jours) ? corps.jours : []
  joursLus.set(String(session), jours)
  return jours
}

export const lireAppel = (session, jour) => requete(`${racine(session)}/${jour}`)

/** `keepalive` : la requete survit a la fermeture de la page (envoi au depart). */
export const enregistrerAppel = (session, jour, revision, statuts, { keepalive = false } = {}) =>
  requete(`${racine(session)}/${jour}`, {
    method: 'PUT', body: JSON.stringify({ revision, statuts }), ...(keepalive ? { keepalive } : {}),
  })

export const validerAppel = (session, jour, revision) =>
  requete(`${racine(session)}/${jour}/validation`, { method: 'POST', body: JSON.stringify({ revision }) })

/** Corrige un appel valide : `statuts` = `{ id: statut }` des seuls changements, `motif` obligatoire. */
export const corrigerAppel = (session, jour, revision, statuts, motif) =>
  requete(`${racine(session)}/${jour}/correction`, {
    method: 'POST', body: JSON.stringify({ revision, statuts, motif }),
  })

const urlJustificatif = (session, jour, inscription) =>
  `${racine(session)}/${jour}/justificatifs/${encodeURIComponent(inscription)}`

/** Depose (ou remplace) le justificatif : le corps est l'image elle-meme. Delai large : une photo de telephone est lourde. */
export const deposerJustificatif = (session, jour, inscription, fichier) =>
  requete(urlJustificatif(session, jour, inscription), {
    method: 'PUT', body: fichier, delai: 60000,
    headers: { 'Content-Type': fichier?.type || 'application/octet-stream' },
  })

export const retirerJustificatif = (session, jour, inscription) =>
  requete(urlJustificatif(session, jour, inscription), { method: 'DELETE' })

/** L'adresse de l'image du justificatif ; `version` (date du depot) evite une copie perimee apres remplacement. */
export const adresseJustificatif = (session, jour, inscription, version = '') =>
  `${urlJustificatif(session, jour, inscription)}.jpg${version ? `?v=${encodeURIComponent(version)}` : ''}`

// ── Les choix pas encore envoyes, gardes sur l'appareil ─────────────────

const cle = (session, jour) => `cfao-appel:${session}:${jour}`

/** `{ id: statut }` en attente d'envoi (vide s'il n'y a rien ou si le stockage est indisponible). */
export function lireSaisie(session, jour) {
  try {
    const v = JSON.parse(localStorage.getItem(cle(session, jour)) || '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {}
  } catch {
    return {}
  }
}

export function garderSaisie(session, jour, saisie) {
  try {
    if (Object.keys(saisie).length) localStorage.setItem(cle(session, jour), JSON.stringify(saisie))
    else localStorage.removeItem(cle(session, jour))
  } catch { /* stockage plein ou bloque : la saisie reste en memoire */ }
}

export const oublierSaisie = (session, jour) => garderSaisie(session, jour, {})

// Envois partis au depart d'une page (`keepalive`) encore en vol, par jour :
// a un retour rapide, l'appel se relit apres eux (sinon leurs choix seraient
// « retrouves sur l'appareil » et l'envoi suivant buterait sur la revision).
const envoisEnVol = new Map()

/** Enregistre un envoi de l'appel `session/jour` en vol ; rend la promesse. */
export function suivreEnvoi(session, jour, promesse) {
  const k = cle(session, jour)
  const lot = envoisEnVol.get(k) || new Set()
  envoisEnVol.set(k, lot)
  const suivie = Promise.resolve(promesse).finally(() => {
    lot.delete(suivie)
    if (!lot.size && envoisEnVol.get(k) === lot) envoisEnVol.delete(k)
  })
  lot.add(suivie)
  return suivie
}

/** Se resout quand plus aucun envoi de `session/jour` n'est en vol (succes ou echec). */
export async function attendreEnvois(session, jour) {
  for (let lot = envoisEnVol.get(cle(session, jour)); lot?.size; lot = envoisEnVol.get(cle(session, jour))) {
    await Promise.allSettled([...lot])
  }
}

/** Se resout quand plus aucun envoi d'appel n'est en vol, ou apres `delai` ms (deconnexion). */
export async function attendreTousLesEnvois(delai = 3000) {
  await Promise.race([
    Promise.allSettled([...envoisEnVol.values()].flatMap(lot => [...lot])),
    new Promise(fin => setTimeout(fin, delai)),
  ])
}

// ── Calculs de l'ecran ──────────────────────────────────────────────────

/**
 * Les choix en attente qui changent encore quelque chose par rapport au
 * serveur : un stagiaire retire de la session ou deja au meme statut sort.
 */
export function saisieUtile(appel, saisie) {
  const serveur = Object.fromEntries((appel?.inscrits || []).map(i => [i.id, i.statut || null]))
  return Object.fromEntries(Object.entries(saisie || {})
    .filter(([id, statut]) => id in serveur && (statut || null) !== serveur[id]))
}

/** Les inscrits avec les choix en attente appliques, et le nombre restant sans statut. */
export function vueAppel(appel, saisie) {
  const inscrits = (appel?.inscrits || []).map(i => ({
    ...i,
    statut: (saisie && i.id in saisie ? saisie[i.id] : i.statut) || null,
    modifie: Boolean(saisie && i.id in saisie),
  }))
  return { inscrits, restants: inscrits.filter(i => !i.statut).length }
}

/** « Tous présents » : les seuls stagiaires encore sans statut passent présents. */
export function tousPresents(appel, saisie) {
  const suite = { ...saisie }
  for (const i of vueAppel(appel, saisie).inscrits) {
    if (!i.statut) suite[i.id] = 'present'
  }
  return suite
}

/** Les choix proposes (decision du 07/12) : « Absent excuse », ancien, ne se saisit plus. */
export const STATUTS_SAISIS = STATUTS.filter(s => s.cle !== 'absent_excuse')

/** Les choix d'une ligne : les trois proposes, plus l'ancien statut excuse s'il est deja pose (affiche, pas saisissable). */
export const choixDe = statut =>
  (statut === 'absent_excuse' ? [...STATUTS_SAISIS, { ...STATUTS[3], ancien: true }] : STATUTS_SAISIS)

/** Les libelles courts des segments du bloc d'appel (maquette). */
export const LIBELLE_SEGMENT = { present: 'Présent', retard: 'Retard', absent: 'Absent', absent_excuse: 'Absent excusé' }

const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`

/**
 * L'en-tete du bloc « L'appel » d'apres les lignes affichees (`vueAppel`) :
 * `{ statut, libelle, compte, complet }` ; statut `a_rediger` / `en_cours` /
 * `termine` (couleurs de `BadgeStatut`), libelle « Pas commencé » /
 * « 3 sur 12 » / « Terminé », compte « 10 présents · 1 retard · 1 absent ·
 * 2 à renseigner » (un absent excuse compte parmi les absents).
 */
export function resumeBlocAppel(inscrits) {
  const total = (inscrits || []).length
  const nb = cle => (inscrits || []).filter(i => (cle === 'absent'
    ? i.statut === 'absent' || i.statut === 'absent_excuse' : i.statut === cle)).length
  const faits = (inscrits || []).filter(i => i.statut).length
  const statut = !total || faits === total ? 'termine' : faits ? 'en_cours' : 'a_rediger'
  const compte = total ? [
    pluriel(nb('present'), 'présent', 'présents'),
    nb('retard') ? pluriel(nb('retard'), 'retard', 'retards') : '',
    nb('absent') ? pluriel(nb('absent'), 'absent', 'absents') : '',
    faits < total ? `${total - faits} à renseigner` : '',
  ].filter(Boolean).join(' · ') : 'Aucun stagiaire inscrit'
  return {
    statut,
    libelle: statut === 'termine' ? 'Terminé' : statut === 'a_rediger' ? 'Pas commencé' : `${faits} sur ${total}`,
    compte,
    complet: statut === 'termine',
  }
}

/** Les initiales d'un nom (pastille de la ligne) : « Kouassi Ama » → « KA ». */
export const initiales = nom => String(nom || '').split(/[\s-]+/).filter(Boolean)
  .map(m => m[0]).join('').slice(0, 2).toUpperCase()

/** Delai sans nouveau choix avant l'envoi automatique de l'appel. */
export const DELAI_ENVOI_AUTO = 1000

/**
 * Pourquoi l'envoi automatique est suspendu (`false` : il ne l'est pas).
 * `retrouves` : choix retrouves sur l'appareil a l'ouverture (un collegue a pu
 * faire l'appel entre-temps) ; `reseau` : pas de reseau ; `refus` : le
 * serveur a refuse. Le formateur reprend la main par un nouveau choix ou
 * « Enregistrer maintenant » ; seul `reseau` repart aussi au retour du reseau.
 */
export const SUSPENSION = { retrouves: 'retrouves', reseau: 'reseau', refus: 'refus' }

/** La suspension apres un envoi qui echoue. */
export const suspensionApresEchec = e => (e?.statut === 0 ? SUSPENSION.reseau : SUSPENSION.refus)

/**
 * L'etat a l'arrivee de l'appel du serveur, d'apres les choix gardes sur
 * l'appareil : `{ saisie, oublier, suspendu, message }`. Un appel valide ou
 * en lecture seule oublie ces choix ; des choix utiles retrouves attendent
 * le formateur (pas d'envoi seul).
 */
export function ouvertureAppel(appel, saisieAppareil) {
  if (appel?.etat === 'valide' || !appel?.peutFaire) {
    return { saisie: {}, oublier: true, suspendu: false, message: null }
  }
  const saisie = saisieUtile(appel, saisieAppareil)
  return Object.keys(saisie).length
    ? {
      saisie, oublier: false, suspendu: SUSPENSION.retrouves,
      message: { ton: 'info', texte: 'Des choix non envoyés ont été retrouvés sur cet appareil : vérifiez, puis enregistrez-les.' },
    }
    : { saisie, oublier: false, suspendu: false, message: null }
}

/** Apres un envoi automatique accepte : l'erreur et l'avis des choix retrouves s'effacent, un autre message reste. */
export const messageApresEnvoiAuto = m => (m?.ton === 'erreur' || m?.ton === 'info' ? null : m)

/**
 * L'appel part seul quand des choix attendent, que rien n'est en cours
 * d'envoi (appel ni justificatif), que l'appel se saisit (ni lecture, ni
 * correction) et que l'envoi automatique n'est pas suspendu (`SUSPENSION`).
 */
export const envoiAutoPossible = ({ enAttente, envoi, lecture, edition, suspendu, justif = false }) =>
  enAttente > 0 && !envoi && !justif && !lecture && !edition && !suspendu

/**
 * Envoi sans attendre la minuterie : au retour du reseau et au depart de la
 * page (jour suivant, sommaire, onglet ferme). Memes conditions que l'envoi
 * automatique, mais une suspension pour `reseau` ne le retient pas ; des
 * choix retrouves ou refuses attendent toujours le formateur.
 */
export const envoiImmediatPossible = ({ suspendu, ...reste }) =>
  envoiAutoPossible({ ...reste, suspendu: suspendu === SUSPENSION.reseau ? false : suspendu })

/** Les statuts qui changent vraiment par rapport a l'appel du serveur : `[{ id, avant, apres }]`. Un statut vide n'est pas une correction. */
export function changementsCorrection(inscrits, saisie) {
  return (inscrits || [])
    .filter(i => saisie && i.id in saisie && saisie[i.id] && saisie[i.id] !== (i.statut || null))
    .map(i => ({ id: i.id, avant: i.statut || null, apres: saisie[i.id] }))
}

/** Une correction s'envoie avec au moins un changement et un motif de 3 caracteres. */
export const correctionValide = (changements, motif) =>
  Array.isArray(changements) && changements.length > 0 && String(motif || '').trim().length >= 3

/**
 * Ce que fait le repli d'une presence ouverte (clic hors du bloc, depart) :
 * 'justifs' (envoyer les justificatifs choisis), 'correction' (envoyer la
 * modification), 'motif' (modification sans motif : le bloc reste ouvert)
 * ou 'replier' (rien a enregistrer).
 */
export function issueFermeture({ mode, nbJustifs = 0, changements = [], motif = '' }) {
  if (mode === 'voir') return nbJustifs > 0 ? 'justifs' : 'replier'
  if (mode !== 'modifier' || !changements.length) return 'replier'
  return correctionValide(changements, motif) ? 'correction' : 'motif'
}

/** Un justificatif se joint a un retard ou une absence (excusee ou non). */
export const peutJustifier = statut => statut === 'retard' || statut === 'absent' || statut === 'absent_excuse'

const ACTIONS_JUSTIFICATIF = { depose: 'déposé', remplace: 'remplacé', retire: 'retiré' }
const minuscule = statut => (LIBELLE_STATUT[statut] || '—').toLowerCase()

/** Une ligne de l'historique en une phrase courte (auteur et date s'affichent a part). */
export function libelleHistorique(entree) {
  const changements = Array.isArray(entree?.changements) ? entree.changements : []
  if (entree?.type === 'justificatif') {
    return changements
      .map(c => `Justificatif ${ACTIONS_JUSTIFICATIF[c.action] || 'modifié'} : ${c.nom}`)
      .join(' ; ') || 'Justificatif modifié'
  }
  const corps = changements
    .map(c => `${c.nom} ${minuscule(c.avant)} → ${minuscule(c.apres)}${c.justificatifRetire ? ' (justificatif retiré)' : ''}`)
    .join(', ')
  return `Correction : ${corps}${entree?.motif ? ` — ${entree.motif}` : ''}`
}

/** Textes de confirmation des gestes de l'appel (fenetre `Confirmer` du module). */
export const confirmationValider = jour =>
  `L’appel du ${jourLong(jour)} sera figé : il ne se modifiera plus qu’en correction, avec un motif.`
export const confirmationRetirer = nom => `Le justificatif de ${nom} sera retiré de l’appel.`
/** Bloc « Présence » de la page d'un jour (recette R4). */
export const confirmationPresence = jour =>
  `La présence du ${jourLong(jour)} sera enregistrée : elle ne se modifiera plus qu’avec un motif. Les justificatifs des absences et retards se joignent ensuite.`

/** « lundi 9 mars 2026 ». */
export function jourLong(iso) {
  const [a, m, j] = iso.split('-').map(Number)
  return new Date(a, m - 1, j).toLocaleDateString('fr-FR',
    { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

/** La date locale de l'appareil au format ISO (le serveur reste seul juge de la validation). */
export function aujourdhuiIso(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Les états d'un appel, pour la pastille et le résumé du volet. */
export const ETATS_APPEL = {
  a_faire: { libelle: 'À faire', chip: 'todo' },
  en_cours: { libelle: 'En cours', chip: 'progress' },
  valide: { libelle: 'Validé', chip: 'done' },
}

/**
 * Le jour d'appel de la page `jour-N` du compte rendu : le N-ième jour
 * d'appel (même découpage que le serveur, jours ouvrés retenus).
 * `undefined` tant que les jours ne sont pas lus, `null` s'il n'y en a pas.
 */
export function jourDAppel(jours, numero) {
  if (!Array.isArray(jours)) return undefined
  const n = Number(numero)
  if (!Number.isInteger(n) || n < 1) return null
  return jours[n - 1] || null
}

/** Libelle de l'etat d'un jour d'appel : un jour futur encore a faire est « À venir ». */
function libelleEtatJour(j, aujourdhui) {
  if (!j) return '—'
  if (j.etat === 'a_faire' && j.jour > aujourdhui) return 'À venir'
  return ETATS_APPEL[j.etat]?.libelle || '—'
}

/**
 * En-tete du volet « L'appel du jour » de l'etape Journees, d'apres
 * `{ jour, jours, erreur }` : `jour` undefined = jours pas encore lus,
 * null = pas d'appel pour cette page.
 */
export function resumeAppel({ jour, jours, erreur } = {}, aujourdhui) {
  if (jour) {
    return { resume: jourLong(jour.jour), valeur: libelleEtatJour(jour, aujourdhui), ton: jour.etat === 'valide' ? 'ok' : null }
  }
  if (jour === null) {
    return {
      resume: 'Pas d’appel pour ce jour', valeur: '—', ton: null,
      explication: Array.isArray(jours) && jours.length === 0
        ? 'Cette session n’a aucun jour d’appel.'
        : 'Ce jour du compte rendu dépasse les jours d’appel de la session : il n’a pas d’appel.',
    }
  }
  return { resume: erreur ? 'Indisponible' : 'Chargement…', valeur: '—', ton: null }
}
