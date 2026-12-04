import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes, matchRoutes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

// Navigate ne s'execute pas au rendu statique : on le remplace par sa cible.
vi.mock('react-router-dom', async importOriginal => {
  const vrai = await importOriginal()
  return {
    ...vrai,
    Navigate: ({ to, state, replace }) => h('a', { 'data-vers': to, 'data-etat': JSON.stringify(state ?? null), 'data-remplace': String(!!replace) }),
  }
})

const { ROUTES_MODULE, ROUTES_PROTEGEES, PontCompteRendu } = await import('./App.jsx')

const cibleDe = chemin => {
  const m = matchRoutes(ROUTES_PROTEGEES, chemin)
  return m?.[0]?.route.element.props
}

describe('routes d App : anciennes adresses', () => {
  it.each([
    ['/portail/compte-rendu', '/'],
    ['/portail/compte-rendu/en-cours', '/?onglet=en-cours'],
    ['/portail/compte-rendu/a-documenter', '/?onglet=a-rediger'],
    ['/portail/compte-rendu/mes-rapports', '/?onglet=termines'],
  ])('%s redirige vers %s', (ancienne, nouvelle) => {
    expect(cibleDe(ancienne)).toMatchObject({ to: nouvelle, replace: true })
  })
  it('l assistant et la page d un compte rendu restent servis', () => {
    expect(matchRoutes(ROUTES_PROTEGEES, '/portail/compte-rendu/nouveau')[0].route.path)
      .toBe('/portail/compte-rendu/nouveau')
    expect(matchRoutes(ROUTES_MODULE, '/compte-rendu/42')[0].route.path).toBe('/compte-rendu/:id')
  })
})

describe('pont /compte-rendu/:id', () => {
  it('ouvre l assistant a l etape 5 pour telecharger, en gardant la vue de depart', () => {
    const depuis = { chemin: '/?onglet=termines&q=abc', libelle: 'Tous les comptes rendus' }
    const html = renderToStaticMarkup(h(MemoryRouter, {
      initialEntries: [{ pathname: '/compte-rendu/42', search: '?etape=5&telecharger=1', state: { depuis } }],
    }, h(Routes, null, h(Route, { path: '/compte-rendu/:id', element: h(PontCompteRendu) }))))
    expect(html).toContain('data-vers="/portail/compte-rendu/nouveau?session=42&amp;etape=5&amp;telecharger=1"')
    expect(html).toContain('data-remplace="true"')
    expect(html).toContain(`data-etat="${JSON.stringify({ depuis }).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`)
  })
})
