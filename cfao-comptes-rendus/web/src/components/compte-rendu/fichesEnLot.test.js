import { describe, expect, it } from 'vitest'
import { lotsDesFiches, nomDeFiche } from './PhaseVerification'

describe('fiches individuelles en lot (D9)', () => {
  it('nomme chaque fiche CODE_NOM_Prénom', () => {
    expect(nomDeFiche('T01', { nom: 'Dupont', prenom: 'Jean' })).toBe('T01_DUPONT_Jean')
    expect(nomDeFiche('', { nom: ' Ndiaye ', prenom: 'Awa' })).toBe('NDIAYE_Awa')
  })

  it('ne garde que les fiches des stagiaires qui ont une diapositive', () => {
    const pages = [
      { cle: 'couverture' },
      { cle: 'fiche-1', participant: { nom: 'Dupont', prenom: 'Jean' } },
      { cle: 'fiche-2', participant: { nom: 'Diallo', prenom: 'Ali' } },
      { cle: 'fiche-3' },
    ]
    const lots = lotsDesFiches(pages, 'T01', p => ({ diapo: p.cle === 'fiche-2' ? 0 : 9, valeurs: { cle: p.cle } }))
    expect(lots).toEqual([{ nom: 'T01_DUPONT_Jean', pages: [{ diapo: 9, valeurs: { cle: 'fiche-1' } }] }])
  })
})
