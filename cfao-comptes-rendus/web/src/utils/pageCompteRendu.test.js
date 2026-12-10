import { describe, expect, it } from 'vitest'
import {
  actionPrincipale, journeesDe, libelleJour, resumeBlocs, resumeJournees, resumeObjectifs,
} from './pageCompteRendu'
import { blocsDuJour } from './journees'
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
  it('compte l appel du N-ieme jour d appel, sans appel lu le texte seul', () => {
    const b = { jours: { 1: jourComplet, 2: jourComplet }, photos: { 'jour-1': [{ id: 1 }], 'jour-2': [{ id: 2 }] } }
    const appels = [{ inscrits: 3, renseignes: 3 }, { inscrits: 3, renseignes: 1 }]
    const jours = journeesDe(b, SESSION, appels)
    expect(jours.map(j => j.statut)).toEqual(['fait', 'en-cours', 'a-faire', 'a-faire', 'a-faire'])
    expect(jours[1].appel.libelle).toBe('1 sur 3')
    expect(jours[2].appel).toBeNull()
    expect(resumeBlocs(jours[1])).toBe('4 blocs terminés sur 5')
    expect(journeesDe(b, SESSION, null)[1].statut).toBe('fait')
  })
  it('sans session, compte un jour, comme le rapport', () => {
    expect(journeesDe({}, null).map(j => j.libelle)).toEqual(['Jour 1'])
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
  it('Continuer : les journees, sans promettre un jour precis', () => {
    const b = { parcours: 5, phase: 2, atteinte: 2 }
    expect(actionPrincipale({ etapes: etapes(b, ['session', 'objectifs']), commence: true }))
      .toEqual({ libelle: 'Continuer : les journées', etape: 3 })
  })
  it('Consulter pour qui ne peut pas rediger, a l etape ou il en est', () => {
    const b = { parcours: 5, phase: 1, atteinte: 1 }
    expect(actionPrincipale({ etapes: etapes(b, ['session']), commence: true, auteur: false }))
      .toEqual({ libelle: 'Consulter', etape: 2 })
    expect(actionPrincipale({ etapes: etapes({}, []), commence: false, auteur: false }))
      .toEqual({ libelle: 'Consulter', etape: 1 })
    expect(actionPrincipale({ etapes: etapes({ termine: true }, []), termine: true, auteur: false }))
      .toEqual({ libelle: 'Voir le rapport', etape: 5 })
  })
  it('Continuer : l etape a reprendre ailleurs', () => {
    const b = { parcours: 5, phase: 1, atteinte: 1 }
    expect(actionPrincipale({ etapes: etapes(b, ['session']), commence: true }))
      .toEqual({ libelle: 'Continuer : les objectifs', etape: 2 })
  })
})
