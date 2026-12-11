import { describe, expect, it } from 'vitest'
import { resumeAccueil, venuDe } from './accueilModule'
import { versListeDepuisAccueil } from './adressesModule'

const l = (statut, modifieLe = '', termineLe = '') => ({ statut, modifieLe, termineLe })

describe('accueil du module : nombres', () => {
  it('compte comme les onglets de la liste', () => {
    const r = resumeAccueil([l('a_rediger'), l('a_rediger'), l('en_cours', '2026-12-01'), l('termine', '2026-11-01', '2026-11-02')])
    expect(r).toMatchObject({ aRediger: 2, enCours: 1, termines: 1 })
  })
  it('retient le dernier modifie et le dernier termine', () => {
    const r = resumeAccueil([
      l('en_cours', '2026-12-01T10:00'), l('en_cours', '2026-12-05T08:00'),
      l('termine', '2026-12-09', '2026-11-20'), l('termine', '2026-11-01', '2026-11-28'),
    ])
    expect(r.dernierEnCours).toBe('2026-12-05T08:00')
    expect(r.dernierTermine).toBe('2026-11-28')
  })
  it('sans ligne : zeros et dates vides', () => {
    expect(resumeAccueil()).toEqual({ aRediger: 0, enCours: 0, termines: 0, dernierEnCours: '', dernierTermine: '' })
  })
})

describe('venuDe', () => {
  const maintenant = new Date('2026-12-10T12:00:00').getTime()
  it.each([
    ['2026-12-10T08:00:00', "aujourd'hui"], ['2026-12-09T08:00:00', 'hier'],
    ['2026-12-05T08:00:00', 'il y a 5 jours'], ['2026-11-10T08:00:00', 'il y a 4 semaines'],
  ])('%s → %s', (iso, attendu) => expect(venuDe(iso, maintenant)).toBe(attendu))
})

describe('anciens favoris de la liste', () => {
  it('un parametre de liste mene a la liste, parametres gardes', () => {
    expect(versListeDepuisAccueil('?onglet=termines&q=abc')).toBe('/comptes-rendus?onglet=termines&q=abc')
    expect(versListeDepuisAccueil('?tri=session')).toBe('/comptes-rendus?tri=session')
  })
  it('sans parametre de liste, l accueil reste servi', () => {
    expect(versListeDepuisAccueil('')).toBeNull()
    expect(versListeDepuisAccueil('?autre=1')).toBeNull()
  })
})
