import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { BoutonFermer } from './CadreModule'

describe('BoutonFermer', () => {
  it("sans adresse de portail externe, le ✕ reste affiché et ramène à l'accueil du module", () => {
    const html = renderToStaticMarkup(h(MemoryRouter, null, h(BoutonFermer)))
    expect(html).toContain('class="crm-fermer"')
    expect(html).toContain('href="/"')
    expect(html).toContain('aria-label="Fermer les comptes rendus et revenir au portail"')
  })
})
