import { describe, expect, it } from 'vitest'
import { lieuAvecPays } from '../../utils/sessionsAdmin'

describe('lieuAvecPays', () => {
  it('ajoute le pays absent du lieu', () => {
    expect(lieuAvecPays('Douala', 'Cameroun')).toBe('Douala, Cameroun')
  })
  it('ne répète pas un pays déjà présent', () => {
    expect(lieuAvecPays("Abidjan, Côte d'Ivoire", "Côte d'Ivoire")).toBe("Abidjan, Côte d'Ivoire")
    expect(lieuAvecPays('Abidjan, Côte d’Ivoire', "Cote d'Ivoire")).toBe('Abidjan, Côte d’Ivoire')
    expect(lieuAvecPays('Cameroun', 'Cameroun')).toBe('Cameroun')
  })
  it('ne confond pas deux pays dont l’un contient l’autre', () => {
    expect(lieuAvecPays('Lagos, Nigeria', 'Niger')).toBe('Lagos, Nigeria, Niger')
    expect(lieuAvecPays('Niamey', 'Niger')).toBe('Niamey, Niger')
  })
  it('se contente de ce qui est connu', () => {
    expect(lieuAvecPays('', 'Cameroun')).toBe('Cameroun')
    expect(lieuAvecPays('Douala', null)).toBe('Douala')
  })
})
