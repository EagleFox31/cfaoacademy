import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { CRITERES_FORMATION } from '../utils/satisfactionCfao'

// Donnees fictives : aucun compte reel, aucune base.
const etat = vi.hoisted(() => ({ pg: null }))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: { firstName: 'Marie', roles: ['trainer'] }, logout: () => {} }) }))
vi.mock('../hooks/usePageEvaluation', () => ({ default: () => etat.pg }))
vi.mock('../hooks/useClasseursEvaluation', () => ({
  default: () => ({
    menuClasseurs: () => [], exportEnCours: false, fichierImport: { current: null },
    importer: () => {}, importInfo: null, setImportInfo: () => {},
  }),
}))
vi.mock('../components/cr/AlertesCompteRendu', () => ({ default: () => null }))
vi.mock('../components/cr/CarteContexte', () => ({ default: ({ children }) => h('aside', null, children) }))
vi.mock('../components/cr/Confirmer', () => ({ default: () => null }))
vi.mock('../components/compte-rendu/SaisieCertification', () => ({ default: () => h('div', { 'data-certif': '' }) }))

const { default: EtapeNotes } = await import('./EtapeNotes.jsx')
const { default: EtapeAvis } = await import('./EtapeAvis.jsx')

const P = [
  { id: 'a', prenom: 'Awa', nom: 'Fictive' },
  { id: 'b', prenom: 'Bilal', nom: 'Exemple' },
  { id: 'c', prenom: 'Chloé', nom: 'Absente', present: false },
]
const NOTES = { entreeBrut: '10', sortieTheoBrut: '25', sortiePratBrut: '15' }
const plein = Object.fromEntries(CRITERES_FORMATION.map(c => [c.cle, 'satisfaisant']))
const ETAPES = [1, 2, 3, 4, 5].map(n => ({ disponible: true, court: n === 5 ? 'Le rapport' : `É${n}` }))

const rendre = (Page, chemin, { brouillon = {}, synthese = {}, lectureSeule = false, pret = true, ailleurs = null, etapes = ETAPES } = {}) => {
  const b = { participants: P, ...brouillon }
  etat.pg = {
    id: '42', b, pret, code: 'SES-01', titre: 'Formation fictive', statut: 'en_cours', etapes,
    pageCr: '/compte-rendu/42', depuis: null, fil: [], h1: { current: null }, entete: { current: null },
    enregistre: '', ailleurs, maj: () => {}, saisieA: null, lieu: { state: null },
    cr: {
      session: null, synthese: { saisis: 0, effectif: 2, complet: false, ...synthese }, erreurOuverture: null,
      lectureSeule, setPhase: () => {}, phase: 3, enregistreA: null, sauver: () => {},
    },
  }
  return renderToStaticMarkup(h(MemoryRouter, { initialEntries: [`/compte-rendu/42/${chemin}`] },
    h(Routes, null, h(Route, { path: `/compte-rendu/:id/${chemin}`, element: h(Page) }))))
}
const notes = o => rendre(EtapeNotes, 'notes', o)
const avis = o => rendre(EtapeAvis, 'avis', o)

describe('étape 4 · les notes des tests : rendu', () => {
  it('vide : le tableau des présents seulement, en saisie, outils et pied', () => {
    const html = notes()
    expect(html).toContain('Étape 4 sur 5 · Les notes des tests')
    expect(html).toContain('Awa Fictive')
    expect(html).not.toContain('Chloé')
    expect(html).toContain('Seuil de réussite')
    expect(html).toContain('Effacer toutes les notes')
    expect(html).toContain('Pas commencé')
    expect(html).toContain('href="/compte-rendu/42/avis"')
    expect(html).not.toContain('Synthèse des notes')
  })

  it('partiel : le verdict de chaque ligne, sans rang', () => {
    const html = notes({
      brouillon: { participants: [{ ...P[0], ...NOTES }, { ...P[1], entreeBrut: '8' }] },
      synthese: { saisis: 1, scoreFinal: 77 },
    })
    expect(html).toContain('1 sur 2')
    expect(html).toContain('crn-v--ok')
    expect(html).toContain('crn-in--manque')
    expect(html).not.toMatch(/rang|classement|1er/i)
  })

  it('complet : replié sur la synthèse, Voir et Modifier', () => {
    const html = notes({
      brouillon: { participants: [{ ...P[0], ...NOTES }, { ...P[1], ...NOTES }] },
      synthese: { saisis: 2, complet: true, scoreFinal: 77 },
    })
    expect(html).toContain('Synthèse des notes')
    expect(html).toContain('2/2')
    expect(html).toMatch(/>Voir</)
    expect(html).toMatch(/>Modifier</)
    expect(html).not.toContain('crn-tb')
  })

  it('en consultation : tableau désactivé, aucun outil de saisie, Excel en téléchargement', () => {
    const html = notes({ lectureSeule: true })
    expect(html).toContain('Les notes, en consultation')
    expect(html).toMatch(/<fieldset[^>]*disabled/)
    expect(html).not.toContain('Effacer toutes les notes')
    expect(html).not.toContain('Seuil de réussite')
    expect(html).toContain('crn-excel')
    expect(html).not.toContain('type="file"')
  })

  it('en saisie : Excel importe aussi (champ de fichier)', () => {
    expect(notes()).toContain('type="file"')
  })

  it('certification : la saisie par module remplace le tableau', () => {
    const html = notes({ brouillon: { type: 'certification' } })
    expect(html).toContain('data-certif')
    expect(html).not.toContain('crn-tb')
    expect(html).toContain('Recopiez la note de chaque module')
  })

  it('complet : « Modifier » annonce ce qu’il déplie', () => {
    const html = notes({
      brouillon: { participants: [{ ...P[0], ...NOTES }, { ...P[1], ...NOTES }] },
      synthese: { saisis: 2, complet: true, scoreFinal: 77 },
    })
    expect(html).toMatch(/aria-expanded="false" aria-controls="crn-corps"[^>]*>.*Modifier/)
  })

  it('aucun présent : un message, pas de tableau', () => {
    const html = notes({ brouillon: { participants: [P[2]] }, synthese: { effectif: 0 } })
    expect(html).toContain('Aucun stagiaire présent')
    expect(html).not.toContain('crn-tb')
  })

  it('en chargement : squelette ; étape non disponible : rien', () => {
    expect(notes({ pret: false })).toContain('crp-attente')
    expect(notes({ ailleurs: '/compte-rendu/42/jour' })).not.toContain('crn-tb')
  })
})

describe('étape 4 · l’avis des stagiaires : rendu', () => {
  it('vide : le premier stagiaire présent, rail, deux questionnaires, « Stagiaire suivant »', () => {
    const html = avis()
    expect(html).toContain('Étape 4 sur 5 · L’avis des stagiaires')
    expect(html).toContain('Questionnaire de Awa Fictive, 1 sur 2')
    expect(html).not.toContain('Chloé')
    expect(html).toMatch(/aria-pressed="true"[^>]*aria-label="Awa Fictive, pas commencé"/)
    expect(html).toContain('Sur la formation')
    expect(html).toContain('Facultatif')
    expect(html).toContain('Stagiaire suivant : Bilal Exemple')
    expect(html).not.toContain('Étape suivante')
  })

  it('partiel : ouvre le premier questionnaire à saisir, rail coché pour les saisis', () => {
    const html = avis({ brouillon: { satisfaction: { a: plein } } })
    expect(html).toContain('Questionnaire de Bilal Exemple, 2 sur 2')
    expect(html).toContain('crv-wb crv-wb--ok')
    expect(html).toContain('1 sur 2')
    // Dernier stagiaire : l'etape suivante.
    expect(html).toContain('aria-label="Étape suivante : Le rapport"')
    expect(html).not.toContain('>Stagiaire suivant')
  })

  it('complet : replié sur la synthèse, satisfaction arrondie, Étape suivante', () => {
    const html = avis({ brouillon: { satisfaction: { a: plein, b: plein } } })
    expect(html).toContain('Synthèse des questionnaires')
    expect(html).toContain('2/2')
    expect(html).toContain('75 %')
    expect(html).not.toContain('crv-rail')
    expect(html).toContain('Étape suivante')
  })

  it('en consultation : questionnaires désactivés, pas de bouton ×', () => {
    const html = avis({ lectureSeule: true, brouillon: { satisfaction: { a: { themes: 'moyen' } } } })
    expect(html).toContain('en consultation')
    expect(html).toMatch(/<fieldset[^>]*disabled/)
    expect(html).not.toContain('crv-rx')
  })

  it('structure : rail et questionnaires dans le bloc, titres h2 > h3 > h4', () => {
    const html = avis()
    // Du debut du bloc a sa balise fermante (la derniere avant le pied de la carte).
    const fin = html.lastIndexOf('</section>', html.indexOf('class="cre-pied"'))
    const bloc = html.slice(html.indexOf('aria-labelledby="crv-bloc"'), fin)
    expect(bloc).toContain('id="crv-corps"')
    expect(bloc).toContain('crv-rail')
    expect(bloc).toContain('crv-formation')
    expect(html).toMatch(/<h4 id="crv-formation"/)
    expect(html).not.toMatch(/<h2 id="crv-formation"/)
    expect(html).toContain('cra-pied')
  })

  it('aucun présent : un message, pas de rail', () => {
    const html = avis({ brouillon: { participants: [P[2]] } })
    expect(html).toContain('Aucun stagiaire présent')
    expect(html).not.toContain('crv-rail')
  })

  it('en chargement : squelette ; étape non disponible : rien', () => {
    expect(avis({ pret: false })).toContain('crp-attente')
    expect(avis({ ailleurs: '/compte-rendu/42/jour' })).not.toContain('crv-rail')
  })
})
