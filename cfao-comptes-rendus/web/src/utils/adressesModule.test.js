import { describe, expect, it } from 'vitest'
import { matchRoutes } from 'react-router-dom'
import { REDIRECTIONS, clicSimple, versAvis, versEtape, versJourDAppel, versPageCompteRendu, versPageDEtape, versRapport } from './adressesModule'
import { lireEtat } from './listeComptesRendus'

describe('anciennes adresses', () => {
  it('chaque ancienne liste ouvre le bon onglet', () => {
    const onglet = a => lireEtat(new URL(REDIRECTIONS[a], 'http://x').search).onglet
    expect(onglet('/portail/compte-rendu/en-cours')).toBe('en-cours')
    expect(onglet('/portail/compte-rendu/a-documenter')).toBe('a-rediger')
    expect(onglet('/portail/compte-rendu/mes-rapports')).toBe('termines')
    expect(onglet('/portail/compte-rendu')).toBe('en-cours')
  })
})

describe('assistant et anciennes adresses d etape', () => {
  it('chaque etape mene a sa page ; le reste est ignore', () => {
    expect(versPageDEtape('42', '?etape=1')).toBe('/compte-rendu/42/formation')
    expect(versPageDEtape('42', '?etape=2&x=y')).toBe('/compte-rendu/42/objectifs')
    expect(versPageDEtape('42', '?etape=3')).toBe('/compte-rendu/42/jour')
    expect(versPageDEtape('42', '?etape=4')).toBe('/compte-rendu/42/notes')
    expect(versPageDEtape('42', '?etape=5')).toBe('/compte-rendu/42/rapport')
    expect(versPageDEtape('S 1', '?etape=9')).toBe('/compte-rendu/S%201')
    expect(versPageDEtape('42', '?etape=0')).toBe('/compte-rendu/42')
  })
  it('telecharger mene au rapport, quelle que soit l etape', () => {
    expect(versPageDEtape('42', '?telecharger=1')).toBe('/compte-rendu/42/rapport?telecharger=1')
    expect(versPageDEtape('42', '?etape=2&telecharger=1')).toBe('/compte-rendu/42/rapport?telecharger=1')
    expect(versPageDEtape('42', '?etape=5&page=fiche-a&telecharger=1'))
      .toBe('/compte-rendu/42/rapport?page=fiche-a&telecharger=1')
  })
  it('la route /compte-rendu/:id reconnait l identifiant', () => {
    const m = matchRoutes([{ path: '/compte-rendu/:id' }], '/compte-rendu/abc%20d')
    expect(m[0].params.id).toBe('abc d')
  })
})

describe('versPageCompteRendu', () => {
  it('mene l assistant ouvert sur une session a la page du compte rendu', () => {
    expect(versPageCompteRendu('?session=SES%2F1')).toBe('/compte-rendu/SES%2F1')
  })
  it('mene chaque etape a sa page, l etape 1 comprise ; l assistant ne garde que l absence de session', () => {
    expect(versPageCompteRendu('?session=1&etape=3')).toBe('/compte-rendu/1/jour')
    expect(versPageCompteRendu('?session=1&etape=5&page=fiche-a')).toBe('/compte-rendu/1/rapport?page=fiche-a')
    expect(versPageCompteRendu('?session=1&telecharger=1')).toBe('/compte-rendu/1/rapport?telecharger=1')
    expect(versPageCompteRendu('?session=1&etape=1&telecharger=1')).toBe('/compte-rendu/1/rapport?telecharger=1')
    expect(versPageCompteRendu('?session=1&etape=1')).toBe('/compte-rendu/1/formation')
    expect(versPageCompteRendu('?etape=2')).toBeNull()
    expect(versPageCompteRendu('')).toBeNull()
  })
})

describe('adresse d une etape', () => {
  it('chaque etape a sa page', () => {
    expect(versEtape('S 1', 1)).toBe('/compte-rendu/S%201/formation')
    expect(versEtape('42', 2)).toBe('/compte-rendu/42/objectifs')
    expect(versEtape('42', 3)).toBe('/compte-rendu/42/jour')
    expect(versEtape('42', 3, 2)).toBe('/compte-rendu/42/jour/2')
    expect(versEtape('42', 3, 0)).toBe('/compte-rendu/42/jour')
    expect(versEtape('42', 4, 2)).toBe('/compte-rendu/42/notes')
    expect(versAvis('S 1')).toBe('/compte-rendu/S%201/avis')
    expect(versEtape('42', 5)).toBe('/compte-rendu/42/rapport')
  })
})

describe('clicSimple', () => {
  it('clic gauche nu : pris en charge par la page', () => expect(clicSimple({ button: 0 })).toBe(true))
  it('nouvel onglet ou fenetre : laisse au navigateur', () => {
    for (const e of [{ button: 1 }, { button: 0, ctrlKey: true }, { button: 0, metaKey: true }, { button: 0, shiftKey: true }, { button: 0, altKey: true }]) {
      expect(clicSimple(e)).toBe(false)
    }
  })
})

describe('ancienne page d appel → page du jour', () => {
  const JOURS = ['2026-11-23', '2026-11-24', '2026-11-25'].map(jour => ({ jour }))
  it('sans jour : la page du jour choisit ou reprendre, sans lecture', () => {
    expect(versJourDAppel('42', undefined)).toBe('/compte-rendu/42/jour')
  })
  it('une date de la session : son rang', () => {
    expect(versJourDAppel('42', '2026-11-24', JOURS)).toBe('/compte-rendu/42/jour/2')
    expect(versJourDAppel('4 2', '2026-11-23', JOURS)).toBe('/compte-rendu/4%202/jour/1')
  })
  it('une date valide attend la lecture des jours', () => {
    expect(versJourDAppel('42', '2026-11-24', undefined)).toBeNull()
  })
  it('date hors session, illisible ou lecture en echec : la page du compte rendu', () => {
    expect(versJourDAppel('42', '2026-12-01', JOURS)).toBe('/compte-rendu/42')
    expect(versJourDAppel('42', 'demain', undefined)).toBe('/compte-rendu/42')
    expect(versJourDAppel('42', '2026-11-24', null)).toBe('/compte-rendu/42')
    expect(versJourDAppel('42', '2026-11-24', [])).toBe('/compte-rendu/42')
  })
})

describe('versRapport', () => {
  it('ouvre sur une page sure et demande le telechargement', () => {
    expect(versRapport('42')).toBe('/compte-rendu/42/rapport')
    expect(versRapport('42', 'fiche-a')).toBe('/compte-rendu/42/rapport?page=fiche-a')
    expect(versRapport('42', 'x<y')).toBe('/compte-rendu/42/rapport')
    expect(versRapport('42', null, { telecharger: true })).toBe('/compte-rendu/42/rapport?telecharger=1')
    expect(versRapport('42', 'fiche-a', { telecharger: true })).toBe('/compte-rendu/42/rapport?page=fiche-a&telecharger=1')
  })
})
