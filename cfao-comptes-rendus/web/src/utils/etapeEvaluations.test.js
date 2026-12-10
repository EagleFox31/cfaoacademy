import { describe, expect, it } from 'vitest'
import {
  badgeCompte, chiffresNotes, etatAvis, etatNotes, etatQuestionnaire, initialesDe,
  notesEntamees, stagiaireParDefaut,
} from './etapeEvaluations'
import { CRITERES_FORMATION } from './satisfactionCfao'

const formation = (mention = 'satisfaisant') =>
  Object.fromEntries(CRITERES_FORMATION.map(c => [c.cle, mention]))

describe('étape 4 : badges', () => {
  it('0 → Pas commencé, n/N → « n sur N », N/N → Terminé', () => {
    expect(badgeCompte(0, 4)).toEqual({ statut: 'a_rediger', libelle: 'Pas commencé' })
    expect(badgeCompte(0, 4, true)).toEqual({ statut: 'en_cours', libelle: '0 sur 4' })
    expect(badgeCompte(2, 4)).toEqual({ statut: 'en_cours', libelle: '2 sur 4' })
    expect(badgeCompte(4, 4)).toEqual({ statut: 'termine', libelle: 'Terminé' })
    expect(badgeCompte(0, 0)).toEqual({ statut: 'a_rediger', libelle: 'Pas commencé' })
  })
})

describe('étape 4 : notes', () => {
  const b = { participants: [
    { id: 1, entreeBrut: '12' }, { id: 2 }, { id: 3, present: false, sortieTheoBrut: '20' },
  ] }
  it('notes entamées : présents seulement, tests ou modules', () => {
    expect(notesEntamees(b)).toBe(true)
    expect(notesEntamees({ participants: [{ id: 3, present: false, entreeBrut: '1' }] })).toBe(false)
    expect(notesEntamees({ participants: [{ id: 1, notesModules: { m1: '80' } }] }, true)).toBe(true)
    expect(notesEntamees({ participants: [{ id: 1, notesModules: { m1: ' ' } }] }, true)).toBe(false)
  })
  it('état : badge depuis la synthèse, saisie partielle = commencé', () => {
    expect(etatNotes(b, { saisis: 0, effectif: 2 }).badge.libelle).toBe('0 sur 2')
    expect(etatNotes({}, { saisis: 2, effectif: 2, complet: true })).toMatchObject({
      complet: true, badge: { statut: 'termine' },
    })
  })
  it('chiffres de synthèse : validés au seuil, sans rang', () => {
    expect(chiffresNotes({ saisis: 3, effectif: 4, scoreFinal: 71.5, enRetrait: 1 }))
      .toEqual({ notes: '3/4', moyenne: 71.5, valides: '2 sur 3' })
    expect(chiffresNotes({ saisis: 2, effectif: 2, scoreFinal: 80, reussis: 2, enRetrait: 0 }, true).valides)
      .toBe('2 sur 2')
    expect(chiffresNotes(undefined)).toEqual({ notes: '0/0', moyenne: null, valides: '0 sur 0' })
  })
})

describe('étape 4 : avis', () => {
  it('questionnaire saisi = les 7 critères formation ; l’accueil est facultatif', () => {
    expect(etatQuestionnaire(undefined)).toBe('vide')
    expect(etatQuestionnaire({ aeroport: 'moyen' })).toBe('entame')
    expect(etatQuestionnaire({ themes: 'moyen' })).toBe('entame')
    expect(etatQuestionnaire(formation())).toBe('saisi')
  })
  it('état du bloc : présents seulement, satisfaction du groupe', () => {
    const b = {
      participants: [{ id: 1 }, { id: 2 }, { id: 3, present: false }],
      satisfaction: { 1: { ...formation(), aeroport: 'tres_satisfaisant' }, 2: { themes: 'moyen' }, 3: formation('insatisfaisant') },
    }
    const e = etatAvis(b)
    expect(e).toMatchObject({ saisis: 1, effectif: 2, complet: false, badge: { libelle: '1 sur 2' }, accueil: 100 })
    // (75 × 7 / 7 + 50) / 2 — l'absent n'entre pas
    expect(e.formation).toBe(62.5)
    expect(etatAvis({ participants: [{ id: 1 }], satisfaction: { 1: formation() } }))
      .toMatchObject({ complet: true, badge: { statut: 'termine' }, accueil: null })
    expect(etatAvis({ participants: [{ id: 1 }] }).badge.statut).toBe('a_rediger')
  })
  it('stagiaire par défaut : le premier non saisi, sinon le premier', () => {
    const P = [{ id: 1 }, { id: 2 }]
    expect(stagiaireParDefaut({ participants: P, satisfaction: { 1: formation() } })).toBe(2)
    expect(stagiaireParDefaut({ participants: P, satisfaction: { 1: formation(), 2: formation() } })).toBe(1)
    expect(stagiaireParDefaut({ participants: [] })).toBeNull()
  })
  it('initiales', () => {
    expect(initialesDe({ prenom: 'awa', nom: 'Diallo' })).toBe('AD')
    expect(initialesDe({})).toBe('?')
  })
})

describe('étape 4 : formats du tableau des notes', () => {
  it('progrès, moyennes au barème, note finale, pied', async () => {
    const m = await import('./etapeEvaluations')
    expect(m.progresEnPoints(12.4)).toBe('+12 pts')
    expect(m.progresEnPoints(-3.2)).toBe('−3 pts')
    expect(m.progresEnPoints(0)).toBe('+0 pts')
    expect(m.progresEnPoints(null)).toBe('—')
    expect(m.moyenneAuBareme(50, 30)).toBe('15')
    expect(m.moyenneAuBareme(71.67, 30)).toBe('21,5')
    expect(m.moyenneAuBareme(null, 30)).toBe('—')
    expect(m.noteFinale(71.6)).toBe('72 %')
    expect(m.noteFinale(null)).toBe('—')
    expect(m.piedValides(1, 1)).toBe('1 validé sur 1 noté')
    expect(m.piedValides(2, 3)).toBe('2 validés sur 3 notés')
    expect(m.piedValides(0, 0)).toBe('Aucun stagiaire noté')
  })
  it('état d’une ligne : validé, non validé, en attente (ce qui manque), vide', async () => {
    const { etatLigneNote } = await import('./etapeEvaluations')
    expect(etatLigneNote({}, { scoreFinal: 80, valide: true })).toMatchObject({ libelle: 'Validé', ton: 'ok' })
    expect(etatLigneNote({}, { scoreFinal: 50, valide: false })).toMatchObject({ libelle: 'Non validé', ton: 'ko' })
    expect(etatLigneNote({ entreeBrut: '12' }, { scoreFinal: null }))
      .toEqual({ libelle: 'En attente', ton: 'attente', manque: ['la sortie théorie', 'la pratique'] })
    expect(etatLigneNote({ sortieTheoBrut: '20' }, { scoreFinal: null }).manque).toEqual(['la pratique'])
    expect(etatLigneNote({}, { scoreFinal: null })).toEqual({ libelle: '', ton: null, manque: [] })
  })
})
