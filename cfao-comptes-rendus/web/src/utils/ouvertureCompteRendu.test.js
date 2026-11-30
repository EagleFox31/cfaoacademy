import { describe, expect, it } from 'vitest'
import { dejaAffiche } from './ouvertureCompteRendu'

describe('dejaAffiche', () => {
  const copie = { sessionId: 'manuel-1', modifieLe: '2026-11-30T10:00:00Z' }

  it('la copie locale de ce compte rendu est a l’ecran', () => {
    expect(dejaAffiche(copie, 'manuel-1', false)).toBe(true)
  })

  it('un identifiant numerique se compare a sa forme texte', () => {
    expect(dejaAffiche({ sessionId: 7, modifieLe: 'x' }, '7', false)).toBe(true)
  })

  it('une copie ecartee (supprimee ailleurs) ne compte pas', () => {
    expect(dejaAffiche(copie, 'manuel-1', true)).toBe(false)
  })

  it('un autre compte rendu, ou un brouillon vide, ne compte pas', () => {
    expect(dejaAffiche(copie, 'manuel-2', false)).toBe(false)
    expect(dejaAffiche({ sessionId: 'manuel-1' }, 'manuel-1', false)).toBe(false)
    expect(dejaAffiche(undefined, 'manuel-1', false)).toBe(false)
  })
})
