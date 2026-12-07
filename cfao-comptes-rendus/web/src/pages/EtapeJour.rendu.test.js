import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { MAX_PHOTOS_JOUR } from '../components/compte-rendu/EditeurJournee'

// Donnees fictives : aucun compte reel, aucune base.
const etat = vi.hoisted(() => ({ user: null, cr: null, joursAppel: null }))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: etat.user, logout: () => {} }) }))
vi.mock('../hooks/useCompteRendu', () => ({ default: () => etat.cr }))
vi.mock('../hooks/useJoursAppel', () => ({
  default: () => etat.joursAppel,
  sessionDAppel: b => (!b?.manuel && b?.sessionId ? String(b.sessionId) : null),
}))
vi.mock('../utils/photosService', () => ({
  usePhotosDuBrouillon: () => ({}), srcPhoto: p => p?.apercu, relancerPhoto: () => {},
}))
vi.mock('../components/cr/AlertesCompteRendu', () => ({ default: () => null }))
vi.mock('../components/cr/BlocAppel', () => ({
  default: ({ session, jour }) => h('section', { 'data-appel': `${session}|${jour}` }, 'L’appel'),
}))

const { default: EtapeJour } = await import('./EtapeJour.jsx')

// Lundi 23 au vendredi 27/11 ; aujourd'hui : mardi 24/11.
const SESSION = { codeSession: 'SES-01', moduleFormation: 'Formation fictive', debut: '2026-11-23', fin: '2026-11-27' }
const DATES = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27']
const APPELS = DATES.map(jour => ({ jour, inscrits: 3, renseignes: 0 }))
const TEXTES = { thematiques: ['A', 'B', 'C', 'D'], forts: ['Engagés'], ameliorations: ['Prérequis'] }

beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 10, 24, 10)) })
afterAll(() => { vi.useRealTimers() })

const rendre = ({
  n = '2', brouillon = {}, ouvert = true, lectureSeule = false, erreurOuverture = null, session = SESSION,
  joursAppel = APPELS, appelLu = true, atteinte = 2,
} = {}) => {
  etat.user = { firstName: 'Marie', lastName: 'Fictive', roles: ['trainer'] }
  etat.joursAppel = appelLu ? joursAppel : undefined
  etat.cr = {
    brouillon: { sessionId: '77', participants: [], parcours: 5, atteinte, ...brouillon },
    session, synthese: { complet: false, saisis: 0 }, ouvert, sessionChargee: true, erreurOuverture,
    lectureSeule, maj: () => {}, setPhase: () => {}, phase: Math.min(2, brouillon.atteinte ?? atteinte), enregistreA: null,
  }
  const chemin = `/compte-rendu/42/jour${n === null ? '' : `/${n}`}`
  return renderToStaticMarkup(h(MemoryRouter, { initialEntries: [chemin] },
    h(Routes, null,
      h(Route, { path: '/compte-rendu/:id/jour', element: h(EtapeJour) }),
      h(Route, { path: '/compte-rendu/:id/jour/:n', element: h(EtapeJour) }))))
}

const zones = html => [...html.matchAll(/<textarea class="crj-ta"[^>]*>([^<]*)<\/textarea>/g)].map(m => m[1])

describe('etape 3 · la page d’un jour : rendu', () => {
  it('montre le jour, l’appel, les trois textes, les photos, le sommaire et le jour suivant', () => {
    const html = rendre({ brouillon: { jours: { 1: TEXTES } } })
    expect(html).toContain('Jour 2 sur 5 · mardi 24/11')
    expect(html).toContain('data-appel="77|2026-11-24"')
    expect(html).toMatch(/Thématiques abordées.*Les points forts.*Les points d’amélioration/s)
    expect(zones(html)).toEqual(['', '', ''])
    expect(html).toContain('Reprendre le jour 1')
    expect(html).toContain(`Ne bloquent pas la journée · exigées pour le rapport · ${MAX_PHOTOS_JOUR} au plus`)
    expect(html).toContain('Photos du jour 2')
    expect(html).toContain('href="/compte-rendu/42/jour/3"')
    expect(html).toContain('aria-label="Jour suivant : jour 3, mercredi 25/11"')
    expect(html).toContain('Les journées')
    expect(html).toMatch(/aria-current="page"[^>]*>.*Jour 2 · 24\/11/s)
    expect(html).toContain('Revenir à SES-01')
  })

  it('un jour rédigé : ses textes, ligne par ligne ; pas de reprise de la veille', () => {
    const html = rendre({ brouillon: { jours: { 1: TEXTES, 2: TEXTES } } })
    expect(zones(html)[0]).toBe('A\nB\nC\nD')
    expect(html).not.toContain('Reprendre le jour 1')
  })

  it('compteur D6 : hors de 4 à 5 thématiques, en orange avec un message', () => {
    const html = rendre({ brouillon: { jours: { 2: { thematiques: ['A', 'B'] } } } })
    expect(html).toContain('crj-compte--hors')
    expect(html).toContain('2 / 4–5')
    expect(html).toContain('ajoutez-en quelques-unes')
    expect(rendre({ brouillon: { jours: { 2: TEXTES } } })).not.toContain('crj-compte--hors')
  })

  it('le dernier jour mène à l’étape 4', () => {
    const html = rendre({ n: '5' })
    expect(html).toContain('Étape suivante')
    expect(html).toContain('href="/portail/compte-rendu/nouveau?session=42&amp;etape=4"')
    expect(html).not.toContain('Jour suivant')
  })

  it('étape 3 non atteinte, session du référentiel : un jour commencé s’ouvre, pas les suivants', () => {
    const html = rendre({ atteinte: 1 })
    expect(html).toContain('Jour 2 sur 5')
    expect(html).not.toContain('Jour suivant')
    expect(html).toMatch(/crj-som-i--off[^>]*>.*Jour 3 · 25\/11/s)
    expect(rendre({ atteinte: 1, n: '3' })).not.toContain('crj-ta')
  })

  it('étape 3 non atteinte, saisie libre : la page ne s’ouvre pas', () => {
    const html = rendre({ atteinte: 1, brouillon: { manuel: true }, joursAppel: null })
    expect(html).not.toContain('crj-ta')
  })

  it('saisie libre : pas de bloc d’appel', () => {
    const html = rendre({ brouillon: { manuel: true }, joursAppel: null })
    expect(html).toContain('Jour 2 sur 5')
    expect(html).not.toContain('data-appel')
  })

  it('en consultation : textes en lecture, aucune action d’édition', () => {
    const html = rendre({ lectureSeule: true, brouillon: { jours: { 1: TEXTES } } })
    expect(html).toContain('readOnly=""'.toLowerCase())
    expect(html).not.toContain('Reprendre le jour 1')
    expect(html).not.toContain('Ajouter des photos')
    expect(html).toContain('Aucune photo.')
  })

  it(`à ${MAX_PHOTOS_JOUR} photos, plus de bouton d’ajout`, () => {
    const photos = Array.from({ length: MAX_PHOTOS_JOUR }, (_, i) => ({ id: `p${i}`, apercu: `blob:${i}` }))
    const html = rendre({ brouillon: { photos: { 'jour-2': photos } } })
    expect(html).toContain(`Retirer la photo ${MAX_PHOTOS_JOUR}`)
    expect(html).not.toContain('Ajouter des photos')
  })

  it('rang invalide ou hors de la session : renvoyée vers le jour par défaut, rien d’affiché', () => {
    expect(rendre({ n: 'x' })).not.toContain('crj-ta')
    expect(rendre({ n: '9' })).not.toContain('crj-ta')
  })

  it('sans rang, l’appel pas encore lu : on attend (squelette)', () => {
    const html = rendre({ n: null, appelLu: false })
    expect(html).toContain('Chargement de la journée')
    expect(html).not.toContain('crj-ta')
  })

  it('en chargement : squelette, pas de textes', () => {
    const html = rendre({ ouvert: false })
    expect(html).toContain('Chargement de la journée')
    expect(html).not.toContain('crj-ta')
  })

  it('appel en cours de lecture : un message d’attente, les textes restent là', () => {
    const html = rendre({ appelLu: false })
    expect(html).toContain('Chargement de l’appel…')
    expect(html).not.toContain('data-appel')
    expect(zones(html)).toHaveLength(3)
  })

  it('lecture de l’appel en échec : le motif et « Réessayer », les textes restent modifiables', () => {
    const html = rendre({ joursAppel: null })
    expect(html).toMatch(/role="alert"[^>]*>.*L’appel n’a pas pu être lu/s)
    expect(html).toContain('Réessayer')
    expect(html).not.toContain('data-appel')
    expect(zones(html)).toHaveLength(3)
  })

  it('jour absent de l’appel de la session : dit qu’aucun appel n’est prévu', () => {
    const html = rendre({ joursAppel: APPELS.slice(0, 1) })
    expect(html).toContain('Pas d’appel prévu ce jour')
    expect(html).not.toContain('data-appel')
  })

  it('saisie libre : aucun message d’appel', () => {
    const html = rendre({ brouillon: { manuel: true }, joursAppel: null })
    expect(html).not.toContain('L’appel n’a pas pu être lu')
    expect(html).not.toContain('Chargement de l’appel')
  })

  it('compte rendu introuvable : le motif et le retour, pas de squelette sans fin', () => {
    const html = rendre({ ouvert: false, erreurOuverture: 'Compte rendu introuvable.' })
    expect(html).toContain('Compte rendu introuvable.')
    expect(html).not.toContain('crm-squelette')
  })
})
