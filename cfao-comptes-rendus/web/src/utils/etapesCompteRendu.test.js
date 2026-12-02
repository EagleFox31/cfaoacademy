import { describe, expect, it } from 'vitest'
import { atteinteDe, avecEtape, etapeDe, normaliser } from './etapesCompteRendu'

describe('etapes du compte rendu', () => {
  it('lit un ancien brouillon (4 étapes) sur le nouveau parcours', () => {
    expect(etapeDe({ phase: 0 })).toBe(0)
    expect(etapeDe({ phase: 1 })).toBe(3)
    expect(etapeDe({ phase: 2 })).toBe(4)
    expect(etapeDe({ phase: 3 })).toBe(4)
    expect(atteinteDe({ phase: 0, atteinte: 1 })).toBe(3)
    expect(atteinteDe({ phase: 1 })).toBe(3)
  })

  it('lit tel quel un brouillon du nouveau parcours', () => {
    expect(etapeDe({ phase: 2, parcours: 5 })).toBe(2)
    expect(atteinteDe({ phase: 1, atteinte: 3, parcours: 5 })).toBe(3)
  })

  it('accepte un brouillon vide ou un numéro hors bornes', () => {
    expect(etapeDe(undefined)).toBe(0)
    expect(atteinteDe({})).toBe(0)
    expect(etapeDe({ phase: 9, parcours: 5 })).toBe(4)
    expect(etapeDe({ phase: 7 })).toBe(0)
  })

  it('enregistre avec le numéro du parcours actuel', () => {
    expect(avecEtape({ phase: 3, atteinte: 3 }, 1)).toMatchObject({ phase: 1, atteinte: 4, parcours: 5 })
    expect(avecEtape({ parcours: 5, atteinte: 1 }, 2)).toMatchObject({ phase: 2, atteinte: 2 })
  })

  it('normalise une seule fois', () => {
    const n = normaliser({ phase: 1, atteinte: 2, x: 1 })
    expect(n).toMatchObject({ phase: 3, atteinte: 4, parcours: 5, x: 1 })
    expect(normaliser(n)).toBe(n)
  })
})
