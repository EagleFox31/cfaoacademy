import { describe, expect, it } from 'vitest'
import {
  FILTRES_CR_VIDES, filtrerComptesRendus, formateursDesComptesRendus, sessionCommeCompteRendu,
} from './filtresComptesRendus'

const A = { id: 'a', code: 'TSH01', session: 'Hybride Énergie', debut: '2026-10-28', fin: '2026-11-02', formateurs: ['Paul D.'] }
const B = { id: 'b', code: 'CERT02', session: 'Certification moteur', debut: '2026-12-01', fin: '2026-12-03', formateurs: ['Awa K.', 'Paul D.'] }
const C = { id: 'c', code: 'X', session: 'Sans date', formateurs: [] }
const ids = (f) => filtrerComptesRendus([A, B, C], { ...FILTRES_CR_VIDES, ...f }).map(b => b.id)

describe('filtrerComptesRendus', () => {
  it('sans filtre, tout passe', () => expect(ids({})).toEqual(['a', 'b', 'c']))
  it('recherche sans accent ni casse, sur le code ou l\'intitule', () => {
    expect(ids({ q: 'energie' })).toEqual(['a'])
    expect(ids({ q: 'cert02' })).toEqual(['b'])
    expect(ids({ q: '  MOTEUR ' })).toEqual(['b'])
  })
  it('le mois couvre une session a cheval sur deux mois', () => {
    expect(ids({ mois: '2026-10' })).toEqual(['a'])
    expect(ids({ mois: '2026-11' })).toEqual(['a'])
    expect(ids({ mois: '2026-12' })).toEqual(['b'])
    expect(ids({ mois: '2027-01' })).toEqual([])
  })
  it('le formateur, combine aux autres filtres', () => {
    expect(ids({ formateur: 'Paul D.' })).toEqual(['a', 'b'])
    expect(ids({ formateur: 'Awa K.' })).toEqual(['b'])
    expect(ids({ formateur: 'Paul D.', mois: '2026-10' })).toEqual(['a'])
  })
})

describe('formateursDesComptesRendus', () => {
  it('distincts et tries', () => {
    expect(formateursDesComptesRendus([A, B, C, {}])).toEqual(['Awa K.', 'Paul D.'])
    expect(formateursDesComptesRendus(null)).toEqual([])
  })
})

describe('sessions du planning (formateurs en objets { nom })', () => {
  const S = { id: 's', codeSession: 'TSH02', moduleFormation: 'Diagnostic', debut: '2026-11-03',
    fin: '2026-11-04', formateurs: [{ nom: 'Awa K.' }, { nom: ' Léa M. ' }, {}] }
  it("la session prend la forme d'un compte rendu, noms en clair", () => {
    expect(sessionCommeCompteRendu(S)).toEqual({ code: 'TSH02', session: 'Diagnostic',
      debut: '2026-11-03', fin: '2026-11-04', formateurs: ['Awa K.', 'Léa M.'] })
    expect(sessionCommeCompteRendu({ codeFormation: 'F1', formateur: 'Paul D.' }).formateurs).toEqual(['Paul D.'])
  })
  it('liste et filtre admettent aussi des objets', () => {
    const brut = { id: 'o', formateurs: [{ nom: 'Léa M.' }] }
    expect(formateursDesComptesRendus([A, brut])).toEqual(['Léa M.', 'Paul D.'])
    expect(filtrerComptesRendus([A, brut], { formateur: 'Léa M.' }).map(b => b.id)).toEqual(['o'])
    expect(filtrerComptesRendus([sessionCommeCompteRendu(S)], { formateur: 'Awa K.' })).toHaveLength(1)
  })
})
