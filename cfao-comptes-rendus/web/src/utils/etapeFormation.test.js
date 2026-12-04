import { describe, expect, it } from 'vitest'
import {
  TYPES, avecPortrait, changementDeType, compteurPortraits, ficheSession, initiales, nomStagiaire,
  nouvellePhoto, typeDe,
} from './etapeFormation'

describe('type du compte rendu', () => {
  it('lit le type du brouillon, formation par defaut', () => {
    expect(typeDe({})).toBe('formation')
    expect(typeDe({ type: 'certification' })).toBe('certification')
  })

  it('dit pour chaque type ce qui change a l etape 4', () => {
    expect(TYPES.map(t => t.libelle)).toEqual(['Formation', 'Certification'])
    TYPES.forEach(t => expect(t.note).toMatch(/^Étape 4 : /))
  })

  it('ne change rien si le type est deja celui-la, ou inconnu', () => {
    expect(changementDeType({ type: 'formation' }, 'formation')).toBeNull()
    expect(changementDeType({}, 'formation')).toBeNull()
    expect(changementDeType({}, 'autre')).toBeNull()
  })

  it('passe en certification avec une ligne de module, ou garde les modules saisis', () => {
    const p = changementDeType({ codeFormation: 'X' }, 'certification')
    expect(p.type).toBe('certification')
    expect(p.modules.length).toBeGreaterThan(0)
    const m = [{ id: 1, code: 'M1' }]
    expect(changementDeType({ modules: m }, 'certification')).toEqual({ type: 'certification' })
  })

  it('revient en formation sans toucher aux modules', () => {
    expect(changementDeType({ type: 'certification', modules: [{ id: 1 }] }, 'formation'))
      .toEqual({ type: 'formation' })
  })
})

describe('fiche de la session', () => {
  const session = {
    moduleFormation: 'Diagnostic électrique niveau 2', codeFormation: 'FOR-A12', marque: 'Multimarque',
    debut: '2026-11-23', fin: '2026-11-27', lieu: 'Abidjan', pays: "Côte d'Ivoire",
    formateurs: [{ nom: 'E. Essai' }, { nom: 'B. Binôme' }],
  }

  it('reprend la session : intitule, code, marque, dates, jours, lieu, formateurs', () => {
    const f = ficheSession({}, session)
    expect(f.intitule).toBe('Diagnostic électrique niveau 2')
    expect(f.code).toBe('FOR-A12')
    expect(f.marque).toBe('Multimarque')
    expect(f.dates).toMatch(/^Du 23 au 27 /)
    expect(f.jours).toBe(5)
    expect(f.lieu).toBe("Abidjan, Côte d'Ivoire")
    expect(f.formateurs).toBe('E. Essai, B. Binôme')
  })

  it('prefere les formateurs du brouillon, et se replie sur lui sans session', () => {
    const b = {
      intitule: 'Libre', codeFormation: 'L1', debut: '2026-11-23', fin: '2026-11-24', lieu: 'Dakar, Sénégal',
      pays: 'Sénégal', formateurs: [{ nom: 'A' }, { nom: '' }],
    }
    const f = ficheSession(b, null)
    expect(f).toMatchObject({ intitule: 'Libre', code: 'L1', jours: 2, lieu: 'Dakar, Sénégal', formateurs: 'A' })
  })

  it('reste vide sans dates', () => {
    expect(ficheSession({}, null)).toMatchObject({ dates: '', jours: 0, lieu: '', formateurs: '' })
  })
})

describe('stagiaires et portraits', () => {
  const liste = [
    { id: 1, prenom: 'Awa', nom: 'Diallo', photo: { id: 'p1' } },
    { id: 2, prenom: 'kofi', nom: 'mensah' },
    { id: 3 },
  ]

  it('nomme et marque chaque stagiaire', () => {
    expect(nomStagiaire(liste[0])).toBe('Awa Diallo')
    expect(nomStagiaire(liste[2])).toBe('Stagiaire sans nom')
    expect(initiales(liste[1])).toBe('KM')
    expect(initiales(liste[2])).toBe('?')
  })

  it('compte les portraits poses', () => {
    expect(compteurPortraits(liste)).toEqual({ poses: 1, total: 3, libelle: '1 portrait sur 3' })
    expect(compteurPortraits([{ photo: 1 }, { photo: 1 }]).libelle).toBe('2 portraits sur 2')
    expect(compteurPortraits().libelle).toBe('0 portrait sur 0')
  })

  it('pose ou retire le portrait du seul stagiaire vise, sans toucher la liste d origine', () => {
    const apres = avecPortrait(liste, '2', { id: 'p2' })
    expect(apres[1].photo).toEqual({ id: 'p2' })
    expect(apres[0]).toBe(liste[0])
    expect(liste[1].photo).toBeUndefined()
    expect(avecPortrait(apres, 1, null)[0].photo).toBeNull()
  })

  it('ne retient qu une image parmi les fichiers choisis', () => {
    const apercu = () => 'blob:x'
    expect(nouvellePhoto([{ type: 'text/plain', name: 'a.txt' }], 'g', apercu)).toBeNull()
    expect(nouvellePhoto(null, 'g', apercu)).toBeNull()
    const p = nouvellePhoto([{ type: 'text/plain' }, { type: 'image/png', name: 'b.png' }], 'groupe', apercu)
    expect(p).toMatchObject({ nom: 'b.png', apercu: 'blob:x' })
    expect(p.id).toMatch(/^groupe-\d+$/)
  })
})
