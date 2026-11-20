import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import CarteCompteRendu, { carteDeBrouillon } from './CarteCompteRendu'

describe('carte d\'un brouillon hors catalogue', () => {
  const brouillon = { id: 'manuel-1', manuel: true, session: 'Formation libre', effectif: 3 }

  it('porte l\'indication dans la carte', () => {
    expect(carteDeBrouillon({ ...brouillon, horsCatalogue: true }).horsCatalogue).toBe(true)
    expect(carteDeBrouillon(brouillon).horsCatalogue).toBe(false)
  })

  it('montre le badge « Hors catalogue » seulement pour elle', () => {
    const avec = renderToStaticMarkup(h(CarteCompteRendu, { carte: carteDeBrouillon({ ...brouillon, horsCatalogue: true }) }))
    const sans = renderToStaticMarkup(h(CarteCompteRendu, { carte: carteDeBrouillon(brouillon) }))
    expect(avec).toContain('Hors catalogue')
    expect(avec).toContain('cr-badge cr-badge--muted')
    expect(sans).not.toContain('Hors catalogue')
  })
})
