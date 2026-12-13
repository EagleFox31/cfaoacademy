import { describe, expect, it } from 'vitest'
import { apercusLocaux, champsSurPlace, editionModifiee, fusionEdition, issueEdition } from './editionSurPlace'

describe('champsSurPlace', () => {
  it('ce qui se modifie sur la page même', () => {
    expect(champsSurPlace('couverture')).toBe('sousTitre')
    expect(champsSurPlace('participants')).toBe('participants')
    expect(champsSurPlace('jour-3')).toBe('photos')
    expect(champsSurPlace('resultats')).toBe('remarques')
    expect(champsSurPlace('bilan')).toBe('bilan')
    expect(champsSurPlace('fiche-a')).toBe('appreciation')
  })
  it('rien sur place pour les pages calculées ou saisies ailleurs', () => {
    for (const cle of ['objectifs', 'satisfaction', 'progression', 'cloture', 'int-deroule', 'jour-x', undefined]) {
      expect(champsSurPlace(cle)).toBe(null)
    }
  })
})

describe('fusionEdition', () => {
  const original = { textes: { 'a.x': '1', 'b.y': '2' }, formateurs: [{ nom: 'F' }], parties: { fiches: true } }

  it('rien de changé : patch vide', () => {
    expect(fusionEdition(original, original, { ...original })).toEqual({})
    expect(editionModifiee(original, { ...original })).toBe(false)
  })

  it('seules les sous-clés changées partent, posées sur l’état courant', () => {
    const edite = { ...original, textes: { ...original.textes, 'a.x': 'nouveau' } }
    // Une autre page a ete enregistree entre-temps : elle est gardee.
    const courant = { ...original, textes: { ...original.textes, 'c.z': 'autre' } }
    expect(fusionEdition(courant, original, edite)).toEqual({ textes: { 'a.x': 'nouveau', 'b.y': '2', 'c.z': 'autre' } })
    expect(editionModifiee(original, edite)).toBe(true)
  })

  it('une sous-clé retirée est retirée ; une clé nouvelle est ajoutée', () => {
    const { 'b.y': _, ...sans } = original.textes
    const edite = { ...original, textes: sans, legendes: { jour: 'L' } }
    expect(fusionEdition(original, original, edite)).toEqual({ textes: { 'a.x': '1' }, legendes: { jour: 'L' } })
  })

  it('un tableau changé est remplacé entier', () => {
    const edite = { ...original, formateurs: [{ nom: 'G' }] }
    expect(fusionEdition(original, original, edite)).toEqual({ formateurs: [{ nom: 'G' }] })
  })

  it('objet recréé à l’identique : pas de patch', () => {
    const edite = { ...original, textes: { ...original.textes } }
    expect(fusionEdition(original, original, edite)).toEqual({})
  })
})

describe('fusionEdition, valeurs entières', () => {
  it('une nouvelle photo de groupe remplace l’ancienne sans hériter de sa ref', () => {
    const original = { photoGroupe: { id: 'g1', apercu: 'blob:a' } }
    const courant = { photoGroupe: { id: 'g1', apercu: 'blob:a', ref: 'serveur-g1' } }
    const edite = { photoGroupe: { id: 'g2', apercu: 'blob:b' } }
    expect(fusionEdition(courant, original, edite)).toEqual({ photoGroupe: { id: 'g2', apercu: 'blob:b' } })
  })
})

describe('issueEdition', () => {
  const original = {
    textes: { 'bilan.a': 'x' },
    photos: { 'jour-1': [{ id: 1, apercu: 'blob:ancien' }] },
    photoGroupe: { id: 'g', apercu: 'blob:groupe' },
  }
  const edite = {
    ...original,
    textes: { 'bilan.a': 'y' },
    photos: { 'jour-1': [{ id: 2, apercu: 'blob:neuf' }] },
  }
  // blob:passe : ajoutée puis retirée dans le formulaire.
  const vus = ['blob:neuf', 'blob:passe']

  it('la croix n’écrit rien et ne libère que ce que le formulaire a créé', () => {
    const { patch, liberer } = issueEdition({ original, edite, vus, enregistrer: false })
    expect(patch).toBe(null)
    expect(liberer.sort()).toEqual(['blob:neuf', 'blob:passe'])
  })
  it('enregistrer envoie une fonction de l’état courant et libère ce qui n’est plus montré', () => {
    const { patch, liberer } = issueEdition({ original, edite, vus, enregistrer: true })
    const courant = { textes: { 'bilan.a': 'x', 'fiche-1.appreciation': 'autre page' } }
    expect(patch(courant).textes).toEqual({ 'bilan.a': 'y', 'fiche-1.appreciation': 'autre page' })
    expect(liberer.sort()).toEqual(['blob:ancien', 'blob:passe'])
  })
  it('enregistrer sans changement n’écrit rien', () => {
    expect(issueEdition({ original, edite: original, vus: [], enregistrer: true })).toEqual({ patch: null, liberer: [] })
  })
  it('apercusLocaux : seuls les blob:', () => {
    expect([...apercusLocaux({ ...edite, formateurs: [{ portrait: { apercu: 'https://s/x.jpg' } }] })].sort())
      .toEqual(['blob:groupe', 'blob:neuf'])
  })
})
