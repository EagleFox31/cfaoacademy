/**
 * La liste « Tous les comptes rendus » : statut de chaque compte rendu,
 * lignes du tableau, compteurs des onglets, filtres, tri et etat d'URL.
 *
 * Fonctions pures : la page ne fait qu'afficher ce qu'elles renvoient.
 * `statutCompteRendu` est la seule source du statut (D17), pour la liste
 * comme pour les pages du compte rendu.
 */

import { formateursDeSession, sansDoublon } from './filtresSessions'

export const ETAPES_TOTAL = 5

/**
 * Le statut d'un compte rendu (D17) :
 * - `termine` : le brouillon est termine (toutes ses pages remplies) ;
 * - `en_cours` : un brouillon existe (au moins une etape enregistree) ;
 * - `a_rediger` : pas de brouillon, la session a commence (debut <= jour)
 *   ou le planning la dit « a rediger » ;
 * - `null` : session pas encore commencee, ou close sans compte rendu ici :
 *   elle n'apparait pas.
 *
 * @param session   la session du planning (ou null)
 * @param brouillon le resume de `brouillonsEnregistres()` (ou null)
 * @param jour      la date du jour, `AAAA-MM-JJ`
 */
export function statutCompteRendu(session, brouillon, jour) {
  if (brouillon) return brouillon.termine ? 'termine' : 'en_cours'
  if (!session || session.statut === 'termine') return null
  const commencee = Boolean(session.debut) && session.debut <= jour
  return commencee || session.statut === 'a_rediger' ? 'a_rediger' : null
}

/** Les onglets, dans l'ordre : cle d'URL, statut, libelles. */
export const ONGLETS = [
  { id: 'a-rediger', statut: 'a_rediger', libelle: 'À rédiger', singulier: 'à rédiger', action: 'Commencer' },
  { id: 'en-cours', statut: 'en_cours', libelle: 'En cours', singulier: 'en cours', action: 'Continuer' },
  { id: 'termines', statut: 'termine', libelle: 'Terminés', singulier: 'terminé', action: 'Consulter' },
]
export const ONGLET_DEFAUT = 'en-cours'
export const ongletDe = id => ONGLETS.find(o => o.id === id) || ONGLETS.find(o => o.id === ONGLET_DEFAUT)

const avancement = (statut, brouillon) => {
  if (statut === 'termine') return { faites: ETAPES_TOTAL, entamee: false }
  if (statut === 'en_cours') {
    const phase = Math.max(0, Math.min(Number(brouillon?.phase) || 0, ETAPES_TOTAL - 1))
    return { faites: phase, entamee: true }
  }
  return { faites: 0, entamee: false }
}

/**
 * Les lignes de la liste : un brouillon par ligne, puis les sessions qui
 * attendent leur compte rendu (sans brouillon). Une session n'apparait
 * jamais deux fois. `avecARediger` a faux (lecteur) ecarte les sessions
 * a commencer.
 */
export function lignesComptesRendus({ sessions = [], brouillons = [], jour, avecARediger = true }) {
  const parId = new Map(sessions.map(s => [s.id, s]))
  const lignes = brouillons.map(b => {
    const s = b.manuel ? null : parId.get(b.id) || null
    const statut = statutCompteRendu(s, b, jour)
    const formateurs = b.formateurs?.length ? b.formateurs : formateursDeSession(s)
    return {
      id: b.id,
      statut,
      code: s?.codeSession || b.code || (b.manuel ? 'Saisie libre' : '—'),
      titre: b.session || s?.moduleFormation || '',
      debut: b.debut || s?.debut || '',
      fin: b.fin || s?.fin || '',
      lieu: b.lieu || s?.lieu || '',
      pays: s?.paysHote || '',
      marque: b.marque || s?.marque || '',
      formateurs,
      modifieLe: b.modifieLe || '',
      termineLe: statut === 'termine' ? (b.termineLe || '') : '',
      consultation: Boolean(b.consultation),
      ...avancement(statut, b),
    }
  })
  if (avecARediger) {
    const vus = new Set(brouillons.map(b => b.id))
    sessions.forEach(s => {
      if (vus.has(s.id) || statutCompteRendu(s, null, jour) !== 'a_rediger') return
      lignes.push({
        id: s.id,
        statut: 'a_rediger',
        code: s.codeSession || s.codeFormation || '—',
        titre: s.moduleFormation || '',
        debut: s.debut || '',
        fin: s.fin || '',
        lieu: s.lieu || '',
        pays: s.paysHote || '',
        marque: s.marque || '',
        formateurs: formateursDeSession(s),
        modifieLe: '',
        termineLe: '',
        consultation: false,
        ...avancement('a_rediger'),
      })
    })
  }
  return lignes
}

/** Le nombre de lignes par statut ; les filtres n'y entrent pas. */
export function compteurs(lignes) {
  const n = { a_rediger: 0, en_cours: 0, termine: 0 }
  lignes.forEach(l => { if (l.statut in n) n[l.statut] += 1 })
  return n
}

// ── Filtres ──────────────────────────────────────────────────────────

export const FILTRES_VIDES = { q: '', mois: '', formateur: '', pays: '', marque: '' }

const normal = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().trim()

/** Vrai si la session touche le mois `AAAA-MM`. */
function dansLeMois(l, mois) {
  const debut = String(l.debut || '').slice(0, 7)
  const fin = String(l.fin || l.debut || '').slice(0, 7)
  return Boolean(debut) && debut <= mois && mois <= (fin || debut)
}

export function filtrerLignes(lignes, filtres) {
  const f = { ...FILTRES_VIDES, ...filtres }
  const q = normal(f.q)
  return lignes.filter(l =>
    (!q || normal(`${l.code} ${l.titre} ${l.lieu}`).includes(q))
    && (!f.mois || dansLeMois(l, f.mois))
    && (!f.formateur || l.formateurs.includes(f.formateur))
    && (!f.pays || l.pays === f.pays)
    && (!f.marque || l.marque === f.marque))
}

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août',
  'septembre', 'octobre', 'novembre', 'décembre']

/** `2026-11` → « Novembre 2026 ». */
export function libelleMois(mois) {
  const [a, m] = String(mois).split('-')
  const nom = MOIS[Number(m) - 1]
  return nom ? `${nom[0].toUpperCase()}${nom.slice(1)} ${a}` : String(mois)
}

/** Les choix des filtres, tires de toutes les lignes (tous onglets). */
export function optionsFiltres(lignes) {
  const mois = new Set()
  lignes.forEach(l => {
    const d = String(l.debut || '').slice(0, 7)
    const f = String(l.fin || l.debut || '').slice(0, 7)
    if (d) mois.add(d)
    if (f) mois.add(f)
  })
  return {
    mois: [...mois].sort().reverse(),
    formateurs: sansDoublon(lignes.flatMap(l => l.formateurs)),
    pays: sansDoublon(lignes.map(l => l.pays)),
    marques: sansDoublon(lignes.map(l => l.marque)),
  }
}

/** Les filtres renseignes, en clair : « Pays « Togo », Marque « Suzuki » ». */
export function resumeFiltres(filtres) {
  const f = { ...FILTRES_VIDES, ...filtres }
  return [
    f.q && `Recherche « ${f.q} »`,
    f.mois && `Mois « ${libelleMois(f.mois)} »`,
    f.formateur && `Formateur « ${f.formateur} »`,
    f.pays && `Pays « ${f.pays} »`,
    f.marque && `Marque « ${f.marque} »`,
  ].filter(Boolean).join(', ')
}

// ── Tri ──────────────────────────────────────────────────────────────

/** Les colonnes triables et leur sens par defaut (vrai = croissant). */
export const TRIS = { session: true, dates: false, avancement: false, modifie: false }
export const TRI_DEFAUT = 'modifie'

const cleTri = {
  session: l => l.code,
  dates: l => l.debut,
  avancement: l => l.faites * 2 + (l.entamee ? 1 : 0),
  modifie: l => l.modifieLe,
}

export function trierLignes(lignes, tri = TRI_DEFAUT, croissant = TRIS[tri]) {
  const cle = cleTri[tri] || cleTri[TRI_DEFAUT]
  const sens = croissant ? 1 : -1
  return [...lignes].sort((a, b) => {
    const x = cle(a)
    const y = cle(b)
    if (x < y) return -sens
    if (x > y) return sens
    return String(a.code).localeCompare(String(b.code), 'fr')
  })
}

// ── Etat d'URL ───────────────────────────────────────────────────────

/** L'etat de la liste lu dans l'URL ; les valeurs inconnues prennent le defaut. */
export function lireEtat(params) {
  const p = params instanceof URLSearchParams ? params : new URLSearchParams(params)
  const tri = p.get('tri') in TRIS ? p.get('tri') : TRI_DEFAUT
  const sens = p.get('sens')
  return {
    onglet: ongletDe(p.get('onglet')).id,
    filtres: Object.fromEntries(Object.keys(FILTRES_VIDES).map(k => [k, p.get(k) || ''])),
    tri,
    croissant: sens === 'asc' ? true : sens === 'desc' ? false : TRIS[tri],
  }
}

/** L'URL d'un etat, sans les valeurs par defaut. */
export function ecrireEtat({ onglet, filtres, tri, croissant }) {
  const p = new URLSearchParams()
  if (onglet && onglet !== ONGLET_DEFAUT) p.set('onglet', onglet)
  Object.entries({ ...FILTRES_VIDES, ...filtres }).forEach(([k, v]) => { if (String(v).trim()) p.set(k, v) })
  if (tri && tri !== TRI_DEFAUT) p.set('tri', tri)
  if (tri && croissant !== undefined && croissant !== TRIS[tri]) p.set('sens', croissant ? 'asc' : 'desc')
  return p
}

/** Vrai si un filtre ou un tri differe de l'etat par defaut. */
export const filtresOuTriActifs = ({ filtres, tri, croissant }) =>
  Object.values({ ...FILTRES_VIDES, ...filtres }).some(v => String(v).trim())
  || tri !== TRI_DEFAUT || croissant !== TRIS[TRI_DEFAUT]

// ── Affichage ────────────────────────────────────────────────────────

const jma = iso => {
  const [a, m, j] = String(iso).slice(0, 10).split('-')
  return { a, m, j }
}

/** `2026-11-23`, `2026-11-27` → « 23–27/11/2026 » (mois ou annees differents : forme longue). */
export function periodeCourte(debut, fin) {
  if (!debut) return '—'
  const d = jma(debut)
  if (!fin || fin === debut) return `${d.j}/${d.m}/${d.a}`
  const f = jma(fin)
  if (d.a !== f.a) return `${d.j}/${d.m}/${d.a}–${f.j}/${f.m}/${f.a}`
  if (d.m !== f.m) return `${d.j}/${d.m}–${f.j}/${f.m}/${f.a}`
  return `${d.j}–${f.j}/${f.m}/${f.a}`
}

/** Date et heure locales : « 01/12/2026 à 17:42 » ; `avecHeure` faux : la date seule. */
export function dateModification(iso, avecHeure = true) {
  const d = iso ? new Date(iso) : null
  if (!d || Number.isNaN(d.getTime())) return '—'
  const n = v => String(v).padStart(2, '0')
  const date = `${n(d.getDate())}/${n(d.getMonth() + 1)}/${d.getFullYear()}`
  return avecHeure ? `${date} à ${n(d.getHours())}:${n(d.getMinutes())}` : date
}

/** « 2 étapes terminées sur 5 », pour le lecteur d'ecran. */
export const avancementEnMots = n =>
  `${n} ${n > 1 ? 'étapes terminées' : 'étape terminée'} sur ${ETAPES_TOTAL}`
