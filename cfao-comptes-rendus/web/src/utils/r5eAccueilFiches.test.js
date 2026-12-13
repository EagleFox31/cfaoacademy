import { describe, expect, it } from 'vitest'
import { CRITERES_ACCUEIL, CRITERES_FORMATION, reponsesRetenues } from './satisfactionCfao'
import { etatAvis } from './etapeEvaluations'
import { versFicheDuRapport, versPageDEtape, versRapport } from './adressesModule'
import { pagesDesFiches } from './productionRapport'
import { composerPages } from './pagesRapport'

const tout = mention => Object.fromEntries([...CRITERES_FORMATION, ...CRITERES_ACCUEIL].map(c => [c.cle, mention]))
const B = {
  participants: [{ id: 'a', nom: 'Fictif', prenom: 'Alain', present: true }, { id: 'b', nom: 'Exemple', prenom: 'Berthe', present: true }],
  satisfaction: { a: tout('tres_satisfaisant'), b: tout('tres_satisfaisant') },
}

describe('R5e : bloc « Sur l’accueil » désactivable', () => {
  it('actif : les réponses sur l’accueil comptent', () => {
    expect(reponsesRetenues(B)).toBe(B.satisfaction)
    expect(etatAvis(B).accueil).not.toBeNull()
  })

  it('désactivé : hors taux, mais les réponses restent dans le brouillon', () => {
    const b = { ...B, sansAccueil: true }
    const r = reponsesRetenues(b)
    expect(Object.keys(r.a).some(k => CRITERES_ACCUEIL.some(c => c.cle === k))).toBe(false)
    expect(Object.keys(r.a)).toHaveLength(CRITERES_FORMATION.length)
    expect(etatAvis(b).accueil).toBeNull()
    expect(etatAvis(b).formation).toBe(etatAvis(B).formation)
    expect(b.satisfaction.a[CRITERES_ACCUEIL[0].cle]).toBe('tres_satisfaisant')
  })
})

describe('R5e : lien « Fiche page N du rapport »', () => {
  it('ouvre la page « Le rapport » sur la fiche du stagiaire', () => {
    expect(versFicheDuRapport('42', 'a')).toBe('/compte-rendu/42/rapport?page=fiche-a')
    expect(versRapport('42', '<x>')).toBe('/compte-rendu/42/rapport')
  })

  it('la page demandée ne passe qu’à l’étape 5 et avec un nom sûr', () => {
    expect(versPageDEtape('42', '?etape=3&page=fiche-a')).toBe('/compte-rendu/42/jour')
    expect(versPageDEtape('42', '?etape=5&page=<x>')).toBe('/compte-rendu/42/rapport')
    expect(versPageDEtape('42', '?etape=5&page=fiche-a')).toBe('/compte-rendu/42/rapport?page=fiche-a')
  })

  it('numérote les fiches comme le rapport téléchargé, intercalaires compris', () => {
    const pages = composerPages({ ...B, debut: '2026-11-23', fin: '2026-11-24' }, { code: 'T01' }, {})
    const n = pagesDesFiches(pages, B)
    expect(Object.keys(n).sort()).toEqual(['a', 'b'])
    expect(n.b).toBe(n.a + 1)
    // Au moins les pages de presentation et l'intercalaire des fiches avant la premiere.
    expect(n.a).toBeGreaterThan(pages.findIndex(p => p.cle === 'fiche-a') + 1)
  })
})
