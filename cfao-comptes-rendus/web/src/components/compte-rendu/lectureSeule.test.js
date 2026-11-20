import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LectureSeule, enLectureSeule } from './lectureSeule'
import { Bloc as BlocSession } from './PhaseSession'
import { Bloc as BlocResultats } from './PhaseResultats'

describe('enLectureSeule', () => {
  it('lit quand un collegue tient le verrou, quand personne ne l\'a pris ou quand il est perime', () => {
    for (const mode of ['lecture', 'libre', 'perime']) {
      expect(enLectureSeule(true, { mode })).toBe(true)
    }
  })

  it('laisse la saisie a celui qui tient le verrou', () => {
    expect(enLectureSeule(true, { mode: 'edition' })).toBe(false)
    expect(enLectureSeule(true, null)).toBe(false)
  })

  it('hors ligne, ne saisit que celui qui tenait le verrou', () => {
    expect(enLectureSeule(true, { mode: 'horsLigne', detient: true })).toBe(false)
    expect(enLectureSeule(true, { mode: 'horsLigne', detient: false })).toBe(true)
    expect(enLectureSeule(true, { mode: 'horsLigne' })).toBe(true)
  })

  it('ne touche pas un compte rendu qui n\'est pas partage', () => {
    expect(enLectureSeule(false, { mode: 'lecture' })).toBe(false)
  })
})

// Le titre d'un volet reste actif en lecture seule : on ouvre, on lit.
// Seul son corps se bloque.
describe.each([['PhaseSession', BlocSession], ['PhaseResultats', BlocResultats]])(
  'volet de %s en lecture seule', (_nom, Bloc) => {
    const rendre = lecture => renderToStaticMarkup(h(
      LectureSeule.Provider, { value: lecture },
      h(Bloc, { titre: 'Notes', ouvert: true, onOuvrir() {} }, h('input', { type: 'text' })),
    ))

    it('garde le titre actif et bloque le corps', () => {
      const html = rendre(true)
      expect(html).toMatch(/<fieldset[^>]*disabled/)
      expect(html).toMatch(/<button[^>]*class="cr-bloc-bouton"[^>]*aria-expanded="true"/)
      expect(/<button[^>]*disabled/.test(html)).toBe(false)
    })

    it('laisse le corps libre hors lecture seule', () => {
      expect(rendre(false)).not.toMatch(/<fieldset[^>]*disabled/)
    })
  },
)
