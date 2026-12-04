import { describe, expect, it } from 'vitest'
import { matchRoutes } from 'react-router-dom'
import { REDIRECTIONS, versAssistant } from './adressesModule'
import { lireEtat } from './listeComptesRendus'

describe('anciennes adresses', () => {
  it('chaque ancienne liste ouvre le bon onglet', () => {
    const onglet = a => lireEtat(new URL(REDIRECTIONS[a], 'http://x').search).onglet
    expect(onglet('/portail/compte-rendu/en-cours')).toBe('en-cours')
    expect(onglet('/portail/compte-rendu/a-documenter')).toBe('a-rediger')
    expect(onglet('/portail/compte-rendu/mes-rapports')).toBe('termines')
    expect(onglet('/portail/compte-rendu')).toBe('en-cours')
  })
})

describe('pont vers l assistant', () => {
  it('session, etape et telechargement transmis ; le reste ignore', () => {
    expect(versAssistant('S 1')).toBe('/portail/compte-rendu/nouveau?session=S+1')
    expect(versAssistant('42', '?etape=5&telecharger=1&x=y'))
      .toBe('/portail/compte-rendu/nouveau?session=42&etape=5&telecharger=1')
    expect(versAssistant('42', '?etape=9')).toBe('/portail/compte-rendu/nouveau?session=42')
  })
  it('la route /compte-rendu/:id reconnait l identifiant', () => {
    const m = matchRoutes([{ path: '/compte-rendu/:id' }], '/compte-rendu/abc%20d')
    expect(m[0].params.id).toBe('abc d')
  })
})
