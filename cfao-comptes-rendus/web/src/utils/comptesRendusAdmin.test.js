import { describe, expect, it } from 'vitest'
import { filtrer, texteSession, texteVerrou } from './comptesRendusAdmin'

const CR = [
  { ident: 'a', session: { numero: 'S-2601', libelle: 'Diagnostic moteur' }, auteur: 'Marie Fictive', formateurs: ['Marie Fictive', 'Paul Autre'] },
  { ident: 'b', session: { numero: 'S-2603', libelle: 'Hybride' }, auteur: 'Hélène Été', formateurs: [] },
]

describe('comptes rendus partagés (administration)', () => {
  it('le verrou libre se dit « Libre »', () => {
    expect(texteVerrou({ libre: true })).toBe('Libre')
    expect(texteVerrou(undefined)).toBe('Libre')
  })
  it('le verrou pris nomme son détenteur et l’heure', () => {
    const t = texteVerrou({ libre: false, detenteurNom: 'Marie Fictive', prisLe: '2026-12-01T13:05:00Z' })
    expect(t).toMatch(/^Marie Fictive, depuis \d{2}\/12\/2026/)
    expect(texteVerrou({ libre: false, prisLe: 'n’importe quoi' })).toBe('Un formateur')
  })
  it('la session : numéro, libellé, dates', () => {
    expect(texteSession({ numero: 'S-2601', libelle: 'Diag', debut: '2026-01-05', fin: '2026-01-09' }))
      .toBe('S-2601 · Diag · 05/01/2026 – 09/01/2026')
    expect(texteSession({ numero: 'S-1', libelle: '' })).toBe('S-1')
  })
  it('le filtre porte sur session, libellé et formateurs, sans accents', () => {
    expect(filtrer(CR, 'paul').map(c => c.ident)).toEqual(['a'])
    expect(filtrer(CR, 'helene').map(c => c.ident)).toEqual(['b'])
    expect(filtrer(CR, 's-260').length).toBe(2)
    expect(filtrer(CR, '  ')).toBe(CR)
  })
})
