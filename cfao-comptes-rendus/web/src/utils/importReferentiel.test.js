import { afterEach, describe, expect, it, vi } from 'vitest'
import { chiffresRapport, importerReferentiel, libelleAnomalie, rienAChanger } from './importReferentiel'

afterEach(() => vi.unstubAllGlobals())

const fichier = new Blob(['x'])

describe('import du référentiel', () => {
  it("fait un essai à blanc par défaut et n'envoie « appliquer » que sur demande", async () => {
    const appel = vi.fn(async () => ({ status: 200, ok: true, json: async () => ({ etat: 'essai' }) }))
    vi.stubGlobal('fetch', appel)
    expect(await importerReferentiel(fichier)).toEqual({ etat: 'essai' })
    const [route, options] = appel.mock.calls[0]
    expect(route).toBe('/cr-donnees/referentiel/import')
    expect(options.method).toBe('POST')
    expect(options.body.has('fichier')).toBe(true)
    expect(options.body.has('appliquer')).toBe(false)
    await importerReferentiel(fichier, { appliquer: true })
    expect(appel.mock.calls[1][1].body.get('appliquer')).toBe('1')
  })

  it("rend null quand l'accès est refusé", async () => {
    for (const status of [401, 403]) {
      vi.stubGlobal('fetch', vi.fn(async () => ({ status, ok: false })))
      expect(await importerReferentiel(fichier)).toBeNull()
    }
  })

  it('lève le message du service quand le fichier est refusé', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ status: 400, ok: false, json: async () => ({ erreur: 'colonne manquante' }) })))
    await expect(importerReferentiel(fichier)).rejects.toThrow('colonne manquante')
    vi.stubGlobal('fetch', vi.fn(async () => ({ status: 500, ok: false, json: async () => { throw new Error() } })))
    await expect(importerReferentiel(fichier)).rejects.toThrow('import impossible (500)')
  })

  it('traduit les anomalies connues et garde les autres telles quelles', () => {
    expect(libelleAnomalie('pays_inconnu')).toBe('Pays inconnu')
    expect(libelleAnomalie('autre_chose')).toBe('autre_chose')
  })
})

describe('rapport', () => {
  it('liste les compteurs, zéro quand le service ne les donne pas', () => {
    const c = chiffresRapport({ lignes_lues: 5, sessions_a_creer: 3 })
    expect(c[0]).toEqual(['Lignes lues', 5])
    expect(c[1]).toEqual(['Sessions à créer', 3])
    expect(c.at(-1)).toEqual(['Inscriptions à créer', 0])
  })
  it('ne propose rien à appliquer quand tout est inchangé', () => {
    expect(rienAChanger({ sessions_inchangees: 4 })).toBe(true)
    expect(rienAChanger({ inscriptions_a_creer: 1 })).toBe(false)
  })
})
