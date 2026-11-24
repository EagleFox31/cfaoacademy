import { describe, expect, it } from 'vitest'
import { alignerSurAppel, libelleAssiduite, libelleAssiduiteRapport, presentSaufAppel } from './assiduite'

const a = (jours, presences, retards = 0) => ({ jours, presences, retards, absences: jours - presences, excusees: 0 })

describe('libelleAssiduite', () => {
  it('rend « présences / jours j », avec les retards accordés', () => {
    expect(libelleAssiduite(a(5, 4))).toBe('4 / 5 j')
    expect(libelleAssiduite(a(5, 4, 1))).toBe('4 / 5 j dont 1 retard')
    expect(libelleAssiduite(a(5, 5, 2))).toBe('5 / 5 j dont 2 retards')
  })

  it('ne dit rien sans jour relevé', () => {
    expect(libelleAssiduite(null)).toBeNull()
    expect(libelleAssiduite(undefined)).toBeNull()
    expect(libelleAssiduite(a(0, 0))).toBeNull()
  })
})

describe('libelleAssiduiteRapport', () => {
  it('écrit « jours » en toutes lettres, au singulier pour un jour', () => {
    expect(libelleAssiduiteRapport(a(5, 4))).toBe('4 / 5 jours')
    expect(libelleAssiduiteRapport(a(1, 1))).toBe('1 / 1 jour')
    expect(libelleAssiduiteRapport(a(3, 3, 1))).toBe('3 / 3 jours, dont 1 retard')
    expect(libelleAssiduiteRapport(a(3, 3, 2))).toBe('3 / 3 jours, dont 2 retards')
  })

  it('ne dit rien sans jour relevé', () => {
    expect(libelleAssiduiteRapport(null)).toBeNull()
    expect(libelleAssiduiteRapport(a(0, 0))).toBeNull()
  })
})

describe('presentSaufAppel', () => {
  it("suit l'appel quand il a relevé le stagiaire, sinon présent", () => {
    expect(presentSaufAppel({ assiduite: a(3, 0) })).toBe(false)
    expect(presentSaufAppel({ assiduite: a(3, 1) })).toBe(true)
    expect(presentSaufAppel({ present: false })).toBe(true)
  })
})

describe('alignerSurAppel', () => {
  const m = (x, maj) => ({ ...x, maj })
  const session = [
    { id: '1', nom: 'Kone', prenom: 'Awa', assiduite: m(a(2, 0), 't2') },
    { id: '2', nom: 'Zola', prenom: 'Éric', assiduite: m(a(2, 2), 't2') },
    { id: '3', nom: 'Mba', prenom: 'Léa', assiduite: null },
  ]

  it("impose la présence et l'assiduité des stagiaires relevés", () => {
    const b = { sessionId: '9', participants: [
      { id: '1', present: true }, { id: '2', present: false }, { id: '3', present: false },
    ] }
    const r = alignerSurAppel(b, session)
    expect(r).not.toBe(b)
    expect(r.participants[0]).toEqual({ id: '1', present: false, assiduite: m(a(2, 0), 't2') })
    expect(r.participants[1]).toEqual({ id: '2', present: true, assiduite: m(a(2, 2), 't2') })
    expect(r.participants[2]).toBe(b.participants[2])
    expect(r.sessionId).toBe('9')
  })

  it('reprend un appel corrigé depuis (marqueur plus récent), à nombre de jours égal', () => {
    const b = { participants: [{ id: '2', present: true, assiduite: m(a(2, 1, 1), 't1') }] }
    expect(alignerSurAppel(b, session).participants[0].assiduite).toEqual(m(a(2, 2), 't2'))
    const sans = { participants: [{ id: '2', present: true, assiduite: a(2, 1, 1) }] }
    expect(alignerSurAppel(sans, session).participants[0].assiduite).toEqual(m(a(2, 2), 't2'))
  })

  it("garde l'assiduité du brouillon quand la liste est plus ancienne, et la case qui va avec", () => {
    const b = { participants: [{ id: '1', present: true, assiduite: m(a(3, 1), 't3') }] }
    expect(alignerSurAppel(b, session)).toBe(b)
    const decale = { participants: [{ id: '1', present: false, assiduite: m(a(3, 1), 't3') }] }
    expect(alignerSurAppel(decale, session).participants[0])
      .toEqual({ id: '1', present: true, assiduite: m(a(3, 1), 't3') })
  })

  it("ne retire jamais l'assiduité, même si la liste ne relève pas le stagiaire", () => {
    const b = { participants: [
      { id: '3', present: false, assiduite: m(a(1, 0), 't1') },
      { id: 'ajout-1', present: true },
    ] }
    expect(alignerSurAppel(b, session)).toBe(b)
  })

  it("retrouve par le nom un stagiaire dont l'identifiant diffère, comme le serveur", () => {
    const b = { participants: [{ id: 's7', nom: 'ZOLA', prenom: 'eric', present: false }] }
    expect(alignerSurAppel(b, session).participants[0]).toMatchObject({ id: 's7', present: true })
    const homonymes = [...session, { id: '4', nom: 'Zola', prenom: 'Eric', assiduite: m(a(1, 1), 't2') }]
    expect(alignerSurAppel(b, homonymes)).toBe(b)
  })

  it('rend le même objet quand rien ne change, et se rejoue sans effet', () => {
    const b = { participants: [{ id: '1', present: true }, { id: '3', present: true }] }
    const une = alignerSurAppel(b, session)
    expect(alignerSurAppel(une, session)).toBe(une)
    const intact = { participants: [{ id: '3', present: false }] }
    expect(alignerSurAppel(intact, session)).toBe(intact)
  })

  it('accepte des identifiants numériques et une session absente', () => {
    const b = { participants: [{ id: 1, present: true }] }
    expect(alignerSurAppel(b, session).participants[0].present).toBe(false)
    expect(alignerSurAppel(b, null)).toBe(b)
    const sans = { sessionId: 'x' }
    expect(alignerSurAppel(sans, session)).toBe(sans)
  })
})
