import { describe, expect, it } from 'vitest'
import {
  actionPrincipale, blocsDuJour, journeesDe, libelleJour, resumeBlocs, resumeJournees, resumeObjectifs,
} from './pageCompteRendu'
import { statutEtapes } from './statutEtapes'

const SESSION = { debut: '2026-11-23', fin: '2026-11-27' }
const jourComplet = { thematiques: ['a'], forts: ['b'], ameliorations: ['c'] }
const photo = { 'jour-1': [{ id: 1 }] }

describe('journees de la page du compte rendu', () => {
  it('libelle un jour avec sa date, sans date lisible le numero seul', () => {
    expect(libelleJour(2, '2026-11-24')).toBe('Jour 2 · mardi 24/11')
    expect(libelleJour(3, null)).toBe('Jour 3')
  })
  it('compte les quatre blocs d un jour, lignes vides ignorees', () => {
    const b = { jours: { 1: { thematiques: ['  '], forts: ['ok'] } }, photos: photo }
    expect(blocsDuJour(b, 1).map(x => x.fait)).toEqual([false, true, false, true])
  })
  it('donne fait, en cours, a faire et le premier jour non termine comme courant', () => {
    const b = { jours: { 1: jourComplet, 2: { forts: ['x'] } }, photos: photo }
    const jours = journeesDe(b, SESSION)
    expect(jours.map(j => j.statut)).toEqual(['fait', 'en-cours', 'a-faire', 'a-faire', 'a-faire'])
    expect(jours.filter(j => j.courant).map(j => j.n)).toEqual([2])
    expect(jours[0].libelle).toBe('Jour 1 · lundi 23/11')
    expect(resumeJournees(jours)).toBe('1 journée sur 5 terminée')
    expect(resumeBlocs(jours[1])).toBe('1 bloc terminé sur 4')
  })
  it('n a aucun jour courant quand tout est termine', () => {
    const b = { jours: { 1: jourComplet }, photos: photo }
    expect(journeesDe(b, { debut: '2026-11-23', fin: '2026-11-23' }).some(j => j.courant)).toBe(false)
  })
  it('resume les objectifs saisis', () => {
    expect(resumeObjectifs({ objectifs: [{ texte: 'a' }, { texte: ' ' }, { texte: 'b' }] })).toBe('2 objectifs pédagogiques')
    expect(resumeObjectifs({})).toBeNull()
  })
})

describe('bouton principal', () => {
  const etapes = (b, faites) => statutEtapes(b, { remplie: c => faites.includes(c) })
  it('Commencer tant que rien n est enregistre', () => {
    expect(actionPrincipale({ etapes: etapes({}, []), commence: false })).toEqual({ libelle: 'Commencer', etape: 1 })
  })
  it('Voir le rapport quand le compte rendu est termine', () => {
    expect(actionPrincipale({ etapes: etapes({ termine: true }, []), termine: true, commence: true }))
      .toEqual({ libelle: 'Voir le rapport', etape: 5 })
  })
  it('Continuer : jour N aux journees', () => {
    const b = { parcours: 5, phase: 2, atteinte: 2 }
    const jours = [{ n: 1, courant: false }, { n: 2, courant: true }]
    expect(actionPrincipale({ etapes: etapes(b, ['session', 'objectifs']), jours, commence: true }))
      .toEqual({ libelle: 'Continuer : jour 2', etape: 3, jour: 2 })
  })
  it('Continuer : l etape a reprendre ailleurs', () => {
    const b = { parcours: 5, phase: 1, atteinte: 1 }
    expect(actionPrincipale({ etapes: etapes(b, ['session']), commence: true }))
      .toEqual({ libelle: 'Continuer : les objectifs', etape: 2 })
  })
})
