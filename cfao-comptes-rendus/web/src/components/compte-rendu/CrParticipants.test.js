import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import CrParticipants from './CrParticipants'

const brouillon = {
  participants: [
    { id: '1', prenom: 'Zoé', nom: 'KONE', present: true,
      assiduite: { jours: 5, presences: 4, retards: 1, absences: 1, excusees: 0 } },
    { id: '2', prenom: 'Max', nom: 'ZOLA', present: true },
  ],
}

describe('CrParticipants', () => {
  const html = renderToStaticMarkup(h(CrParticipants, { brouillon, maj() {} }))

  it('grise la case d\'un stagiaire relevé par l\'appel et dit pourquoi', () => {
    expect(html).toMatch(/<input[^>]*type="checkbox"[^>]*disabled[^>]*aria-label="Zoé KONE présent"/)
    expect(html).toContain('D&#x27;après l&#x27;appel : 4 / 5 j dont 1 retard')
  })

  it('laisse libre la case d\'un stagiaire sans appel', () => {
    expect(html).toMatch(/<input(?![^>]*disabled)[^>]*aria-label="Max ZOLA présent"/)
  })
})
