import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

// Donnees fictives : aucun compte reel, aucune base.
const etat = vi.hoisted(() => ({ user: null, cr: null }))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: etat.user, logout: () => {} }) }))
vi.mock('../hooks/useCompteRendu', () => ({ default: () => etat.cr }))
vi.mock('../utils/brouillonsCompteRendu', () => ({ enConsultation: () => false, oublier: async () => null }))

const { default: CompteRendu } = await import('./CompteRendu.jsx')
const { default: ConfirmerSuppression } = await import('../components/cr/ConfirmerSuppression.jsx')

const SESSION = { codeSession: 'SES-01', moduleFormation: 'Formation fictive', debut: '2026-11-23', fin: '2026-11-24' }
const SYNTHESE = { complet: false, saisis: 0, effectif: 2 }

const rendre = ({ roles = ['trainer'], brouillon = {}, ouvert = true } = {}) => {
  etat.user = { firstName: 'Marie', lastName: 'Fictive', roles }
  etat.cr = {
    brouillon: { participants: [{ nom: 'A' }, { nom: 'B' }], ...brouillon },
    session: SESSION, synthese: SYNTHESE, certification: false, ouvert, erreurOuverture: null,
  }
  return renderToStaticMarkup(h(MemoryRouter, { initialEntries: ['/compte-rendu/42'] },
    h(Routes, null, h(Route, { path: '/compte-rendu/:id', element: h(CompteRendu) }))))
}

const COMMENCE = { parcours: 5, phase: 2, atteinte: 2, modifieLe: '2026-11-24T10:00:00Z', objectifs: [{ texte: 'x' }] }

describe('page d un compte rendu : rendu', () => {
  it('jamais commence : Commencer, aucune etape terminee', () => {
    const html = rendre()
    expect(html).toContain('>Commencer<')
    expect(html).not.toContain('crp-num--fait')
    expect(html).not.toContain('class="crp-supprimer"')
  })
  it('reprise aux journees : « Continuer : les journées », le jour courant marque', () => {
    const html = rendre({ brouillon: COMMENCE })
    expect(html).toContain('Continuer : les journées')
    expect(html).toContain('À reprendre ici')
    expect(html).toContain('aria-current="step"')
    expect(html).toContain('class="crp-supprimer"')
  })
  it('lecteur : Consulter, sans invitation a reprendre ni suppression', () => {
    const html = rendre({ roles: ['lecteur_cr'], brouillon: COMMENCE })
    expect(html).toContain('>Consulter<')
    expect(html).not.toContain('À reprendre ici')
    expect(html).not.toContain('aria-current="step"')
    expect(html).not.toContain('aria-current="true"')
    expect(html).not.toContain('class="crp-supprimer"')
  })
  it('pendant le chargement : ni identifiant brut ni bouton d action', () => {
    const html = rendre({ ouvert: false })
    expect(html.replace(/<[^>]*>/g, ' ')).not.toContain('42')
    expect(html).not.toContain('aria-busy')
    expect(html).toContain('class="crp-attente"')
    expect(html).toContain('<p class="crp-surtitre">Compte rendu</p>')
    expect(html).not.toContain('crm-badge')
    expect(html).not.toContain('crp-action')
  })
})

describe('confirmation de suppression', () => {
  const rendu = enCours => renderToStaticMarkup(h(ConfirmerSuppression, {
    ouvert: true, nom: 'SES-01 · Formation fictive', enCours, onConfirmer: () => {}, onAnnuler: () => {},
  }))
  it('fenetre d alerte nommee et decrite', () => {
    const html = rendu(false)
    expect(html).toContain('role="alertdialog"')
    expect(html).toContain('aria-labelledby="crp-dialogue-titre"')
    expect(html).toContain('aria-describedby="crp-dialogue-texte"')
    expect(html).toContain('SES-01 · Formation fictive')
  })
  it('pendant la suppression : « Suppression… », boutons desactives', () => {
    const html = rendu(true)
    expect(html).toContain('Suppression…')
    expect(html.match(/disabled=""/g)).toHaveLength(2)
  })
})
