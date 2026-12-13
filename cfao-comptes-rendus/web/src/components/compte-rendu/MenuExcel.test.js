import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ListeMenu, placementFlottant, toucheMenu } from './MenuExcel'

describe('placement de la liste flottante', () => {
  const bouton = (top, bottom, right = 500) => ({ top, bottom, right })

  it('se place sous le bouton quand la place suffit, sans bord bas', () => {
    expect(placementFlottant(bouton(100, 138), 150, 1280, 800))
      .toEqual({ right: 780, top: 144, bottom: 'auto' })
  })

  it('s’ouvre vers le haut en bas d’écran et neutralise le haut de la feuille de style', () => {
    // Cas de la page « Le rapport » : bouton en pied de carte, liste de 3 choix.
    expect(placementFlottant(bouton(670, 708), 150, 1280, 800))
      .toEqual({ right: 780, top: 'auto', bottom: 136 })
  })

  it('reste dessous quand la place manque aussi au-dessus', () => {
    expect(placementFlottant(bouton(50, 88), 760, 1280, 800).top).toBe(94)
  })

  it('reconvertit les distances en pixels locaux sous un zoom de la racine', () => {
    // Racine zoomee a 0,8 : 136 px d'ecran valent 170 px locaux.
    expect(placementFlottant(bouton(670, 708), 120, 1280, 800, 0.8))
      .toEqual({ right: 975, top: 'auto', bottom: 170 })
  })

  it('garde une marge de 8 px au bord droit', () => {
    expect(placementFlottant(bouton(100, 138, 1279), 150, 1280, 800).right).toBe(8)
  })
})

describe('la liste au clavier', () => {
  it('les fleches passent au choix voisin et bouclent aux extremites', () => {
    expect(toucheMenu('ArrowDown', 0, 3)).toEqual({ rang: 1 })
    expect(toucheMenu('ArrowDown', 2, 3)).toEqual({ rang: 0 })
    expect(toucheMenu('ArrowUp', 1, 3)).toEqual({ rang: 0 })
    expect(toucheMenu('ArrowUp', 0, 3)).toEqual({ rang: 2 })
  })
  it('sans choix sous le focus, bas prend le premier et haut le dernier', () => {
    expect(toucheMenu('ArrowDown', -1, 3)).toEqual({ rang: 0 })
    expect(toucheMenu('ArrowUp', -1, 3)).toEqual({ rang: 2 })
  })
  it('Debut et Fin vont au premier et au dernier choix', () => {
    expect(toucheMenu('Home', 1, 3)).toEqual({ rang: 0 })
    expect(toucheMenu('End', 0, 3)).toEqual({ rang: 2 })
  })
  it('Tab ferme la liste (le focus revient au bouton), meme sans choix actif', () => {
    expect(toucheMenu('Tab', 1, 3)).toEqual({ fermer: true })
    expect(toucheMenu('Tab', -1, 0)).toEqual({ fermer: true })
  })
  it('les autres touches, ou une liste sans choix actif, ne font rien', () => {
    expect(toucheMenu('a', 0, 3)).toBeNull()
    expect(toucheMenu('Enter', 0, 3)).toBeNull()
    expect(toucheMenu('ArrowDown', -1, 0)).toBeNull()
  })
})

describe('la liste deroulee', () => {
  const rendre = props => renderToStaticMarkup(h(ListeMenu, {
    idBouton: 'menu-telecharger', auChoix: () => {}, auClavier: () => {}, ...props,
  }))

  it('est un menu nomme par son bouton', () => {
    const html = rendre({ choix: [{ libelle: 'PowerPoint', action: () => {} }] })
    expect(html).toMatch(/role="menu"[^>]*aria-labelledby="menu-telecharger"/)
    expect(html).toContain('role="menuitem"')
  })
  it('montre les intertitres et desactive les choix indisponibles', () => {
    const html = rendre({ choix: [{ groupe: 'Modeles vierges' }, { libelle: 'Excel', disabled: true, action: () => {} }] })
    expect(html).toContain('<p class="cr-menu-groupe">Modeles vierges</p>')
    expect(html).toMatch(/role="menuitem"[^>]*disabled=""/)
  })
  it('flottante, reste masquee tant que sa place n\'est pas calculee', () => {
    expect(rendre({ choix: [], flottant: true })).toContain('visibility:hidden')
  })
})
