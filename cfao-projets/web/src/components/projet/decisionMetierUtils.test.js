import { describe, expect, it } from 'vitest'
import { actionPermise, identifiantRequete, revisionValide } from './decisionMetierUtils'

describe('décisions métier par révision', () => {
  const revision = 'a'.repeat(40)
  const cible = { revision, revisionCatalogue: revision, aJour: true }
  it('autorise une approbation seulement pour le catalogue frais', () => {
    expect(actionPermise(cible)).toBe('approuvee')
    expect(actionPermise({ ...cible, aJour: false })).toBeNull()
    expect(actionPermise({ ...cible, revision: 'b'.repeat(40) })).toBeNull()
    expect(revisionValide('abcd')).toBe(false)
  })
  it('permet une révocation historique même si le catalogue est périmé', () => {
    expect(actionPermise({ ...cible, aJour: false, revision: 'b'.repeat(40), derniere: { decision: 'approuvee' } })).toBe('revoquee')
    expect(actionPermise({ ...cible, derniere: { decision: 'revoquee' } })).toBe('approuvee')
  })
  it('produit un UUID v4 même sans randomUUID', () => {
    expect(identifiantRequete({ getRandomValues: o => o.fill(255) })).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff')
  })
})
