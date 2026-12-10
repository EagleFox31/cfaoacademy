import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import PhaseVerification from './PhaseVerification'
import { dateLaFin, telechargementAutoPret } from '../../utils/productionRapport'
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

describe('telechargement depuis la liste', () => {
  const pret = { demande: true, termine: true, pages: 12, photosPretes: true }
  it('part quand tout est la', () => {
    expect(telechargementAutoPret(pret)).toBe(true)
  })
  it.each([
    ['demande pas encore transmise (version du serveur ou session en attente)', { demande: false }],
    ['compte rendu non termine', { termine: false }],
    ['sans page', { pages: 0 }],
    ['photos pas encore connues du service', { photosPretes: false }],
  ])('attend : %s', (_, ecart) => {
    expect(telechargementAutoPret({ ...pret, ...ecart })).toBe(false)
  })
})

describe('date de fin du compte rendu', () => {
  it('posee quand tout est rempli et que le formateur termine', () => {
    expect(dateLaFin({ resteAFaire: 0, auto: false })).toBe(true)
  })
  it('jamais par un telechargement automatique, ni s il reste a remplir', () => {
    expect(dateLaFin({ resteAFaire: 0, auto: true })).toBe(false)
    expect(dateLaFin({ resteAFaire: 2, auto: false })).toBe(false)
  })
})
