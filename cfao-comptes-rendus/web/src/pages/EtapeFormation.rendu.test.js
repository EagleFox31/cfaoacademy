import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

// Donnees fictives : aucun compte reel, aucune base.
const etat = vi.hoisted(() => ({ user: null, cr: null }))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: etat.user, logout: () => {} }) }))
vi.mock('../hooks/useCompteRendu', () => ({ default: () => etat.cr }))
vi.mock('../utils/photosService', () => ({
  usePhotosDuBrouillon: () => ({}), srcPhoto: p => p?.apercu, relancerPhoto: () => {},
}))
vi.mock('../components/cr/AlertesCompteRendu', () => ({ default: () => null }))

const { default: EtapeFormation } = await import('./EtapeFormation.jsx')

const SESSION = {
  codeSession: 'SES-01', codeFormation: 'FOR-X1', moduleFormation: 'Formation fictive', marque: 'Multimarque',
  debut: '2026-11-23', fin: '2026-11-24', lieu: 'Ville fictive',
}
const PARTICIPANTS = [{ id: 1, prenom: 'Ana', nom: 'Fictive', pays: 'Pays A' }, { id: 2, prenom: 'Bob', nom: 'Essai' }]

const rendre = ({ brouillon = {}, ouvert = true, lectureSeule = false } = {}) => {
  etat.user = { firstName: 'Marie', lastName: 'Fictive', roles: ['trainer'] }
  etat.cr = {
    brouillon: { participants: PARTICIPANTS, ...brouillon },
    session: SESSION, synthese: { complet: false, saisis: 0 }, ouvert, erreurOuverture: null,
    lectureSeule, maj: () => {}, setPhase: () => {}, phase: 0, enregistreA: null,
  }
  return renderToStaticMarkup(h(MemoryRouter, { initialEntries: ['/compte-rendu/42/formation'] },
    h(Routes, null, h(Route, { path: '/compte-rendu/:id/formation', element: h(EtapeFormation) }))))
}

describe('etape 1 · la formation : rendu', () => {
  it('montre le type, la fiche de la session, les stagiaires et la photo de groupe', () => {
    const html = rendre()
    expect(html).toContain('Étape 1 sur 5 · La formation')
    expect(html).toContain('role="radiogroup"')
    expect(html).toContain('Formation fictive')
    expect(html).toContain('FOR-X1')
    expect(html).toContain('0 portrait sur 2')
    expect(html).toContain('Ajouter le portrait de Ana Fictive')
    expect(html).toContain('Ajouter la photo de groupe')
    expect(html).toContain('Revenir à SES-01')
    expect(html).toContain('Étape suivante')
  })
  it('n invente ni horaires ni lien vers la session', () => {
    const html = rendre()
    expect(html).not.toContain('Horaires')
    expect(html).not.toContain('Ouvrir la session')
  })
  it('carte de contexte : etape 1 affichee, etapes indisponibles sans lien', () => {
    const html = rendre()
    expect(html).toContain('aria-current="page"')
    expect(html).toContain('href="/compte-rendu/42/formation"')
    expect(html).toMatch(/<span class="cre-pastille cre-pastille--indisponible" role="img" aria-label="Étape 5, le rapport : pas encore disponible">/)
  })
  it('en lecture seule : champs bloques, ni ajout ni retrait de photo', () => {
    const html = rendre({ lectureSeule: true, brouillon: { photoGroupe: { id: 'g', apercu: 'blob:x' } } })
    expect(html).toMatch(/<fieldset class="cre-champs" disabled="">/)
    expect(html).not.toContain('Retirer la photo de groupe')
    expect(html).not.toContain('+ Portrait')
  })
  it('avant la lecture du serveur : squelette, pas de carte de contexte', () => {
    const html = rendre({ ouvert: false })
    expect(html).toContain('crm-squelette')
    expect(html).not.toContain('cre-ctx')
  })
  it('saisie libre : renvoie vers l assistant a l etape 1', () => {
    expect(rendre({ brouillon: { manuel: true } })).not.toContain('Étape 1 sur 5')
  })
})
