import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({ user: null, synchronise: false }))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: auth.user, logout: () => {} }) }))
vi.mock('../hooks/useSessionsFormateur', () => ({
  default: () => ({ sessions: [], chargement: false, erreur: null, recharger: () => {} }),
}))
vi.mock('../utils/brouillonsCompteRendu', () => ({
  brouillonsEnregistres: () => [],
  dejaSynchronise: () => auth.synchronise,
  synchroniser: () => new Promise(() => {}),
}))

const { default: ListeComptesRendus } = await import('./ListeComptesRendus.jsx')

const rendre = (roles, chemin = '/') => {
  auth.user = { firstName: 'Marie', lastName: 'Fictive', roles }
  return renderToStaticMarkup(h(MemoryRouter, { initialEntries: [chemin] }, h(ListeComptesRendus)))
}

describe('liste « Tous les comptes rendus » : premier rendu', () => {
  it('chargement : squelette annonce, compteurs en attente', () => {
    const html = rendre(['trainer'])
    expect(html).toContain('Chargement des comptes rendus')
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain('crm-compte--attente')
  })
  it('deja synchronise pendant la visite : la liste s affiche sans attendre le serveur', () => {
    auth.synchronise = true
    const html = rendre(['trainer'])
    auth.synchronise = false
    expect(html).not.toContain('aria-busy="true"')
    expect(html).not.toContain('crm-compte--attente')
  })
  it('le formateur a trois onglets ; le lecteur deux, meme si l URL demande « À rédiger »', () => {
    expect(rendre(['trainer'])).toContain('À rédiger')
    const lecteur = rendre(['lecteur_cr'], '/?onglet=a-rediger')
    expect(lecteur).not.toContain('À rédiger')
    expect(lecteur).toMatch(/aria-current="page"[^>]*>En cours/)
  })
})
