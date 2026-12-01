import { describe, expect, it } from 'vitest'
import { champsChanges, formulaireDe, messageEchec, nbJours, texteCorrection } from './sessionsAdmin'
import { corrigeSessions } from './roles'

const session = {
  formation: '', libelleFichier: 'Freinage', lieu: 'Douala', paysHote: 'Cameroun', debut: '2026-02-02', fin: '2026-02-04',
}
const tout = { entete: true, dates: true }

describe('formulaireDe', () => {
  it('reprend les champs corrigeables de la fiche', () => {
    expect(formulaireDe(session)).toEqual({
      formation: '', libelle: 'Freinage', lieu: 'Douala', pays: 'Cameroun', debut: '2026-02-02', fin: '2026-02-04',
    })
  })
  it('tolère une fiche absente', () => {
    expect(formulaireDe(null).lieu).toBe('')
  })
})

describe('champsChanges', () => {
  const avant = formulaireDe(session)
  it('ne garde que les champs changés', () => {
    expect(champsChanges(avant, { ...avant, lieu: 'Yaoundé' }, tout)).toEqual({ lieu: 'Yaoundé' })
    expect(champsChanges(avant, avant, tout)).toEqual({})
  })
  it('ignore les dates figées', () => {
    const apres = { ...avant, debut: '2026-02-03', lieu: 'Kribi' }
    expect(champsChanges(avant, apres, { entete: true, dates: false })).toEqual({ lieu: 'Kribi' })
  })
  it('ignore l’en-tête figé (session du planning)', () => {
    expect(champsChanges(avant, { ...avant, lieu: 'Kribi' }, { entete: false, dates: false })).toEqual({})
  })
  it('n’envoie pas le libellé quand une formation est choisie', () => {
    const apres = { ...avant, formation: 'F01', libelle: 'Autre' }
    expect(champsChanges(avant, apres, tout)).toEqual({ formation: 'F01' })
  })
})

describe('nbJours', () => {
  it('compte les jours inclus', () => {
    expect(nbJours('2026-02-02', '2026-02-02')).toBe(1)
    expect(nbJours('2026-02-02', '2026-02-06')).toBe(5)
  })
  it('vaut 0 si la fin précède le début ou si une date manque', () => {
    expect(nbJours('2026-02-05', '2026-02-02')).toBe(0)
    expect(nbJours('', '2026-02-02')).toBe(0)
  })
})

describe('texteCorrection', () => {
  it('décrit chaque changement', () => {
    const t = texteCorrection({
      le: '', auteur: 'adm', auteurNom: 'Admin DEV1',
      changements: [
        { champ: 'lieu', avant: 'Douala', apres: 'Yaoundé' },
        { champ: 'stagiaire', avant: '', apres: 'DUPONT Alice' },
        { champ: 'animateur', avant: 'Paul', apres: '' },
        { champ: 'externe', avant: false, apres: true },
      ],
    })
    expect(t).toBe('Admin DEV1 · lieu : Douala → Yaoundé ; stagiaire : + DUPONT Alice ; animateur : − Paul ; externe : non → oui')
  })
  it('se rabat sur l’identifiant sans nom', () => {
    expect(texteCorrection({ auteur: 'adm', changements: [] })).toBe('adm')
  })
})

describe('messageEchec', () => {
  it('traduit le refus, l’absence et reprend le message du service', () => {
    expect(messageEchec({ status: 403 })).toBe('Accès refusé.')
    expect(messageEchec({ status: 404 })).toMatch(/rouvrez-la/)
    expect(messageEchec({ status: 409, message: 'ce stagiaire est déjà inscrit' }))
      .toBe('Échec : ce stagiaire est déjà inscrit')
    expect(messageEchec(null)).toBe('Échec : erreur inconnue')
  })
})

describe('corrigeSessions', () => {
  it('réservé à l’administrateur du référentiel', () => {
    expect(corrigeSessions({ roles: ['admin_referentiel'] })).toBe(true)
    expect(corrigeSessions({ roles: ['superadmin'] })).toBe(false)
    expect(corrigeSessions({ roles: ['formateur'] })).toBe(false)
  })
})
