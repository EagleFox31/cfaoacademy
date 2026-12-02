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

describe('carte d\'un ancien compte rendu non rattaché (D10)', () => {
  const brouillon = { id: 'old-1', session: 'Ancienne formation', effectif: 2 }

  it('montre « Hors référentiel » avec le motif en infobulle', () => {
    const carte = carteDeBrouillon({ ...brouillon, horsReferentiel: 'aucune session de même code et mêmes dates' })
    const avec = renderToStaticMarkup(h(CarteCompteRendu, { carte }))
    expect(avec).toContain('Hors référentiel</span>')
    expect(avec).toContain('title="Hors référentiel : aucune session de même code et mêmes dates"')
    expect(renderToStaticMarkup(h(CarteCompteRendu, { carte: carteDeBrouillon(brouillon) })))
      .not.toContain('Hors référentiel')
  })
})

describe('carte accessible', () => {
  const carte = carteDeBrouillon({ id: 'b-1', manuel: true, session: 'Formation libre', effectif: 2 })
  const html = renderToStaticMarkup(h(CarteCompteRendu, { carte, onClick: () => {}, onSupprimer: () => {} }))

  it('ouvre par un vrai bouton sur le titre, sans role="button" englobant', () => {
    expect(html).not.toContain('role="button"')
    expect(html).toContain('class="cr-session-ouvrir"')
  })

  it('garde la corbeille hors du bouton d\'ouverture', () => {
    const ouvrir = html.slice(html.indexOf('cr-session-ouvrir'))
    expect(ouvrir.slice(0, ouvrir.indexOf('</button>'))).not.toContain('cr-carte-suppr')
  })
})
