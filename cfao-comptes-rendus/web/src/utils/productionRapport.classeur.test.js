import { describe, expect, it, vi } from 'vitest'

// Donnees fictives : la fiche Excel est remplacee par un tampon de taille choisie.
const taille = vi.hoisted(() => ({ octets: 10 }))
vi.mock('./exportEvaluation', () => ({
  nomFichier: () => 'Evaluation FOR-X1.xlsx',
  tamponEvaluation: async () => new Uint8Array(taille.octets),
}))
const { CLASSEUR_MAX_OCTETS, corpsAvecClasseur } = await import('./productionRapport')

describe('le rapport accompagné de la fiche Excel', () => {
  it('joint la fiche en base64, sous son nom', async () => {
    taille.octets = 3
    const corps = await corpsAvecClasseur({ pages: [] }, 'Rapport', {}, {})
    expect(corps.classeur).toEqual({ nom: 'Evaluation FOR-X1.xlsx', contenu: 'AAAA' })
    expect(corps.nom).toBe('Rapport')
  })
  it('refuse une fiche de plus de 5 Mo avant tout envoi', async () => {
    taille.octets = CLASSEUR_MAX_OCTETS + 1
    await expect(corpsAvecClasseur({ pages: [] }, 'Rapport', {}, {})).rejects.toThrow('fiche Excel trop lourde : 5 Mo au plus')
  })
})
