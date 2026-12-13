import { describe, it, expect } from 'vitest'
import { empreinte, etatTexte } from './empreintes'

const avant = empreinte({ taux: 95 })
const apres = empreinte({ taux: 83 })

describe('empreintes des textes rediges', () => {
  it('depend des chiffres, pas de l’instant', () => {
    expect(empreinte({ taux: 95 })).toBe(avant)
    expect(apres).not.toBe(avant)
  })

  it('distingue texte a jour, a reecrire, retouche et inconnu', () => {
    const b = {
      textes: { a: 'Acquisition 95 %', r: 'Acquisition 95 %, bien', x: 'libre' },
      empreintes: {
        a: { chiffres: avant, texte: 'Acquisition 95 %' },
        r: { chiffres: avant, texte: 'Acquisition 95 %' },
      },
    }
    expect(etatTexte(b, 'a', avant)).toBe('a-jour')
    expect(etatTexte(b, 'a', apres)).toBe('a-reecrire')
    expect(etatTexte(b, 'r', apres)).toBe('perime')
    expect(etatTexte(b, 'x', apres)).toBe('inconnu')
  })
})
