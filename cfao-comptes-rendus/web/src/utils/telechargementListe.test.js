import { describe, expect, it, vi } from 'vitest'
import { preparerDepuisLaListe, rapportDepuisBrouillon } from './telechargementListe'
import { corpsDuRapport } from './productionRapport'
import { compteRenduTermine, composerPages } from './pagesRapport'

// Le detail des pages a remplir est teste avec `pagesRapport` : ici, termine
// par defaut, sauf le cas du compte rendu rouvert.
vi.mock('./pagesRapport', async orig => ({ ...(await orig()), compteRenduTermine: vi.fn(() => true) }))
import { sessionDuRapport, syntheseDu } from './brouillonSession'
import { photosATransmettre, refsConservees } from './photosService'

// Noms fictifs.
const B = {
  sessionId: '42', codeFormation: 'TST01', intitule: 'Formation fictive',
  debut: '2026-11-23', fin: '2026-11-24', termineLe: '2026-11-25T10:00:00Z', modifieLe: '2026-11-25T10:00:00Z',
  participants: [{ id: 'a', nom: 'Fictif', prenom: 'Alain', present: true }],
}
const CONNUE = { id: '42', code: 'TST01-S1', formateur: 'Formateur Fictif' }

describe('rapportDepuisBrouillon : le même PowerPoint que la page', () => {
  it('produit le corps de la page « Le rapport » et le nom du fichier', () => {
    const r = rapportDepuisBrouillon(B, CONNUE)
    const session = sessionDuRapport(B, CONNUE)
    const synthese = syntheseDu(B)
    expect(r.repli).toBeUndefined()
    expect(r.corps).toEqual(corpsDuRapport({ pages: composerPages(B, session, synthese), brouillon: B, session, synthese, refsPhotos: {} }))
    expect(r.corps.pages.length).toBeGreaterThan(0)
    expect(r.nom).toBe('Compte rendu formation Formation fictive du 23-24.11.26')
  })

  it('ne modifie pas le compte rendu', () => {
    const copie = structuredClone(B)
    rapportDepuisBrouillon(copie, CONNUE)
    expect(copie).toEqual(B)
  })

  it('renvoie à la page sans compte rendu ou sans session lue', () => {
    expect(rapportDepuisBrouillon(null, CONNUE)).toEqual({ repli: 'introuvable' })
    expect(rapportDepuisBrouillon(B, null)).toEqual({ repli: 'session' })
  })

  it('un compte rendu rouvert depuis l’affichage de la liste renvoie à la page', () => {
    compteRenduTermine.mockReturnValueOnce(false)
    expect(rapportDepuisBrouillon(B, CONNUE)).toEqual({ repli: 'termine' })
  })

  it('une saisie manuelle se passe de session', () => {
    const manuel = { ...B, sessionId: undefined, manuel: true }
    expect(rapportDepuisBrouillon(manuel, null).corps.pages.length).toBeGreaterThan(0)
  })

  it('une photo que le serveur ne conserve pas encore renvoie à la page', () => {
    const local = { ...B, photoGroupe: { id: 'g', apercu: 'blob:x' } }
    expect(rapportDepuisBrouillon(local, CONNUE)).toEqual({ repli: 'photos' })
    const conservee = { ...B, photoGroupe: { id: 'g', apercu: 'blob:x', ref: 'r-g' } }
    expect(rapportDepuisBrouillon(conservee, CONNUE).repli).toBeUndefined()
  })
})

describe('photos du brouillon', () => {
  it('rassemble rubriques, portraits, groupe et stagiaires ; ne garde que les identifiants serveur', () => {
    const b = {
      photos: { jour1: [{ id: 'p1', ref: 'r1' }] },
      formateurs: [{ portrait: { id: 'f', apercu: 'blob:f' } }],
      photoGroupe: { id: 'g', ref: 'rg' },
      participants: [{ id: 'a', photo: { id: 's', ref: 'rs' } }, { id: 'b' }],
    }
    const photos = photosATransmettre(b)
    expect(Object.keys(photos).sort()).toEqual(['groupe', 'jour1', 'portraits', 'stagiaires'])
    expect(refsConservees(photos)).toEqual({ p1: 'r1', g: 'rg', s: 'rs' })
  })
})

describe('preparerDepuisLaListe', () => {
  it('prend la session dans la liste sans appeler le service', async () => {
    const session = vi.fn()
    const r = await preparerDepuisLaListe('42', [CONNUE], { lire: async () => B, session })
    expect(session).not.toHaveBeenCalled()
    expect(r.corps.pages.length).toBeGreaterThan(0)
    // De quoi produire aussi la fiche Excel : le brouillon et sa session.
    expect(r.brouillon).toBe(B)
    expect(r.session.code).toBe('TST01-S1')
  })

  it('demande au service une session du référentiel absente de la liste', async () => {
    const session = vi.fn(async () => CONNUE)
    const r = await preparerDepuisLaListe('42', [], { lire: async () => B, session })
    expect(session).toHaveBeenCalledWith('42')
    expect(r.repli).toBeUndefined()
  })

  it('se replie sur la page quand la lecture ou la session échoue', async () => {
    expect(await preparerDepuisLaListe('42', [], { lire: async () => { throw new Error('x') } })).toEqual({ repli: 'lecture' })
    expect(await preparerDepuisLaListe('42', [], { lire: async () => null })).toEqual({ repli: 'introuvable' })
    const echec = async () => { throw new Error('503') }
    expect(await preparerDepuisLaListe('42', [], { lire: async () => B, session: echec }))
      .toEqual({ repli: 'session', brouillon: B, session: null })
  })
})

describe('sessionDuRapport : la session des pages et du PowerPoint', () => {
  it('référentiel : le brouillon complété par la session connue', () => {
    const s = sessionDuRapport(B, CONNUE)
    expect(s.code).toBe('TST01-S1')
    expect(s.codeFormation).toBe('TST01')
    expect(s.moduleFormation).toBe('Formation fictive')
  })
  it('saisie manuelle : le brouillon seul', () => {
    expect(sessionDuRapport({ ...B, manuel: true }, CONNUE).code).toBeUndefined()
  })
  it('planning d’essai : la session connue telle quelle, sinon rien', () => {
    const essai = { ...B, sessionId: 'S-ESSAI' }
    expect(sessionDuRapport(essai, { id: 'S-ESSAI', code: 'E1' })).toEqual({ id: 'S-ESSAI', code: 'E1' })
    expect(sessionDuRapport(essai, null)).toBeNull()
  })
})
