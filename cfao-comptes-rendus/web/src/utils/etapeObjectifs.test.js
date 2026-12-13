import { describe, expect, it } from 'vitest'
import {
  ajoute, avecTexte, decale, deplace, elementsDe, lignesDe, marquageDe, marques, modifiesDepuisOrigine,
  fusionPhotos, nombreObjectifs, objectifsInitiaux, photosApresAjout, retire, romain, MAX_PHOTOS,
} from './etapeObjectifs'

const L = t => ({ code: '', intitule: '', texte: t })
const textes = lignes => lignes.map(l => l.texte)

describe('etape 2 · les objectifs : format du brouillon', () => {
  it('une ligne vide separe les groupes ; la premiere ligne est l\'objectif, les suivantes ses sous-points', () => {
    const e = elementsDe([L('A'), L(''), L('B'), L('b1'), L('b2'), L(''), L('C')])
    expect(e.map(x => [x.texte, x.sous])).toEqual([['A', false], ['B', false], ['b1', true], ['b2', true], ['C', false]])
  })

  it('reecrit le meme format, aller-retour sans perte', () => {
    const lignes = [L('A'), L(''), L('B'), L('b1'), L(''), L('C')]
    expect(textes(lignesDe(elementsDe(lignes)))).toEqual(textes(lignes))
  })

  it('garde le code et l\'intitule de chaque ligne', () => {
    const lignes = lignesDe(elementsDe([{ code: 'X1', intitule: 'Titre', texte: 'A' }]))
    expect(lignes[0]).toEqual({ code: 'X1', intitule: 'Titre', texte: 'A' })
  })

  it('n\'ecrit pas les elements vides, mais l\'editeur les garde', () => {
    const e = ajoute(elementsDe([L('A')]))
    expect(e).toHaveLength(2)
    expect(textes(lignesDe(e))).toEqual(['A'])
    expect(textes(lignesDe(avecTexte(e, 1, 'B')))).toEqual(['A', '', 'B'])
  })

  it('un brouillon sans objectif donne un editeur vide', () => {
    expect(elementsDe(undefined)).toEqual([])
    expect(elementsDe([L(''), L('  ')])).toEqual([])
  })

  it('le marquage inconnu ou absent vaut « Tirets »', () => {
    expect(marquageDe({})).toBe('puces')
    expect(marquageDe({ marquageObjectifs: 'autre' })).toBe('puces')
    expect(marquageDe({ marquageObjectifs: 'mixte' })).toBe('mixte')
  })
})

describe('etape 2 · les objectifs : marques et compte', () => {
  const e = elementsDe([L('A'), L(''), L('B'), L('b1'), L(''), L('C')])
  it('« Tirets » : une puce partout', () => expect(marques(e, 'puces')).toEqual(['•', '•', '•', '•']))
  it('« Numéros » : chaque ligne numerotee, comme le rapport', () => expect(marques(e, 'romain')).toEqual(['I.', 'II.', 'III.', 'IV.']))
  it('« Les deux » : objectifs numerotes, sous-points a tiret', () => expect(marques(e, 'mixte')).toEqual(['I.', 'II.', '–', 'III.']))
  it('le compte suit le rapport', () => {
    expect(nombreObjectifs(e, 'mixte')).toBe(3)
    expect(nombreObjectifs(e, 'puces')).toBe(4)
  })
  it("un element vide n'a pas de marque et ne decale pas la numerotation", () => {
    const v = avecTexte(ajoute(elementsDe([L('A')])), 1, '')
    const m = [...v, ...elementsDe([L('B')])]
    expect(marques(m, 'romain')).toEqual(['I.', '', 'II.'])
    expect(nombreObjectifs(m, 'romain')).toBe(2)
  })
  it("un sous-point sous un objectif vide rejoint l'objectif rempli precedent", () => {
    const m = [{ texte: 'A', sous: false }, { texte: '', sous: false }, { texte: 'a1', sous: true }]
    expect(marques(m, 'mixte')).toEqual(['I.', '', '–'])
    expect(nombreObjectifs(m, 'mixte')).toBe(1)
  })
  it('un sous-point derriere un premier element vide devient objectif', () => {
    const m = [{ texte: '', sous: false }, { texte: 'a1', sous: true }]
    expect(marques(m, 'mixte')).toEqual(['', 'I.'])
    expect(nombreObjectifs(m, 'mixte')).toBe(1)
  })
  it('chiffres romains au-dela de dix', () => {
    expect([1, 4, 9, 12, 14, 40].map(romain)).toEqual(['I', 'IV', 'IX', 'XII', 'XIV', 'XL'])
  })
})

describe('etape 2 · les objectifs : edition', () => {
  const e = elementsDe([L('A'), L(''), L('B'), L('b1')])
  it('decaler : un objectif devient sous-point et inversement', () => {
    expect(decale(e, 1).map(x => x.sous)).toEqual([false, true, true])
    expect(decale(e, 2).map(x => x.sous)).toEqual([false, false, false])
  })
  it('le premier element ne devient jamais sous-point', () => {
    expect(decale(e, 0)).toBe(e)
    expect(deplace(e, 2, 0)[0]).toMatchObject({ texte: 'b1', sous: false })
    expect(retire(e, 0).map(x => [x.texte, x.sous])).toEqual([['B', false], ['b1', true]])
  })
  it('deplacer hors limites ne change rien', () => {
    expect(deplace(e, 0, -1)).toBe(e)
    expect(deplace(e, 2, 3)).toBe(e)
    expect(deplace(e, 0, 1).map(x => x.texte)).toEqual(['B', 'A', 'b1'])
  })
})

describe('etape 2 · les objectifs : brouillon anterieur', () => {
  it('le paragraphe libre est redecoupe en lignes, puces retirees', () => {
    const o = objectifsInitiaux({ textes: { objectifs: '- Lire le schema.\n• Mesurer. Conclure le test' } })
    expect(textes(lignesDe(elementsDe(o)))).toEqual(['Lire le schema.', 'Mesurer.', 'Conclure le test'])
  })
  it('sans texte : rien', () => expect(objectifsInitiaux({})).toBeNull())
  it("la cle de rendu n'est jamais ecrite", () => {
    const e = ajoute(elementsDe([L('A')]))
    expect(new Set(e.map(x => x.uid)).size).toBe(2)
    expect(lignesDe(avecTexte(e, 1, 'B')).some(l => 'uid' in l)).toBe(false)
  })
})

describe('etape 2 · les objectifs : origine', () => {
  it('sans origine connue : rien a retablir', () => expect(modifiesDepuisOrigine({ objectifs: [L('A')] })).toBeNull())
  it('compare les textes a l\'origine', () => {
    expect(modifiesDepuisOrigine({ objectifsOrigine: [L('A')], objectifs: [L(' A ')] })).toBe(false)
    expect(modifiesDepuisOrigine({ objectifsOrigine: [L('A')], objectifs: [L('B')] })).toBe(true)
  })
})

describe('etape 2 · les objectifs : photos', () => {
  const img = n => ({ name: n, type: 'image/jpeg' })
  const apercu = f => `blob:${f.name}`
  it('ajoute les images seulement, avec un apercu', () => {
    const p = photosApresAjout([], [img('a.jpg'), { name: 'x.pdf', type: 'application/pdf' }], apercu, 7)
    expect(p).toEqual([{ id: '7-0', nom: 'a.jpg', apercu: 'blob:a.jpg', legende: '' }])
  })
  it(`ne depasse pas ${MAX_PHOTOS} photos`, () => {
    const actuelles = Array.from({ length: MAX_PHOTOS - 1 }, (_, i) => ({ id: String(i) }))
    expect(photosApresAjout(actuelles, [img('a'), img('b')], apercu)).toHaveLength(MAX_PHOTOS)
    const pleines = [...actuelles, { id: 'z' }]
    expect(photosApresAjout(pleines, [img('c')], apercu)).toBe(pleines)
  })
})

describe('fusionPhotos', () => {
  const ph = n => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, apercu: `blob:${i}` }))
  it('ajoute dans la limite et rend les ecartees', () => {
    const { photos, ecartees } = fusionPhotos(ph(MAX_PHOTOS - 1), [{ id: 'a' }, { id: 'b' }])
    expect(photos).toHaveLength(MAX_PHOTOS)
    expect(ecartees.map(p => p.id)).toEqual(['b'])
  })
  it('liste pleine : tout est ecarte', () => expect(fusionPhotos(ph(MAX_PHOTOS), [{ id: 'a' }]).ecartees).toHaveLength(1))
  it('sans photos posees', () => expect(fusionPhotos(undefined, [{ id: 'a' }]).photos).toHaveLength(1))
})
