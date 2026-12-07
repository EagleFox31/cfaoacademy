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

const rendre = ({ brouillon = {}, ouvert = true, lectureSeule = false, erreurOuverture = null, basename, session = SESSION, arrivee } = {}) => {
  etat.user = { firstName: 'Marie', lastName: 'Fictive', roles: ['trainer'] }
  etat.cr = {
    brouillon: { participants: [], objectifs: OBJECTIFS, atteinte: 1, ...brouillon },
    session, synthese: { complet: false, saisis: 0 }, ouvert, erreurOuverture,
    lectureSeule, maj: () => {}, setPhase: () => {}, phase: Math.min(1, brouillon.atteinte ?? 1), enregistreA: null,
  }
  return renderToStaticMarkup(h(MemoryRouter, { basename, initialEntries: [{ pathname: `${basename || ''}/compte-rendu/42/objectifs`, state: arrivee }] },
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

  it('pas encore disponible (ouverte par son adresse) : renvoyee ailleurs, rien de modifiable', () => {
    const html = rendre({ brouillon: { atteinte: 0, phase: 0 } })
    expect(html).not.toContain('Étape 2 sur 5')
    expect(html).not.toContain('cro-saisie')
  })

  it('compte rendu introuvable : le motif et le retour, pas de squelette sans fin', () => {
    const html = rendre({ ouvert: false, erreurOuverture: 'Compte rendu introuvable.' })
    expect(html).toContain('Compte rendu introuvable.')
    expect(html).not.toContain('aria-busy')
    expect(html).not.toContain('crm-squelette')
  })

  it('le compteur d objectifs reste neutre : ce n est pas un statut', () => {
    expect(rendre()).toMatch(/crm-badge--neutre">\d objectifs</)
  })

  it('saisie libre : jamais l identifiant brut', () => {
    const html = rendre({ brouillon: { manuel: true }, session: null })
    expect(html).toContain('Revenir à Saisie libre')
  })

  it('brouillon anterieur (paragraphe libre) : repris en lignes', () => {
    const html = rendre({ brouillon: { objectifs: undefined, textes: { objectifs: '- Lire.\n- Mesurer' } } })
    expect(saisies(html)).toEqual(['Lire.', 'Mesurer'])
  })

  it('marquage : un seul groupe nomme, le fieldset', () => {
    const html = rendre()
    expect(html).not.toContain('role="radiogroup"')
    expect(html).toContain('aria-labelledby="cro-marquage"')
  })

  it('arrivee par « Étape suivante » sur un brouillon vide : la page s ouvre (rien n est encore enregistre)', () => {
    const html = rendre({ brouillon: { atteinte: 0, phase: 0 }, arrivee: { atteinte: 1 } })
    expect(html).toContain('Étape 2 sur 5')
    expect(html).toContain('cro-saisie')
  })

  it('en consultation, l arrivee ne vaut pas etape atteinte', () => {
    const html = rendre({ brouillon: { atteinte: 0, phase: 0 }, arrivee: { atteinte: 1 }, lectureSeule: true })
    expect(html).not.toContain('Étape 2 sur 5')
  })
})
