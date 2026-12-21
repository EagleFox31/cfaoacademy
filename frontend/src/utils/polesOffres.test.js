import { describe, expect, it } from 'vitest'
import {
  domaineDeFamille, peutVoirOffresCentre, poleDeFamille, POLES_OFFRES, regrouperParPole, resumePole, tableauxParMarque,
} from './polesOffres.js'
import fr from '../i18n/locales/fr/centerHome.json'
import en from '../i18n/locales/en/centerHome.json'
import pt from '../i18n/locales/pt/centerHome.json'

const ligne = (family_key, code, brand_code = null, sort_order = 0) => ({
  family_key, code, brand_code, brand_label: brand_code?.toUpperCase() ?? null, sort_order,
})

describe('offres de formation par pôle', () => {
  it('six pôles, chaque famille du catalogue dans un seul', () => {
    expect(POLES_OFFRES.map(p => p.id)).toEqual(['vl', 'pl', 'carrosserie', 'orga-motors', 'orga-equipment', 'conduite'])
    const familles = POLES_OFFRES.flatMap(p => p.familles)
    expect(new Set(familles).size).toBe(familles.length)
  })

  it('Motors = véhicules légers, Equipment = poids lourds ; la conduite a son pôle malgré sa section PROCESS', () => {
    expect(poleDeFamille('techniques-motors')).toBe('vl')
    expect(poleDeFamille('techniques-equipment')).toBe('pl')
    expect(poleDeFamille('process-parts-motors')).toBe('orga-motors')
    expect(poleDeFamille('process-sav-equipment')).toBe('orga-equipment')
    expect(poleDeFamille('conduite-equipment')).toBe('conduite')
    expect(poleDeFamille('famille-inconnue')).toBeNull()
  })

  it('regroupe les lignes, ignore une famille hors des six pôles, laisse un pôle vide à []', () => {
    const poles = regrouperParPole([ligne('techniques-motors', 'A'), ligne('autre', 'B'), ligne('process-sav-motors', 'C')])
    expect(poles.vl.map(l => l.code)).toEqual(['A'])
    expect(poles['orga-motors'].map(l => l.code)).toEqual(['C'])
    expect(poles.conduite).toEqual([])
  })

  it('carte : formations et marques distinctes, sans compter « toutes marques »', () => {
    expect(resumePole([ligne('x', 'A', 'toyota'), ligne('x', 'B', 'toyota'), ligne('x', 'C')]))
      .toEqual({ formations: 3, marques: 1 })
  })

  it('un tableau par marque : toutes marques d’abord, puis par nom, lignes dans l’ordre du catalogue', () => {
    const groupes = tableauxParMarque([
      ligne('x', 'T2', 'toyota', 2), ligne('x', 'B1', 'byd', 1), ligne('x', 'T1', 'toyota', 1), ligne('x', 'G1'),
    ])
    expect(groupes.map(g => g.marque)).toEqual([null, 'byd', 'toyota'])
    expect(groupes[2].lignes.map(l => l.code)).toEqual(['T1', 'T2'])
  })

  it('organisation : SAV ou pièces selon la famille', () => {
    expect(domaineDeFamille('process-sav-motors')).toBe('sav')
    expect(domaineDeFamille('process-parts-equipment')).toBe('pieces')
    expect(domaineDeFamille('techniques-motors')).toBeNull()
  })

  it('réservé au directeur du centre et au super admin', () => {
    expect(peutVoirOffresCentre(['center_director'])).toBe(true)
    expect(peutVoirOffresCentre(['superadmin'])).toBe(true)
    expect(peutVoirOffresCentre(['training_coordinator'])).toBe(false)
    expect(peutVoirOffresCentre(undefined)).toBe(false)
  })

  it('libellés dans les trois langues', () => {
    const cles = [
      ...POLES_OFFRES.map(p => `dir_offres_pole_${p.id}`),
      'dir_offres_eyebrow', 'dir_offres_title', 'dir_offres_catalogue', 'dir_offres_cta', 'dir_offres_aucune',
      'dir_offres_erreur', 'dir_offres_catalogue_vide', 'dir_offres_lead', 'dir_offres_fermer', 'dir_offres_toutes_marques',
      'dir_offres_col_code', 'dir_offres_col_formation', 'dir_offres_col_domaine', 'dir_offres_col_niveau',
      'dir_offres_domaine_sav', 'dir_offres_domaine_pieces', 'kpi_trainings', 'kpi_brands',
    ]
    for (const langue of [fr, en, pt]) cles.forEach(c => expect(langue[c], c).toBeTruthy())
    expect(fr.dir_offres_aucune.replace('{year}', 2027)).toBe('Aucune formation au catalogue 2027')
  })
})
