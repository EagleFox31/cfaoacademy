import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { issueRattachement, lireNonRattaches } from '../utils/comptesRendusAdmin'

// Donnees fictives : aucun compte reel, aucune base.
const { TableauHorsSession } = await import('./Administration.jsx')

const LIGNE = {
  brouillon: 7, ident: 'manuel-1', auteur: 'Marie Fictive', code: 'FOR-X1', intitule: 'Formation fictive',
  debut: '2026-01-05', fin: '2026-01-09', modifieLe: '2026-01-10T10:00:00Z',
  proposition: { session: 12, numero: 'SES-01' }, motif: '',
}
const rendre = props => renderToStaticMarkup(h(TableauHorsSession, {
  numeros: {}, enCours: null, message: '', charger: () => {}, lier: () => {}, saisir: () => {}, ...props,
}))

describe('comptes rendus non rattachés : le panneau selon son état', () => {
  it('en chargement, il annonce le chargement', () => {
    const html = rendre({ liste: undefined })
    expect(html).toContain('Comptes rendus non rattachés')
    expect(html).toMatch(/role="status"[^>]*>Chargement/)
  })
  it('refusé (null) ou sans compte rendu, il ne s’affiche pas', () => {
    expect(rendre({ liste: null })).toBe('')
    expect(rendre({ liste: [] })).toBe('')
  })
  it('en erreur (false), il le dit et propose de réessayer', () => {
    const html = rendre({ liste: false })
    expect(html).toContain('role="alert"')
    expect(html).toContain('La liste ne se charge pas.')
    expect(html).toContain('Réessayer')
  })
  it('chargé, il propose la session de même code et mêmes dates', () => {
    const html = rendre({ liste: [LIGNE], message: 'Compte rendu rattaché à la session SES-01.' })
    expect(html).toContain('Rattacher à SES-01')
    expect(html).toContain('Marie Fictive')
    expect(html).toContain('Compte rendu rattaché à la session SES-01.')
  })
  it('sans proposition, il montre le motif ; en cours, le bouton patiente', () => {
    const html = rendre({ liste: [{ ...LIGNE, proposition: null, motif: 'plusieurs sessions possibles : A, B' }] })
    expect(html).toContain('plusieurs sessions possibles : A, B')
    expect(rendre({ liste: [LIGNE], enCours: 7 })).toContain('Rattachement…')
  })
})

describe('comptes rendus non rattachés : lecture de la liste et issue d’un rattachement', () => {
  afterEach(() => vi.unstubAllGlobals())
  const repondre = (status, corps) => vi.stubGlobal('fetch', vi.fn(async () => ({
    status, ok: status < 400, json: async () => corps,
  })))

  it('la lecture rend la liste, null si refusée, une erreur sinon', async () => {
    repondre(200, { comptesRendus: [LIGNE] })
    expect(await lireNonRattaches()).toEqual([LIGNE])
    repondre(403, {})
    expect(await lireNonRattaches()).toBeNull()
    repondre(500, {})
    await expect(lireNonRattaches()).rejects.toThrow('500')
  })
  it('un rattachement réussi est une issue positive (la page recharge alors la liste) et nomme la session', async () => {
    const envoyer = vi.fn(async () => ({ session: 'SES-01' }))
    expect(await issueRattachement(7, { session: 12 }, envoyer))
      .toEqual({ ok: true, message: 'Compte rendu rattaché à la session SES-01.' })
    expect(envoyer).toHaveBeenCalledWith(7, { session: 12 })
  })
  it('un refus du service est une issue négative (la liste n’est pas rechargée) et donne sa raison', async () => {
    const envoyer = async () => { throw new Error('la session SES-01 a déjà son compte rendu') }
    expect(await issueRattachement(7, { numero: 'SES-01' }, envoyer))
      .toEqual({ ok: false, message: 'Rattachement refusé : la session SES-01 a déjà son compte rendu.' })
  })
})
