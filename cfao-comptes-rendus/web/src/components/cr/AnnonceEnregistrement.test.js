import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import AnnonceEnregistrement from './AnnonceEnregistrement'

const texte = props => renderToStaticMarkup(h(AnnonceEnregistrement, props)).replace(/<[^>]+>/g, '')
const t = s => new Date(2026, 11, 7, 10, 0, s)

describe('annonce de l enregistrement automatique', () => {
  it('rien a l ouverture, meme si le crochet a deja « enregistre »', () => {
    expect(texte({ saisieA: null, enregistreA: t(5) })).toBe('')
  })
  it('rien tant que la saisie n est pas enregistree', () => {
    expect(texte({ saisieA: t(10), enregistreA: t(5) })).toBe('')
  })
  it('annoncee au premier enregistrement qui suit une saisie, texte fixe ensuite', () => {
    expect(texte({ saisieA: t(10), enregistreA: t(12) })).toContain('enregistrées automatiquement')
    expect(texte({ saisieA: t(10), enregistreA: t(40) })).toBe(texte({ saisieA: t(10), enregistreA: t(12) }))
  })
})
