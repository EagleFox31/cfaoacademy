import { describe, expect, it } from 'vitest'
import { etapeAOuvrir, etapeAReprendre, etapesTerminees, limiteDe, statutEtapes } from './statutEtapes'

const statuts = (b, remplies = [], entamees = []) => statutEtapes(b, {
  remplie: c => remplies.includes(c), entamee: c => entamees.includes(c),
}).map(e => e.statut)

describe('statut des étapes', () => {
  it('brouillon neuf : étape 1 à faire, les autres indisponibles', () => {
    expect(statuts({ parcours: 5, phase: 0 })).toEqual(['a-faire', 'indisponible', 'indisponible', 'indisponible', 'indisponible'])
  })

  it('étape partielle : en cours, la suivante reste fermée', () => {
    expect(statuts({ parcours: 5, phase: 0 }, [], ['session'])).toEqual(['en-cours', 'indisponible', 'indisponible', 'indisponible', 'indisponible'])
  })

  it('étape complète : terminée, et elle ouvre la suivante sans changer d’étape', () => {
    const b = { parcours: 5, phase: 0, modifieLe: '2026-12-01T10:00:00Z' }
    expect(statuts(b, ['session'])).toEqual(['fait', 'a-faire', 'indisponible', 'indisponible', 'indisponible'])
    expect(limiteDe(b, c => c === 'session')).toBe(1)
  })

  it('jamais commencé : rien n’est terminé, même ce que la session remplit d’elle-même', () => {
    const b = { parcours: 5, phase: 0 }
    expect(statuts(b, ['session'])).toEqual(['a-faire', 'indisponible', 'indisponible', 'indisponible', 'indisponible'])
    expect(limiteDe(b, c => c === 'session')).toBe(0)
  })

  it('étape dépassée mais incomplète : en cours (pas cochée)', () => {
    expect(statuts({ parcours: 5, phase: 2, atteinte: 2 }, ['session'])).toEqual(['fait', 'en-cours', 'a-faire', 'indisponible', 'indisponible'])
  })

  it('entamée au-delà des terminées : en cours', () => {
    expect(statuts({ parcours: 5, phase: 2, atteinte: 2 }, ['session', 'objectifs'], ['journees']))
      .toEqual(['fait', 'fait', 'en-cours', 'indisponible', 'indisponible'])
  })

  it('le rapport n’est terminé qu’avec le compte rendu', () => {
    const tout = ['session', 'objectifs', 'journees', 'resultats', 'rapport']
    expect(statuts({ parcours: 5, phase: 4, atteinte: 4 }, tout)).toEqual(['fait', 'fait', 'fait', 'fait', 'a-faire'])
    expect(statuts({ parcours: 5, phase: 4, termine: true })).toEqual(['fait', 'fait', 'fait', 'fait', 'fait'])
  })

  it('ancien brouillon (parcours 4) : les étapes atteintes se lisent sur le nouveau parcours', () => {
    // phase 1 sur 4 (notes) = étape 4 « Les évaluations » sur 5.
    expect(statuts({ phase: 1 }, ['session'])).toEqual(['fait', 'en-cours', 'en-cours', 'a-faire', 'indisponible'])
  })

  it('ouvre l’étape demandée seulement au-delà de l’affichée et jusqu’à la dernière disponible', () => {
    expect(etapeAOuvrir(1, 0, 1)).toBe(1)
    expect(etapeAOuvrir(2, 0, 1)).toBeNull()
    expect(etapeAOuvrir(0, 0, 1)).toBeNull()
    expect(etapeAOuvrir(Number.NaN, 0, 4)).toBeNull()
  })

  it('compte les étapes terminées et dit où reprendre', () => {
    const e = statutEtapes({ parcours: 5, phase: 2, atteinte: 2 }, { remplie: c => c === 'session' })
    expect(etapesTerminees(e)).toBe(1)
    expect(etapeAReprendre(e)).toBe(1)
    const fini = statutEtapes({ termine: true })
    expect(etapeAReprendre(fini)).toBe(4)
    expect(e[4]).toMatchObject({ libelle: 'Pas encore disponible', disponible: false })
  })
})

describe('statutEtapes : termine fourni par l\'appelant', () => {
  it('un compte rendu termine (compteRenduTermine) a ses cinq etapes faites', () => {
    expect(statutEtapes({ parcours: 2 }, { termine: true }).map(e => e.statut)).toEqual(['fait', 'fait', 'fait', 'fait', 'fait'])
    expect(limiteDe({ parcours: 2 }, () => false, true)).toBe(4)
  })
  it('termine: false l\'emporte sur une marque de resume', () => {
    expect(statutEtapes({ termine: true }, { termine: false }).some(e => e.statut !== 'fait')).toBe(true)
  })
})
