import { describe, it, expect } from 'vitest'
import { horsAttendu, RUBRIQUES, THEMATIQUES_ATTENDUES } from './EditeurJournee.jsx'

describe('thématiques attendues (D6)', () => {
  it('4 et 5 thématiques : pas de message', () => {
    expect(horsAttendu(4, THEMATIQUES_ATTENDUES)).toBeNull()
    expect(horsAttendu(5, THEMATIQUES_ATTENDUES)).toBeNull()
  })
  it('case vide : pas de message, rien n’est encore saisi', () => {
    expect(horsAttendu(0, THEMATIQUES_ATTENDUES)).toBeNull()
  })
  it('moins de 4 : message qui invite à compléter', () => {
    expect(horsAttendu(3, THEMATIQUES_ATTENDUES)).toMatch(/4 à 5 thématiques.*ajoutez-en une/)
    expect(horsAttendu(1, THEMATIQUES_ATTENDUES)).toMatch(/ajoutez-en quelques-unes/)
  })
  it('plus de 5 : message qui invite à regrouper', () => {
    expect(horsAttendu(7, THEMATIQUES_ATTENDUES)).toMatch(/regroupez/)
  })
  it('seules les thématiques ont un attendu', () => {
    expect(RUBRIQUES.find(r => r.cle === 'thematiques').attendu).toBe(THEMATIQUES_ATTENDUES)
    expect(RUBRIQUES.filter(r => r.attendu)).toHaveLength(1)
    expect(horsAttendu(9, undefined)).toBeNull()
  })
})
