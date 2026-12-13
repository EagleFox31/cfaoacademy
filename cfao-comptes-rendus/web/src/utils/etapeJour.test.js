import { describe, expect, it } from 'vitest'
import { lignesDuTexte, lignesRetenues, texteDesLignes, textesVides } from './etapeJour'
import { jourAccessible, jourParDefautDe, libelleCourtJour, titreJour } from './pageCompteRendu'

describe('page d’un jour : textes', () => {
  it('une ligne par puce, aller-retour sans perte (lignes vides comprises)', () => {
    expect(lignesDuTexte('A\r\nB\n\n')).toEqual(['A', 'B', '', ''])
    expect(texteDesLignes(['A', 'B', ''])).toBe('A\nB\n')
    expect(texteDesLignes(undefined)).toBe('')
    expect(lignesRetenues(['A', ' ', '', 'B'])).toBe(2)
    expect(lignesRetenues(null)).toBe(0)
  })
  it('textesVides : aucune rubrique remplie', () => {
    expect(textesVides(undefined)).toBe(true)
    expect(textesVides({ thematiques: ['', ' '] })).toBe(true)
    expect(textesVides({ forts: ['Engagés'] })).toBe(false)
  })
})

describe('page d’un jour : accès et jour par défaut', () => {
  const J = (n, date, statut = 'a-faire', courant = false) => ({ n, date, statut, courant })
  it('étape 3 atteinte : tout jour s’ouvre ; sinon un jour commencé du référentiel seulement', () => {
    const j = J(2, '2026-11-24')
    expect(jourAccessible(j, { etapeDisponible: true })).toBe(true)
    expect(jourAccessible(j, { referentiel: true, aujourdhui: '2026-11-24' })).toBe(true)
    expect(jourAccessible(j, { referentiel: true, aujourdhui: '2026-11-23' })).toBe(false)
    expect(jourAccessible(j, { referentiel: false, aujourdhui: '2026-11-30' })).toBe(false)
    expect(jourAccessible(J(1, null), { referentiel: true, aujourdhui: '2026-11-30' })).toBe(false)
  })
  it('jour par défaut : le courant s’il s’ouvre, sinon le dernier ouvert, sinon aucun', () => {
    const jours = [J(1, 'a', 'fait'), J(2, 'b', 'a-faire', true), J(3, 'c')]
    expect(jourParDefautDe(jours)).toBe(2)
    expect(jourParDefautDe(jours, j => j.n === 1)).toBe(1)
    expect(jourParDefautDe(jours, () => false)).toBeNull()
    expect(jourParDefautDe([J(1, 'a', 'fait'), J(2, 'b', 'fait')])).toBe(2)
    expect(jourParDefautDe([])).toBeNull()
  })
  it('titres : « Jour 2 sur 5 · mardi 24/11 », sommaire « Jour 2 · 24/11 »', () => {
    expect(titreJour(2, 5, '2026-11-24')).toBe('Jour 2 sur 5 · mardi 24/11')
    expect(titreJour(2, 5, null)).toBe('Jour 2 sur 5')
    expect(libelleCourtJour(2, '2026-11-24')).toEqual({ court: 'Jour 2 · 24/11', jourSemaine: 'mardi' })
    expect(libelleCourtJour(2, null)).toEqual({ court: 'Jour 2', jourSemaine: '' })
  })
})
