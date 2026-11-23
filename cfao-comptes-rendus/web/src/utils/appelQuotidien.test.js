import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  aujourdhuiIso, enregistrerAppel, ErreurAppel, garderSaisie, jourCourt, jourParDefaut, lireAppel,
  lireJours, lireSaisie, messageAppel, oublierSaisie, saisieUtile, tousPresents, validerAppel, vueAppel,
} from './appelQuotidien'

const APPEL = {
  session: '7', jour: '2026-03-10', etat: 'en_cours', revision: 2, aVenir: false,
  inscrits: [
    { id: '1', nom: 'KONE', prenom: 'Zoé', pays: 'RCI', statut: 'present' },
    { id: '2', nom: 'ZOLA', prenom: 'Max', pays: 'Atlantide', statut: null },
    { id: '3', nom: 'DUPONT', prenom: 'Alice', pays: 'Cameroun', statut: null },
  ],
}

function magasin(m = new Map()) {
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
  }
}

let appels
let reponse

beforeEach(() => {
  appels = []
  reponse = { status: 200, corps: APPEL }
  vi.stubGlobal('localStorage', magasin())
  vi.stubGlobal('fetch', async (url, options = {}) => {
    appels.push({ url, ...options })
    if (reponse instanceof Error) throw reponse
    return { ok: reponse.status < 400, status: reponse.status, json: async () => reponse.corps }
  })
})

afterEach(() => vi.unstubAllGlobals())

describe('appels a l’API', () => {
  it('lit les jours de la session', async () => {
    reponse = { status: 200, corps: { jours: [{ jour: '2026-03-09', etat: 'valide' }] } }
    expect(await lireJours('7')).toEqual([{ jour: '2026-03-09', etat: 'valide' }])
    expect(appels[0].url).toMatch(/cr-donnees\/sessions\/7\/appels$/)
    expect(appels[0].credentials).toBe('same-origin')
  })

  it('rend une liste vide si la reponse n’a pas de jours', async () => {
    reponse = { status: 200, corps: {} }
    expect(await lireJours('7')).toEqual([])
  })

  it('lit, enregistre puis valide un jour', async () => {
    await lireAppel('7', '2026-03-10')
    await enregistrerAppel('7', '2026-03-10', 2, { 2: 'absent' })
    await validerAppel('7', '2026-03-10', 3)
    expect(appels[0].url).toMatch(/appels\/2026-03-10$/)
    expect(appels[1].method).toBe('PUT')
    expect(JSON.parse(appels[1].body)).toEqual({ revision: 2, statuts: { 2: 'absent' } })
    expect(appels[2].url).toMatch(/appels\/2026-03-10\/validation$/)
    expect(appels[2].method).toBe('POST')
    expect(JSON.parse(appels[2].body)).toEqual({ revision: 3 })
  })

  it('un conflit rend le code et la copie du serveur', async () => {
    reponse = { status: 409, corps: { erreur: 'x', code: 'conflit', appel: { ...APPEL, revision: 3 } } }
    const e = await enregistrerAppel('7', '2026-03-10', 2, {}).catch(x => x)
    expect(e).toBeInstanceOf(ErreurAppel)
    expect(e.statut).toBe(409)
    expect(e.code).toBe('conflit')
    expect(e.appel.revision).toBe(3)
    expect(e.message).toMatch(/quelqu’un d’autre/)
  })

  it('une coupure reseau devient une erreur de statut 0', async () => {
    reponse = new TypeError('Failed to fetch')
    const e = await lireAppel('7', '2026-03-10').catch(x => x)
    expect(e.statut).toBe(0)
    expect(e.message).toMatch(/restent sur cet appareil/)
  })

  it('un corps illisible n’empeche pas l’erreur', async () => {
    reponse = { status: 500, corps: undefined }
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 500, json: async () => { throw new Error('vide') } }))
    const e = await lireJours('7').catch(x => x)
    expect(e.statut).toBe(500)
  })
})

describe('messageAppel', () => {
  it('le code prime sur le statut', () => {
    expect(messageAppel(400, 'jour_a_venir')).toMatch(/jour à venir/)
    expect(messageAppel(400, 'incomplet')).toMatch(/Chaque stagiaire/)
    expect(messageAppel(409, 'appel_valide')).toMatch(/déjà été validé/)
  })
  it('a defaut, le statut HTTP', () => {
    expect(messageAppel(403)).toMatch(/ne faites pas l’appel/)
    expect(messageAppel(404)).toMatch(/ne fait pas partie/)
    expect(messageAppel(401)).toMatch(/reconnectez/)
    expect(messageAppel(502)).toMatch(/ne répond pas/)
  })
})

describe('saisie gardee sur l’appareil', () => {
  it('garde, relit puis oublie', () => {
    garderSaisie('7', '2026-03-10', { 2: 'absent' })
    expect(lireSaisie('7', '2026-03-10')).toEqual({ 2: 'absent' })
    expect(lireSaisie('7', '2026-03-11')).toEqual({})
    oublierSaisie('7', '2026-03-10')
    expect(localStorage.getItem('cfao-appel:7:2026-03-10')).toBeNull()
  })

  it('une valeur corrompue ou un stockage indisponible rend une saisie vide', () => {
    localStorage.setItem('cfao-appel:7:2026-03-10', '[1,2')
    expect(lireSaisie('7', '2026-03-10')).toEqual({})
    localStorage.setItem('cfao-appel:7:2026-03-10', '[1,2]')
    expect(lireSaisie('7', '2026-03-10')).toEqual({})
    vi.stubGlobal('localStorage', { getItem() { throw new Error('bloque') }, setItem() { throw new Error('plein') } })
    expect(lireSaisie('7', '2026-03-10')).toEqual({})
    expect(() => garderSaisie('7', '2026-03-10', { 1: 'absent' })).not.toThrow()
  })
})

describe('calculs de l’ecran', () => {
  it('saisieUtile ne garde que les vrais changements', () => {
    const saisie = { 1: 'present', 2: 'absent', 3: null, 99: 'present' }
    expect(saisieUtile(APPEL, saisie)).toEqual({ 2: 'absent' })
    expect(saisieUtile(APPEL, { 1: null })).toEqual({ 1: null })
    expect(saisieUtile(undefined, saisie)).toEqual({})
  })

  it('vueAppel applique la saisie et compte les restants', () => {
    const vue = vueAppel(APPEL, { 2: 'retard' })
    expect(vue.inscrits.map(i => [i.id, i.statut, i.modifie]))
      .toEqual([['1', 'present', false], ['2', 'retard', true], ['3', null, false]])
    expect(vue.restants).toBe(1)
    expect(vueAppel(APPEL, { 1: null }).restants).toBe(3)
    expect(vueAppel(undefined, {})).toEqual({ inscrits: [], restants: 0 })
  })

  it('tousPresents ne touche que les stagiaires sans statut', () => {
    expect(tousPresents(APPEL, { 2: 'absent' })).toEqual({ 2: 'absent', 3: 'present' })
    expect(tousPresents(APPEL, { 1: null })).toEqual({ 1: 'present', 2: 'present', 3: 'present' })
  })

  it('jourParDefaut : aujourd’hui, sinon le dernier jour passe, sinon le premier', () => {
    const jours = ['2026-03-09', '2026-03-10', '2026-03-11'].map(jour => ({ jour }))
    expect(jourParDefaut(jours, '2026-03-10')).toBe('2026-03-10')
    expect(jourParDefaut(jours, '2026-03-14')).toBe('2026-03-11')
    expect(jourParDefaut(jours, '2026-03-01')).toBe('2026-03-09')
    expect(jourParDefaut([], '2026-03-10')).toBeNull()
    expect(jourParDefaut(undefined, '2026-03-10')).toBeNull()
  })

  it('formate les dates', () => {
    expect(jourCourt('2026-03-09')).toMatch(/^lun\.? 09\/03$/)
    expect(aujourdhuiIso(new Date(2026, 2, 9, 23, 30))).toBe('2026-03-09')
  })
})
