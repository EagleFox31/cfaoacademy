import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import PhaseVerification from './PhaseVerification'
import { LectureSeule } from './lectureSeule'
import { brouillonVide } from '../../utils/brouillonSession'

const brouillon = {
  ...brouillonVide(), sessionId: '12', intitule: 'Formation', codeFormation: 'XYZ',
  debut: '2026-03-02', fin: '2026-03-03', nbJours: 2,
  participants: [{ id: 1, nom: 'A', prenom: 'B', present: true }],
}
const session = { id: '12', moduleFormation: 'Formation', codeFormation: 'XYZ', debut: '2026-03-02', fin: '2026-03-03' }
const synthese = { effectif: 1, saisis: 0, complet: false }

const rendre = lecture => renderToStaticMarkup(h(
  LectureSeule.Provider, { value: lecture },
  h(PhaseVerification, { brouillon, session, synthese, maj() {}, onTerminer() {} }),
))

describe('PhaseVerification en lecture seule', () => {
  it('ne propose que l\'apercu : « Remplir » est grise, « Voir la page » choisi', () => {
    const html = rendre(true)
    expect(html).toMatch(/<button[^>]*aria-selected="false"[^>]*disabled[^>]*>[^<]*<span[^>]*>✎/)
    expect(html).toMatch(/aria-selected="true"[^>]*>(<span[^>]*>▢<\/span>) Voir la page/)
  })

  it('garde la navigation et l\'export actifs', () => {
    const html = rendre(true)
    expect(html).toMatch(/<button(?![^>]*disabled)[^>]*>Page suivante/)
    expect(html).toMatch(/<button(?![^>]*disabled)[^>]*>(<span[^>]*><\/span>)?Télécharger le PowerPoint/)
    expect(html).not.toContain('Terminer le compte rendu')
  })

  it('laisse la saisie hors lecture seule', () => {
    expect(rendre(false)).not.toMatch(/aria-selected="false"[^>]*disabled/)
  })
})
