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

const rendre = ({ brouillon = {}, ouvert = true, lectureSeule = false, erreurOuverture = null, basename } = {}) => {
  etat.user = { firstName: 'Marie', lastName: 'Fictive', roles: ['trainer'] }
  etat.cr = {
    brouillon: { participants: PARTICIPANTS, ...brouillon },
    session: SESSION, synthese: { complet: false, saisis: 0 }, ouvert, erreurOuverture,
    lectureSeule, maj: () => {}, setPhase: () => {}, phase: 0, enregistreA: null,
  }
  return renderToStaticMarkup(h(MemoryRouter, { basename, initialEntries: [`${basename || ''}/compte-rendu/42/formation`] },
    h(Routes, null, h(Route, { path: '/compte-rendu/:id/formation', element: h(EtapeFormation) }))))
}

describe('etape 1 · la formation : rendu', () => {
  it('montre le type, la fiche de la session, les stagiaires et la photo de groupe', () => {
    const html = rendre()
    expect(html).toContain('Étape 1 sur 5 · La formation')
    expect(html).toContain('aria-labelledby="cre-type" aria-describedby="cre-type-note"')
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
  it('hors session : la page s ouvre en consultation, sans renvoi vers l assistant', () => {
    const html = rendre({ lectureSeule: true, brouillon: { manuel: true, sessionId: 'manuel-1' } })
    expect(html).toContain('La formation')
    expect(html).not.toContain('nouveau?session')
  })

  it('compte rendu introuvable : le motif et le retour, pas de squelette sans fin', () => {
    const html = rendre({ ouvert: false, erreurOuverture: 'Compte rendu introuvable.' })
    expect(html).toContain('Compte rendu introuvable.')
    expect(html).toContain('Tous les comptes rendus')
    expect(html).not.toContain('aria-busy')
    expect(html).not.toContain('crm-squelette')
  })

  it('« Étape suivante » garde le prefixe de l application', () => {
    expect(rendre({ basename: '/cr' })).toContain('href="/cr/compte-rendu/42/objectifs"')
  })

  it('portraits : neutre sans portrait, en cours en partie, termine au complet', () => {
    const ton = brouillon => rendre({ brouillon }).match(/crm-badge--(\w+)">\d+ portraits? sur/)[1]
    const avec = n => PARTICIPANTS.map((p, i) => (i < n ? { ...p, photo: { id: `p${i}`, apercu: 'x' } } : p))
    expect(ton({})).toBe('neutre')
    expect(ton({ participants: avec(1) })).toBe('cours')
    expect(ton({ participants: avec(2) })).toBe('ok')
  })

  it('l enregistrement automatique n est annonce qu une fois, sans l heure', () => {
    const html = rendre()
    expect(html).toContain('<span class="crm-vh" role="status"></span>')
    expect(html).not.toContain('class="cre-enregistre" role="status"')
  })

  it('en consultation, pas de lien vers une etape 2 indisponible', () => {
    expect(rendre({ lectureSeule: true, participants: [] , brouillon: { participants: [] } })).not.toContain('Étape suivante')
    expect(rendre({ lectureSeule: true, brouillon: { atteinte: 1 } })).toContain('Étape suivante')
  })
})
