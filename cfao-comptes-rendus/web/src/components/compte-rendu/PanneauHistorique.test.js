import { describe, expect, it } from 'vitest'
import { cibleDeTab, cleDeLigne, libelleRubrique, resumeDeLigne } from './PanneauHistorique'

describe('libelleRubrique', () => {
  it('nomme les rubriques connues', () => {
    expect(libelleRubrique('participants')).toBe('Stagiaires')
    expect(libelleRubrique('photoGroupe')).toBe('Photo de groupe')
    expect(libelleRubrique('verrou')).toBe('Verrou libéré')
  })

  it('prend le dernier segment d\'un chemin, avec une majuscule', () => {
    expect(libelleRubrique('textes.objectifs.objectifs')).toBe('Objectifs')
    expect(libelleRubrique('textes.conclusion')).toBe('Conclusion')
  })

  it('reconnait une rubrique connue au bout d\'un chemin', () => {
    expect(libelleRubrique('x.participants')).toBe('Stagiaires')
  })

  it('ne casse pas sur une valeur absente', () => {
    expect(libelleRubrique(undefined)).toBe('')
    expect(libelleRubrique('')).toBe('')
  })
})

describe('libelleRubrique : rubriques reelles', () => {
  it('dit les rubriques du compte rendu en francais', () => {
    expect(libelleRubrique('intitule')).toBe('Intitulé de la formation')
    expect(libelleRubrique('parties.deroule')).toBe('Pages du compte rendu')
    expect(libelleRubrique('formateurs')).toBe('Formateurs')
  })

  it('range les legendes, les jours et les textes', () => {
    expect(libelleRubrique('legendes.objectifs')).toBe('Légendes des photos')
    expect(libelleRubrique('jours.2.titre')).toBe('Jour 2')
    expect(libelleRubrique('textes.couverture.titre')).toBe('Page de garde')
    expect(libelleRubrique('textes.fiche-12.appreciation')).toBe('Appréciation d’un stagiaire')
    expect(libelleRubrique('modesLegende.objectifs')).toBe('Légendes des photos')
  })

  it('masque les cles techniques', () => {
    for (const cle of ['phase', 'atteinte', 'identServeur', 'infosModifiees', 'sessionId',
      'participants.0.sortieTheoBrut', 'entreeBrut', 'sortiePratBrut',
      'empreintes.bilan.paragraphe.texte', 'empreintes.bilan.chiffres', 'reinitialiseLe']) {
      expect(libelleRubrique(cle)).toBe('')
    }
  })
})

describe('resumeDeLigne', () => {
  it('liste les rubriques visibles, sans doublon ni cle technique', () => {
    expect(resumeDeLigne({ rubriques: ['phase', 'participants', 'textes.bilan.x', 'textes.bilan.y'] }))
      .toBe('Stagiaires, Bilan')
  })

  it('dit une mise a jour technique quand rien n est visible', () => {
    expect(resumeDeLigne({ rubriques: ['phase', 'atteinte'] })).toBe('Mise à jour technique')
    expect(resumeDeLigne({ rubriques: [] })).toBe('Mise à jour technique')
  })
})

describe('cleDeLigne', () => {
  it('reste unique quand une revision revient', () => {
    const lignes = [{ revision: 3, le: 'a' }, { revision: 3, le: 'a' }, { revision: 3, le: 'b' }]
    expect(new Set(lignes.map(cleDeLigne)).size).toBe(3)
  })
})

describe('cibleDeTab', () => {
  const [a, b, c] = ['a', 'b', 'c']
  it('boucle du dernier au premier sur Tab', () => {
    expect(cibleDeTab([a, b, c], c, false)).toBe(a)
  })

  it('boucle du premier au dernier sur Maj+Tab', () => {
    expect(cibleDeTab([a, b, c], a, true)).toBe(c)
  })

  it('laisse le navigateur suivre au milieu', () => {
    expect(cibleDeTab([a, b, c], b, false)).toBeNull()
    expect(cibleDeTab([a, b, c], b, true)).toBeNull()
  })

  it('ramene le focus dans le panneau quand il en est sorti ou sur le titre', () => {
    expect(cibleDeTab([a, b, c], 'titre', false)).toBe(a)
    expect(cibleDeTab([a, b, c], 'titre', true)).toBe(c)
  })
})
