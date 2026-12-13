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

// Les pages elles-memes ne sont pas rendues ici : seul compte l'aiguillage.
vi.mock('./pages/CompteRendu', () => ({ default: () => h('main', { 'data-page': 'compte-rendu' }) }))

vi.mock('./utils/appelQuotidien', () => ({ lireJours: () => new Promise(() => {}) }))

const { ROUTES_MODULE, ROUTES_PROTEGEES, PontCompteRendu, AssistantOuPage, RedirectionAppel } = await import('./App.jsx')

const cibleDe = chemin => {
  const m = matchRoutes(ROUTES_PROTEGEES, chemin)
  return m?.[0]?.route.element.props
}

describe('routes d App : anciennes adresses', () => {
  it.each([
    ['/portail/compte-rendu', '/'],
    ['/portail/compte-rendu/en-cours', '/comptes-rendus?onglet=en-cours'],
    ['/portail/compte-rendu/a-documenter', '/comptes-rendus?onglet=a-rediger'],
    ['/portail/compte-rendu/mes-rapports', '/comptes-rendus?onglet=termines'],
  ])('%s redirige vers %s', (ancienne, nouvelle) => {
    expect(cibleDe(ancienne)).toMatchObject({ to: nouvelle, replace: true })
  })
  it('l assistant et la page d un compte rendu restent servis', () => {
    expect(matchRoutes(ROUTES_PROTEGEES, '/portail/compte-rendu/nouveau')[0].route.path)
      .toBe('/portail/compte-rendu/nouveau')
    expect(matchRoutes(ROUTES_MODULE, '/compte-rendu/42')[0].route.path).toBe('/compte-rendu/:id')
    expect(matchRoutes(ROUTES_MODULE, '/compte-rendu/42/rapport')[0].route.path).toBe('/compte-rendu/:id/rapport')
  })
  it('l accueil est a la racine, la liste a /comptes-rendus', () => {
    expect(matchRoutes(ROUTES_MODULE, '/')[0].route.path).toBe('/')
    expect(matchRoutes(ROUTES_MODULE, '/comptes-rendus')[0].route.path).toBe('/comptes-rendus')
  })
})

describe('pont /compte-rendu/:id', () => {
  it('ouvre la page « Le rapport » pour telecharger, en gardant la vue de depart', () => {
    const depuis = { chemin: '/comptes-rendus?onglet=termines&q=abc', libelle: 'Tous les comptes rendus' }
    const html = renderToStaticMarkup(h(MemoryRouter, {
      initialEntries: [{ pathname: '/compte-rendu/42', search: '?etape=5&telecharger=1', state: { depuis } }],
    }, h(Routes, null, h(Route, { path: '/compte-rendu/:id', element: h(PontCompteRendu) }))))
    expect(html).toContain('data-vers="/compte-rendu/42/rapport?telecharger=1"')
    expect(html).toContain('data-remplace="true"')
    expect(html).toContain(`data-etat="${JSON.stringify({ depuis }).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`)
  })

  const rendu = (chemin, route, element) => {
    const u = new URL(chemin, 'http://x')
    return renderToStaticMarkup(h(MemoryRouter, { initialEntries: [{ pathname: u.pathname, search: u.search }] },
      h(Routes, null, h(Route, { path: route, element: h(element) }))))
  }
  it('sans etape ni telechargement, rend la page du compte rendu', () => {
    expect(rendu('/compte-rendu/42', '/compte-rendu/:id', PontCompteRendu)).toContain('data-page="compte-rendu"')
  })
  it('chaque etape mene a sa page, plus jamais a l assistant', () => {
    expect(rendu('/compte-rendu/42?etape=4', '/compte-rendu/:id', PontCompteRendu))
      .toContain('data-vers="/compte-rendu/42/notes"')
    expect(rendu('/compte-rendu/42?etape=5', '/compte-rendu/:id', PontCompteRendu))
      .toContain('data-vers="/compte-rendu/42/rapport"')
    expect(rendu('/compte-rendu/42?etape=5&page=fiche-a', '/compte-rendu/:id', PontCompteRendu))
      .toContain('data-vers="/compte-rendu/42/rapport?page=fiche-a"')
    expect(rendu('/compte-rendu/42?etape=3', '/compte-rendu/:id', PontCompteRendu))
      .toContain('data-vers="/compte-rendu/42/jour"')
    expect(rendu('/compte-rendu/42?etape=1', '/compte-rendu/:id', PontCompteRendu))
      .toContain('data-vers="/compte-rendu/42/formation"')
    expect(rendu('/compte-rendu/42?etape=2', '/compte-rendu/:id', PontCompteRendu))
      .toContain('data-vers="/compte-rendu/42/objectifs"')
  })
  it('telecharger sans etape mene a la page « Le rapport »', () => {
    expect(rendu('/compte-rendu/42?telecharger=1', '/compte-rendu/:id', PontCompteRendu))
      .toContain('data-vers="/compte-rendu/42/rapport?telecharger=1"')
    expect(rendu('/compte-rendu/42?etape=2&telecharger=1', '/compte-rendu/:id', PontCompteRendu))
      .toContain('data-vers="/compte-rendu/42/rapport?telecharger=1"')
  })
})

describe('assistant sur une session', () => {
  const rendu = recherche => renderToStaticMarkup(h(MemoryRouter, {
    initialEntries: [{ pathname: '/portail/compte-rendu/nouveau', search: recherche }],
  }, h(Routes, null, h(Route, { path: '/portail/compte-rendu/nouveau', element: h(AssistantOuPage) }))))
  it('sans etape, renvoie sur la page du compte rendu', () => {
    const html = rendu('?session=42')
    expect(html).toContain('data-vers="/compte-rendu/42"')
    expect(html).toContain('data-remplace="true"')
  })
  it('chaque etape et le telechargement menent a leur page ; sans session, la liste a rediger', () => {
    expect(rendu('')).toContain('data-vers="/comptes-rendus?onglet=a-rediger"')
    expect(rendu('?session=42&etape=1')).toContain('data-vers="/compte-rendu/42/formation"')
    expect(rendu('?session=42&etape=2')).toContain('data-vers="/compte-rendu/42/objectifs"')
    expect(rendu('?session=42&etape=3')).toContain('data-vers="/compte-rendu/42/jour"')
    expect(rendu('?session=42&etape=5&telecharger=1')).toContain('data-vers="/compte-rendu/42/rapport?telecharger=1"')
  })
})

describe('ancienne page d appel', () => {
  const rendu = chemin => renderToStaticMarkup(h(MemoryRouter, { initialEntries: [chemin] },
    h(Routes, null, ROUTES_PROTEGEES.filter(r => r.path.startsWith('/portail/appel'))
      .map(r => h(Route, { key: r.path, path: r.path, element: h(RedirectionAppel) })))))
  it('les deux adresses sont servies par la redirection', () => {
    expect(cibleDe('/portail/appel/42')).toEqual({})
    expect(matchRoutes(ROUTES_PROTEGEES, '/portail/appel/42/2026-11-24')[0].route.element.type).toBe(RedirectionAppel)
  })
  it('sans jour : la page du jour, tout de suite', () => {
    const html = rendu('/portail/appel/42')
    expect(html).toContain('data-vers="/compte-rendu/42/jour"')
    expect(html).toContain('data-remplace="true"')
  })
  it('jour illisible : la page du compte rendu', () => {
    expect(rendu('/portail/appel/42/demain')).toContain('data-vers="/compte-rendu/42"')
  })
  it('une date : attend la lecture des jours', () => {
    const html = rendu('/portail/appel/42/2026-11-24')
    expect(html).toContain('role="status"')
    expect(html).not.toContain('data-vers')
  })
})
