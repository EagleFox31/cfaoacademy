import { describe, expect, it } from 'vitest'
import { repliDuFocus } from './focusDeRepli'

const etat = autre => ({ memorise: true, focusLibre: true, connecte: true, visible: true, desactive: false, bloc: true, ...autre })

describe('focus de repli', () => {
  it('rien a faire sans controle memorise ou si le focus est deja ailleurs', () => {
    expect(repliDuFocus(etat({ memorise: false, connecte: false }))).toBe(null)
    expect(repliDuFocus(etat({ focusLibre: false, connecte: false }))).toBe(null)
  })
  it('controle reste a l’ecran : on attend qu’il redevienne actif, puis il reprend le focus', () => {
    expect(repliDuFocus(etat({ desactive: true }))).toBe(null)
    expect(repliDuFocus(etat())).toBe('controle')
  })
  it('controle retire ou masque : titre de son bloc, sinon titre de la page', () => {
    expect(repliDuFocus(etat({ connecte: false, visible: false }))).toBe('bloc')
    expect(repliDuFocus(etat({ visible: false }))).toBe('bloc')
    expect(repliDuFocus(etat({ connecte: false, visible: false, bloc: false }))).toBe('titre')
    expect(repliDuFocus(etat({ visible: false, desactive: true, bloc: false }))).toBe('titre')
  })
})
