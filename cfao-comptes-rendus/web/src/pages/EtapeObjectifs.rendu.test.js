import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { MAX_PHOTOS } from '../utils/etapeObjectifs'

// Donnees fictives : aucun compte reel, aucune base.
const etat = vi.hoisted(() => ({ user: null, cr: null }))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: etat.user, logout: () => {} }) }))
vi.mock('../hooks/useCompteRendu', () => ({ default: () => etat.cr }))
vi.mock('../utils/photosService', () => ({
  usePhotosDuBrouillon: () => ({}), srcPhoto: p => p?.apercu, relancerPhoto: () => {},
}))
vi.mock('../components/cr/AlertesCompteRendu', () => ({ default: () => null }))

const { default: EtapeObjectifs } = await import('./EtapeObjectifs.jsx')

const SESSION = { codeSession: 'SES-01', codeFormation: 'FOR-X1', moduleFormation: 'Formation fictive', debut: '2026-11-23', fin: '2026-11-24' }
const L = t => ({ code: '', intitule: '', texte: t })
const OBJECTIFS = [L('Lire un schéma'), L(''), L('Mesurer'), L('Multimètre'), L(''), L('Diagnostiquer')]

const rendre = ({ brouillon = {}, ouvert = true, lectureSeule = false } = {}) => {
  etat.user = { firstName: 'Marie', lastName: 'Fictive', roles: ['trainer'] }
  etat.cr = {
    brouillon: { participants: [], objectifs: OBJECTIFS, ...brouillon },
    session: SESSION, synthese: { complet: false, saisis: 0 }, ouvert, erreurOuverture: null,
    lectureSeule, maj: () => {}, setPhase: () => {}, phase: 1, enregistreA: null,
  }
  return renderToStaticMarkup(h(MemoryRouter, { initialEntries: ['/compte-rendu/42/objectifs'] },
    h(Routes, null, h(Route, { path: '/compte-rendu/:id/objectifs', element: h(EtapeObjectifs) }))))
}

const saisies = html => [...html.matchAll(/class="cro-saisie"[^>]*value="([^"]*)"/g)].map(m => m[1])
const marquesDe = html => [...html.matchAll(/class="cro-marque"[^>]*>([^<]*)</g)].map(m => m[1])

describe('etape 2 · les objectifs : rendu', () => {
  it('montre les lignes, le marquage, les photos et le pied', () => {
    const html = rendre({ brouillon: { marquageObjectifs: 'mixte' } })
    expect(html).toContain('Étape 2 sur 5 · Les objectifs')
    expect(saisies(html)).toEqual(['Lire un schéma', 'Mesurer', 'Multimètre', 'Diagnostiquer'])
    expect(marquesDe(html)).toEqual(['I.', 'II.', '–', 'III.'])
    expect(html).toContain('3 objectifs')
    expect(html).toContain('aria-label="Sous-point de l’objectif 2"')
    expect(html).toContain('Décaler en sous-point : Mesurer')
    expect(html).toContain('Ajouter un objectif')
    expect(html).toContain(`Ajouter des photos (${MAX_PHOTOS} encore possibles)`)
    expect(html).toContain('href="/portail/compte-rendu/nouveau?session=42&amp;etape=3"')
    expect(html).toContain('Revenir à SES-01')
  })

  it('hors « Les deux », la liste est plate et sans bouton de decalage', () => {
    const html = rendre({ brouillon: { marquageObjectifs: 'romain' } })
    expect(marquesDe(html)).toEqual(['I.', 'II.', 'III.', 'IV.'])
    expect(html).toContain('4 objectifs')
    expect(html).not.toContain('Décaler en sous-point')
  })

  it('le premier objectif ne monte pas, le dernier ne descend pas', () => {
    const html = rendre()
    expect(html).toMatch(/aria-disabled="true" aria-label="Monter : Lire un schéma"/)
    expect(html).toMatch(/aria-disabled="true" aria-label="Descendre : Diagnostiquer"/)
  })

  it('sans fiche catalogue connue, pas de « Rétablir » ni de mention du catalogue', () => {
    const html = rendre()
    expect(html).not.toContain('fiche catalogue')
    const modifie = rendre({ brouillon: { objectifsOrigine: [L('Autre')] } })
    expect(modifie).toContain('Modifiés depuis la fiche catalogue')
    expect(modifie).toContain('Rétablir')
  })

  it('en lecture seule : champs en lecture, aucune action d\'edition', () => {
    const html = rendre({ lectureSeule: true, brouillon: { objectifsOrigine: [L('Autre')] } })
    expect(html).toContain('readonly=""')
    expect(html).not.toContain('Ajouter un objectif')
    expect(html).not.toContain('Retirer :')
    expect(html).not.toContain('Rétablir')
    expect(html).toContain('Aucune photo.')
  })

  it('a la limite de photos, plus de bouton d\'ajout', () => {
    const photos = Array.from({ length: MAX_PHOTOS }, (_, i) => ({ id: `p${i}`, apercu: `blob:${i}` }))
    const html = rendre({ brouillon: { photos: { objectifs: photos } } })
    expect(html).toContain(`Retirer la photo ${MAX_PHOTOS}`)
    expect(html).not.toContain('Ajouter des photos')
  })

  it('en chargement : squelette, pas de lignes', () => {
    const html = rendre({ ouvert: false })
    expect(html).toContain('Chargement du compte rendu')
    expect(html).not.toContain('cro-saisie')
  })
})
