import { describe, expect, it } from 'vitest'
import { adressePhoto, ancrerPhotos, photosTransmises, relancerPhoto, srcPhoto } from './photosService'

describe('adresse affichee des photos', () => {
  it('ignore l\'adresse sans version gardee dans un ancien brouillon', () => {
    const p = { id: 'a', ref: 'a727fedcd588a83b', apercu: '/cr-donnees/photos/a727fedcd588a83b.jpg' }
    expect(srcPhoto(p)).toBe('/cr-donnees/photos/a727fedcd588a83b.jpg?v=2')
  })

  it('garde l\'adresse locale tant que la photo n\'est pas envoyee', () => {
    expect(srcPhoto({ id: 'a', apercu: 'blob:http://x/1' })).toBe('blob:http://x/1')
    expect(srcPhoto(undefined)).toBeUndefined()
  })

  it('ancre une photo envoyee sous l\'adresse versionnee', () => {
    const patch = ancrerPhotos({ photos: { objectifs: [{ id: 'a', apercu: 'blob:x' }] } }, { a: 'f00d' })
    expect(patch.photos.objectifs[0]).toMatchObject({ ref: 'f00d', apercu: adressePhoto('f00d') })
    expect(adressePhoto('f00d')).toBe('/cr-donnees/photos/f00d.jpg?v=2')
  })

  it('ancre aussi la photo d\'un stagiaire', () => {
    const patch = ancrerPhotos({ participants: [{ id: 's1', photo: { id: 'a', apercu: 'blob:x' } }, { id: 's2' }] }, { a: 'f00d' })
    expect(patch.participants[0].photo).toMatchObject({ ref: 'f00d', apercu: adressePhoto('f00d') })
    expect(patch.participants[1]).toEqual({ id: 's2' })
  })
})

describe('photo qui ne se charge pas', () => {
  const img = src => ({ currentTarget: { src, dataset: {} } })

  it('est redemandee une seule fois en contournant le cache', () => {
    const e = img('http://h/cr-donnees/photos/f00d.jpg?v=2')
    relancerPhoto(e)
    expect(e.currentTarget.src).toMatch(/^http:\/\/h\/cr-donnees\/photos\/f00d\.jpg\?v=2&r=\d+$/)
    const deuxieme = e.currentTarget.src
    relancerPhoto(e)
    expect(e.currentTarget.src).toBe(deuxieme)
  })

  it('laisse les images locales tranquilles', () => {
    const e = img('blob:http://h/1')
    relancerPhoto(e)
    expect(e.currentTarget.src).toBe('blob:http://h/1')
  })
})

describe('photos pretes pour le PowerPoint', () => {
  const photos = {
    accueil: [{ id: 'a', ref: 'srv-a' }, { id: 'b', apercu: 'blob:b' }],
    groupe: [{ id: 'g', ref: 'srv-g' }],
  }
  it('attend que chaque photo ait son identifiant du service', () => {
    expect(photosTransmises(photos, { a: 'srv-a', g: 'srv-g' })).toBe(false)
    expect(photosTransmises(photos, {})).toBe(false)
  })
  it('pret quand toutes sont connues', () => {
    expect(photosTransmises(photos, { a: 'srv-a', b: 'x', g: 'srv-g' })).toBe(true)
  })
  it("une photo sans source n'est pas attendue ; sans photo, rien a attendre", () => {
    expect(photosTransmises({ accueil: [{ id: 'z' }, null] }, {})).toBe(true)
    expect(photosTransmises({}, {})).toBe(true)
    expect(photosTransmises(undefined, undefined)).toBe(true)
  })
})
