import { describe, expect, it } from 'vitest'
import { aDocumenter, sessionEnCours, sessionsARediger, sessionsAVenir } from './planningFormateur.js'

const JOUR = '2026-09-30'
const s = (id, statut, fin) => ({ id, statut, fin })
const SESSIONS = [
  s('redige', 'a_rediger', '2026-08-21'),
  s('passee', 'en_cours', '2026-09-11'),   // planning pas a jour : la date fait foi
  s('bientot', 'a_venir', '2026-10-09'),
  s('close', 'termine', '2026-09-04'),
]

describe('planning du formateur', () => {
  it('une session passee est a documenter, meme si le planning la dit en cours', () => {
    expect(sessionsARediger(SESSIONS, JOUR).map(x => x.id)).toEqual(['redige', 'passee'])
  })

  it('les sessions a venir excluent celles deja passees', () => {
    expect(sessionsAVenir(SESSIONS, JOUR).map(x => x.id)).toEqual(['bientot'])
  })

  it('une session commencee se continue, elle ne se recommence pas', () => {
    const saisi = { textes: { bilan: 'x' } }
    const brouillons = [{ id: 'passee', termine: false, ...saisi }, { id: 'manuel-1', termine: false, ...saisi }]
    const { aContinuer, aCommencer } = aDocumenter(SESSIONS, brouillons, JOUR)
    expect(aContinuer.map(b => b.id)).toEqual(['passee', 'manuel-1'])
    expect(aCommencer.map(x => x.id)).toEqual(['redige'])
  })

  it('un compte rendu termine sort des deux listes', () => {
    const { aContinuer, aCommencer } = aDocumenter(SESSIONS, [{ id: 'redige', termine: true }], JOUR)
    expect(aContinuer).toEqual([])
    expect(aCommencer.map(x => x.id)).toEqual(['passee'])
  })
})

describe('session en cours', () => {
  const s = { debut: '2026-11-24', fin: '2026-11-26', statut: 'a_venir' }
  it('est en cours entre ses dates, quel que soit le statut du compte rendu', () => {
    expect(sessionEnCours(s, '2026-11-24')).toBe(true)
    expect(sessionEnCours(s, '2026-11-25')).toBe(true)
    expect(sessionEnCours(s, '2026-11-26')).toBe(true)
  })
  it("n'est pas en cours avant ou apres ses dates", () => {
    expect(sessionEnCours(s, '2026-11-23')).toBe(false)
    expect(sessionEnCours(s, '2026-11-27')).toBe(false)
  })
  it('reste en cours si le planning le dit', () => {
    expect(sessionEnCours({ ...s, statut: 'en_cours' }, '2026-11-01')).toBe(true)
  })
})
