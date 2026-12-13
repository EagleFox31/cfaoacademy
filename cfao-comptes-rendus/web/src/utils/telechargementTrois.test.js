import { describe, expect, it, vi } from 'vitest'

vi.mock('./exportEvaluation', async orig => ({
  ...(await orig()),
  tamponEvaluation: vi.fn(async () => new Uint8Array([0x50, 0x4b, 3, 4, 255]).buffer),
}))

const { QUOI_TELECHARGEMENT, choixTelechargement, corpsAvecClasseur } = await import('./productionRapport')
const { versRapport } = await import('./adressesModule')

describe('les trois téléchargements (décision du 11/12)', () => {
  it('proposent le PowerPoint, la fiche Excel et les deux dans un .zip', () => {
    expect(choixTelechargement().map(c => c.quoi)).toEqual(QUOI_TELECHARGEMENT)
    expect(choixTelechargement().map(c => c.libelle))
      .toEqual(['Rapport PowerPoint', 'Fiche d’évaluation Excel', 'Les deux (.zip)'])
  })

  it('décrivent la fiche selon le type de formation', () => {
    expect(choixTelechargement({ type: 'certification' })[1].detail).toMatch(/Avis des stagiaires/)
    expect(choixTelechargement({ type: 'formation' })[1].detail).toMatch(/Notes des tests/)
    expect(choixTelechargement()[1].detail).toMatch(/classeur d’évaluation/)
  })

  it('joint la fiche Excel en base64 au corps du rapport, avec son nom', async () => {
    const b = { intitule: 'Formation fictive', debut: '2026-11-23', fin: '2026-11-24', participants: [] }
    const r = await corpsAvecClasseur({ pages: [{ diapo: 1 }] }, 'CR X', b, null)
    expect(r.pages).toEqual([{ diapo: 1 }])
    expect(r.nom).toBe('CR X')
    expect(r.classeur.contenu).toBe(btoa(String.fromCharCode(0x50, 0x4b, 3, 4, 255)))
    expect(r.classeur.nom).toMatch(/\.xlsx$/)
  })

  it('la page « Le rapport » reçoit le choix à lancer depuis la liste', () => {
    expect(versRapport('7', null, { telecharger: 'tout' })).toBe('/compte-rendu/7/rapport?telecharger=tout')
    expect(versRapport('7', null, { telecharger: true })).toBe('/compte-rendu/7/rapport?telecharger=1')
  })
})
