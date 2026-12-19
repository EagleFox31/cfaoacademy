/**
 * Offres de formation par pôle, lues dans le catalogue de cfao-needs.
 * Un pôle regroupe des familles du catalogue (CatalogFamily.key) : on regroupe
 * par famille et non par pôle + section, car la conduite est rangée en
 * EQUIPMENT + PROCESS côté needs, comme l'organisation SAV.
 *
 * Motors = véhicules légers ; Equipment = poids lourds, engins, bus, camions, chariots.
 */
export const POLES_OFFRES = [
  { id: 'vl', familles: ['techniques-motors', 'techniques-yamaha'] },
  { id: 'pl', familles: ['techniques-equipment'] },
  { id: 'carrosserie', familles: ['techniques-carrosserie'] },
  { id: 'orga-motors', familles: ['process-sav-motors', 'process-parts-motors'] },
  { id: 'orga-equipment', familles: ['process-sav-equipment', 'process-parts-equipment'] },
  { id: 'conduite', familles: ['conduite-equipment'] },
]

/** Profils qui voient la rubrique « Offres de formation » du centre et ses pages par pôle. */
export const ROLES_OFFRES_CENTRE = ['center_director', 'superadmin']
export const peutVoirOffresCentre = (roles = []) => (roles ?? []).some(r => ROLES_OFFRES_CENTRE.includes(r))

export const poleOffres = id => POLES_OFFRES.find(p => p.id === id) ?? null

export const poleDeFamille = cle => POLES_OFFRES.find(p => p.familles.includes(cle))?.id ?? null

/** Organisation SAV : la famille dit si la formation relève du SAV ou des pièces. */
export function domaineDeFamille(cle = '') {
  if (cle.startsWith('process-sav-')) return 'sav'
  if (cle.startsWith('process-parts-')) return 'pieces'
  return null
}

/** Lignes du catalogue rangées par pôle ; une famille hors des six pôles est ignorée. */
export function regrouperParPole(lignes = []) {
  const poles = Object.fromEntries(POLES_OFFRES.map(p => [p.id, []]))
  for (const l of lignes) {
    const id = poleDeFamille(l.family_key)
    if (id) poles[id].push(l)
  }
  return poles
}

/** Chiffres d'une carte : formations au catalogue et marques distinctes. */
export function resumePole(lignes = []) {
  return {
    formations: lignes.length,
    marques: new Set(lignes.map(l => l.brand_code).filter(Boolean)).size,
  }
}

const ordre = (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.code).localeCompare(String(b.code))

/**
 * Un tableau par marque : d'abord les formations communes à toutes les marques,
 * puis les marques par ordre alphabétique ; dans chaque tableau, l'ordre du catalogue.
 */
export function tableauxParMarque(lignes = []) {
  const parMarque = new Map()
  for (const l of lignes) {
    const cle = l.brand_code || null
    if (!parMarque.has(cle)) parMarque.set(cle, { marque: cle, libelle: l.brand_label || null, lignes: [] })
    parMarque.get(cle).lignes.push(l)
  }
  return [...parMarque.values()]
    .sort((a, b) => (a.marque === null ? -1 : b.marque === null ? 1 : a.libelle.localeCompare(b.libelle)))
    .map(g => ({ ...g, lignes: [...g.lignes].sort(ordre) }))
}
