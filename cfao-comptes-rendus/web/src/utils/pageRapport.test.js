import { describe, expect, it } from 'vitest'
import { composerPages } from './pagesRapport'
import { avecIntercalaires, diapoDe } from './diapositives'
import { pagesDesFiches } from './productionRapport'
import { SECTIONS, etatSection, phraseManques, memoireParPage, pagesDuRapport, partiesAvec,
  pastilleDe, resumeRapport, sectionDe, sectionRetenue } from './pageRapport'

// Noms fictifs.
const B = {
  debut: '2026-11-23', fin: '2026-11-24',
  participants: [{ id: 'a', nom: 'Fictif', prenom: 'Alain', present: true },
    { id: 'b', nom: 'Exemple', prenom: 'Berthe', present: true }],
}
const S = { code: 'T01' }
const section = (r, id) => r.sections.find(s => s.id === id)

describe('pagesDuRapport : numérotation du PowerPoint', () => {
  it('numérote comme le fichier téléchargé, intercalaires compris', () => {
    const r = pagesDuRapport(B, S, {})
    const corps = avecIntercalaires(composerPages(B, S, {})
      .map(p => ({ cle: p.cle, diapo: diapoDe(p, B) })).filter(p => p.diapo))
    expect(r.total).toBe(corps.length)
    const numerotees = r.pages.filter(p => p.n != null)
    numerotees.forEach(p => {
      const c = corps[p.n - 1]
      if (p.intercalaire) expect(c.cle).toMatch(/^intercalaire-/)
      else expect(c.cle).toBe(p.cle)
    })
    const fiches = pagesDesFiches(composerPages(B, S, {}), B)
    expect(r.pages.find(p => p.cle === 'fiche-a').n).toBe(fiches.a)
    expect(r.pages.find(p => p.cle === 'fiche-b').n).toBe(fiches.b)
  })

  it('une section nommée s’ouvre sur son intercalaire, numérotée dans l’ordre', () => {
    const r = pagesDuRapport(B, S, {})
    const inter = r.pages.filter(p => p.intercalaire)
    expect(inter.map(p => p.section)).toEqual(['participants', 'objectifs', 'deroule', 'resultats', 'fiches'])
    expect(r.sections.filter(s => s.numero).map(s => s.numero)).toEqual([1, 2, 3, 4, 5])
    expect(section(r, 'couverture').numero).toBeNull()
    expect(r.pages[0].cle).toBe('couverture')
    expect(r.pages[r.pages.length - 1].cle).toBe('cloture')
  })

  it('les jours vont dans « Le déroulé », résultats, satisfaction et bilan dans « Les résultats »', () => {
    const r = pagesDuRapport(B, S, {})
    const cles = composerPages(B, S, {}).map(p => p.cle)
    expect(r.pages.filter(p => p.section === 'deroule' && !p.intercalaire).map(p => p.cle))
      .toEqual(cles.filter(c => c.startsWith('jour-')))
    expect(r.pages.filter(p => p.section === 'resultats' && !p.intercalaire).map(p => p.cle))
      .toEqual(cles.filter(c => ['resultats', 'satisfaction', 'bilan'].includes(c)))
  })
})

describe('pagesDuRapport : sections retirées', () => {
  const sans = { ...B, parties: { objectifs: false } }

  it('une section retirée garde une carte sans numéro et ne décale rien', () => {
    const r = pagesDuRapport(sans, S, {})
    const obj = section(r, 'objectifs')
    expect(obj.retiree).toBe(true)
    expect(obj.numero).toBeNull()
    expect(obj.nbPages).toBe(1)
    expect(obj.cible).toBe('intercalaire-objectifs')
    expect(r.pages.find(p => p.section === 'objectifs')).toMatchObject({ n: null, retiree: true })
    expect(section(r, 'deroule').numero).toBe(2)
    expect(r.total).toBe(pagesDuRapport(B, S, {}).total - 2)
    const fiches = pagesDesFiches(composerPages(sans, S, {}), sans)
    expect(r.pages.find(p => p.cle === 'fiche-a').n).toBe(fiches.a)
  })

  it('« Les résultats » reste dans le rapport tant qu’une de ses parties l’est', () => {
    expect(sectionRetenue({ resultats: false }, 'resultats')).toBe(true)
    expect(sectionRetenue({ resultats: false, bilan: false }, 'resultats')).toBe(false)
    const r = pagesDuRapport({ ...B, parties: { resultats: false, bilan: false } }, S, {})
    const avant = section(pagesDuRapport(B, S, {}), 'resultats')
    expect(section(r, 'resultats')).toMatchObject({ retiree: true, nbPages: avant.nbPages, numero: null })
    expect(avant.nbPages).toBeGreaterThan(1)
  })

  it('l’interrupteur écrit les deux parties des résultats, jamais les obligatoires', () => {
    expect(partiesAvec({ fiches: false }, 'resultats', false)).toEqual({ fiches: false, resultats: false, bilan: false })
    expect(partiesAvec(undefined, 'deroule', true)).toEqual({ deroule: true })
    expect(partiesAvec({}, 'couverture', false)).toEqual({})
  })
})

describe('pagesDuRapport : pages à compléter', () => {
  it('compte les manques et vise la première page à compléter', () => {
    const r = pagesDuRapport(B, S, {})
    expect(r.aCompleter).toBe(r.pages.filter(p => p.manques.length).length)
    expect(r.aCompleter).toBeGreaterThan(0)
    expect(r.premiere).toBe(r.pages.find(p => p.manques.length).cle)
    const part = section(r, 'participants')
    expect(part.cible).toBe('participants')
    r.pages.filter(p => p.intercalaire).forEach(p => expect(p.manques).toEqual([]))
  })

  it('une section prête vise sa première page', () => {
    const r = pagesDuRapport(B, S, {})
    const res = section(r, 'resultats')
    if (!res.aCompleter) expect(res.cible).toBe('intercalaire-resultats')
    expect(section(r, 'cloture').cible).toBe('cloture')
  })
})

describe('textes du sommaire', () => {
  it('pastille, état à droite et résumé', () => {
    expect(pastilleDe({ retiree: true })).toBe('–')
    expect(pastilleDe({ aCompleter: 0, nbPages: 0, numero: null })).toBe('–')
    expect(etatSection({ aCompleter: 0, nbPages: 0, de: null })).toBe('aucune page')
    expect(pastilleDe({ aCompleter: 0, nbPages: 3, numero: 2 })).toBe('✓')
    expect(pastilleDe({ aCompleter: 1, nbPages: 1, obligatoire: true })).toBe('!')
    expect(pastilleDe({ aCompleter: 2, nbPages: 3, numero: 4 })).toBe('4')
    expect(etatSection({ retiree: true })).toBe('retirée')
    expect(etatSection({ aCompleter: 2, de: 3, a: 6 })).toBe('2 à compléter')
    expect(etatSection({ aCompleter: 0, de: 3, a: 6 })).toBe('p. 3–6')
    expect(etatSection({ aCompleter: 0, de: 1, a: 1 })).toBe('p. 1')
    expect(resumeRapport({ total: 12, aCompleter: 0 })).toBe('12 pages · tout est prêt')
    expect(resumeRapport({ total: 12, aCompleter: 3 })).toBe('12 pages · 3 à compléter')
    expect(phraseManques(['le titre', 'les dates'])).toBe('À compléter : le titre, les dates.')
    expect(phraseManques([])).toBe('')
  })

  it('chaque clé de page a sa section', () => {
    expect(sectionDe('jour-3').id).toBe('deroule')
    expect(sectionDe('satisfaction').id).toBe('resultats')
    expect(sectionDe('fiche-x').id).toBe('fiches')
    expect(sectionDe('inconnue')).toBeNull()
    expect(SECTIONS.filter(s => s.obligatoire).map(s => s.id)).toEqual(['couverture', 'cloture'])
  })
})

describe('memoireParPage', () => {
  it('même valeur, même objet ; valeur changée, nouvel objet', () => {
    const m = memoireParPage()
    const v1 = m(3, { a: 1 })
    expect(m(3, { a: 1 })).toBe(v1)
    const v2 = { a: 2 }
    expect(m(3, v2)).toBe(v2)
    expect(m(4, { a: 1 })).not.toBe(v1)
  })
})

describe('compte rendu terminé : une seule règle', () => {
  it('date de fin posée et aucune page à remplir', async () => {
    const { compteRenduTermine } = await import('./pagesRapport')
    expect(compteRenduTermine({}, null)).toBe(false)
    expect(compteRenduTermine({ termineLe: '2026-11-25T10:00:00Z' }, null)).toBe(false)
  })
})
