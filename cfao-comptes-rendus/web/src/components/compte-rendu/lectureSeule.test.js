import { describe, expect, it } from 'vitest'
import { enLectureSeule } from './lectureSeule'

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
