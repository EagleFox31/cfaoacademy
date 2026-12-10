import { describe, expect, it } from 'vitest'
import { blocsDuJour, statutJour } from './journees'
import { libelleEtatJour } from './etapeJour'

const redige = { thematiques: ['a'], forts: ['b'], ameliorations: ['c'] }
const jour = (j, photos) => ({ jours: { 2: j }, ...(photos ? { photos: { 'jour-2': [{ id: 1 }] } } : {}) })

describe('statutJour', () => {
  it('sans appel (null), seul le texte compte', () => {
    expect(statutJour(jour(redige, true), null, 2)).toMatchObject({ statut: 'fait', faits: 4, total: 4, appel: null })
    expect(statutJour(jour({}), null, 2).statut).toBe('a-faire')
    expect(statutJour({}, null, 2).textes).toEqual({ statut: 'a-faire', libelle: 'À rédiger' })
  })
  it('appel pas commence, partiel, complet', () => {
    expect(statutJour(jour({}), { inscrits: 4, renseignes: 0 }, 2).appel)
      .toEqual({ statut: 'a-faire', libelle: 'Pas commencé', renseignes: 0, inscrits: 4 })
    expect(statutJour(jour({}), { inscrits: 4, renseignes: 2 }, 2).appel.libelle).toBe('2 sur 4')
    expect(statutJour(jour({}), { inscrits: 4, renseignes: 4 }, 2).appel.libelle).toBe('Terminé')
  })
  it('un appel sans inscrit est termine ; des valeurs aberrantes sont bornees', () => {
    expect(statutJour(jour({}), { inscrits: 0, renseignes: 0 }, 2).appel.statut).toBe('fait')
    expect(statutJour(jour({}), { inscrits: 2, renseignes: 5 }, 2).appel.libelle).toBe('Terminé')
    expect(statutJour(jour({}), {}, 2).appel.statut).toBe('fait')
  })
  it('un appel partiel seul suffit a entamer le jour', () => {
    expect(statutJour(jour({}), { inscrits: 4, renseignes: 1 }, 2)).toMatchObject({ statut: 'en-cours', faits: 0, total: 5 })
  })
  it('termine = appel complet + trois textes + photos ; il manque l un ou l autre : en cours', () => {
    expect(statutJour(jour(redige, true), { inscrits: 3, renseignes: 3 }, 2)).toMatchObject({ statut: 'fait', faits: 5, total: 5 })
    expect(statutJour(jour(redige), { inscrits: 3, renseignes: 2 }, 2).statut).toBe('en-cours')
    expect(statutJour(jour({ forts: ['b'] }), { inscrits: 3, renseignes: 3 }, 2).statut).toBe('en-cours')
  })
  it('textes : lignes vides ignorees, partiel encore a rediger', () => {
    const t = statutJour(jour({ thematiques: [' '], forts: ['b'] }), null, 2).textes
    expect(t).toEqual({ statut: 'en-cours', libelle: 'À rédiger' })
    expect(statutJour(jour(redige), null, 2).textes.libelle).toBe('Rédigé')
  })
  it('les photos comptent : sans elles le jour reste en cours, « Photos a ajouter » quand elles seules manquent', () => {
    expect(statutJour(jour(redige, true), null, 2)).toMatchObject({ statut: 'fait', faits: 4, total: 4, manque: null })
    expect(statutJour(jour(redige), null, 2)).toMatchObject({ statut: 'en-cours', faits: 3, total: 4, manque: 'photos' })
    expect(statutJour(jour(redige), { inscrits: 2, renseignes: 2 }, 2)).toMatchObject({ statut: 'en-cours', total: 5, manque: 'photos' })
    expect(statutJour(jour({ forts: ['b'] }), null, 2).manque).toBe(null)
    expect(statutJour(jour({}, true), null, 2).statut).toBe('en-cours')
    expect(blocsDuJour(jour(redige), 2).find(x => x.cle === 'photos').fait).toBe(false)
  })
  it('libelleEtatJour : « Photos a ajouter » quand seules les photos manquent', () => {
    expect(libelleEtatJour({ statut: 'en-cours', manque: 'photos' })).toBe('Photos à ajouter')
    expect(libelleEtatJour({ statut: 'en-cours', manque: null })).toBe('En cours')
    expect(libelleEtatJour({ statut: 'fait' })).toBe('Terminé')
  })
})
