import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

// Donnees fictives : aucun compte reel, aucune base.
const etat = vi.hoisted(() => ({ pg: null }))
vi.mock('../lib/auth', () => ({ useAuth: () => ({ user: { firstName: 'Marie', roles: ['trainer'] }, logout: () => {} }) }))
vi.mock('../hooks/usePageEvaluation', () => ({ default: () => etat.pg }))
vi.mock('../components/cr/AlertesCompteRendu', () => ({ default: () => null }))
vi.mock('../components/cr/CarteContexte', () => ({ default: ({ children }) => h('aside', null, children) }))
vi.mock('../components/compte-rendu/ApercuReel', () => ({ default: ({ diapo }) => h('div', { 'data-diapo': diapo }) }))

const { default: EtapeRapport, lienEtape, actionSurPlace, boutonSurPlace } = await import('./EtapeRapport.jsx')
const { compteRenduTermine } = await import('../utils/pagesRapport')

const P = [{ id: 'a', prenom: 'Awa', nom: 'Fictive' }, { id: 'b', prenom: 'Bilal', nom: 'Exemple' }]
const ETAPES = [1, 2, 3, 4, 5].map(n => ({ disponible: true, court: `É${n}` }))

const rendre = ({ brouillon = {}, lectureSeule = false, pret = true, ailleurs = null, termine } = {}) => {
  const b = { participants: P, debut: '2026-11-23', fin: '2026-11-24', ...brouillon }
  etat.pg = {
    id: '42', b, pret, termine: termine ?? compteRenduTermine(b, { code: 'T01' }), code: 'SES-01', titre: 'Formation fictive', statut: 'en_cours', etapes: ETAPES,
    pageCr: '/compte-rendu/42', depuis: null, fil: [], h1: { current: null }, entete: { current: null },
    enregistre: '', ailleurs, maj: () => {}, saisieA: null, lieu: { state: null, search: '' },
    photos: { aTransmettre: {}, refs: {} },
    cr: { session: { code: 'T01' }, synthese: {}, erreurOuverture: null, lectureSeule, enregistreA: null },
  }
  return renderToStaticMarkup(h(MemoryRouter, { initialEntries: ['/compte-rendu/42/rapport'] },
    h(Routes, null, h(Route, { path: '/compte-rendu/:id/rapport', element: h(EtapeRapport) }))))
}

describe('étape 5 · le rapport : rendu', () => {
  it('formateur : pages numérotées, badges, actions, sommaire et pied', () => {
    const html = rendre()
    expect(html).toContain('Étape 5 sur 5 · Le rapport')
    expect(html).toContain('Page 1</span> · Page de garde')
    expect(html).toContain('Les pages du rapport')
    expect(html).toContain('À compléter')
    expect(html).toContain('Prête')
    expect(html).toContain('role="switch"')
    expect(html).toContain('Modifier titre et dates (étape 1)')
    expect(html).toContain('href="/compte-rendu/42/formation"')
    expect(html).toContain('data-surplace="couverture"')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain('aria-label="Modifier le sous-titre, sur place"')
    expect(html).not.toContain('etape=5&amp;page=')
    expect(html).not.toContain('crr-ed')
    expect(html).toContain('Marquer comme terminé')
    expect(html).toContain('aria-disabled="true"')
    expect(html).toMatch(/aria-haspopup="true"[^>]*>Télécharger<span class="cr-menu-chevron"/)
    expect(html).toContain('Revenir à SES-01')
    expect(html).toContain('data-diapo="1"')
    expect(html).toContain('<p class="crr-manque">À compléter : ')
    expect(html).not.toContain('tabindex="0"')
    expect(html).toContain('<h2 class="crm-vh" id="crr-sec-couverture">La couverture</h2>')
    expect(html).not.toContain('#crr-null')
  })

  it('lecteur : ni actions, ni interrupteurs, ni « Marquer comme terminé »', () => {
    const html = rendre({ lectureSeule: true })
    expect(html).not.toContain('role="switch"')
    expect(html).not.toContain('(étape 1)')
    expect(html).not.toContain('Marquer comme terminé')
    expect(html).toMatch(/aria-haspopup="true"[^>]*>Télécharger<span class="cr-menu-chevron"/)
  })

  it('section retirée : carte pointillée sans numéro, sommaire « retirée »', () => {
    const html = rendre({ brouillon: { parties: { objectifs: false } } })
    expect(html).toContain('crr-off')
    expect(html).toContain('retirée du rapport (1 page)')
    expect(html).toContain('>retirée<')
  })

  it('terminé : badge Terminé, plus de « Marquer comme terminé »', () => {
    const html = rendre({ brouillon: { termineLe: '2026-11-25T10:00:00Z' }, termine: true })
    expect(html).toContain('Terminé')
    expect(html).not.toContain('Marquer comme terminé')
  })

  it('date de fin posée mais pages à compléter : reste en cours (règle du hook)', () => {
    const html = rendre({ brouillon: { termineLe: '2026-11-25T10:00:00Z' } })
    expect(html).toContain('Marquer comme terminé')
  })

  it('chargement : squelette ; étape indisponible : redirection', () => {
    expect(rendre({ pret: false })).toContain('crm-squelette')
    // Rien de la page n'est rendu : la redirection seule.
    expect(rendre({ ailleurs: '/compte-rendu/42' })).toBe('')
  })
})

describe('liens et actions d’une page', () => {
  it('chaque page mène à l’étape où se saisit ce qu’elle montre', () => {
    expect(lienEtape('42', 'objectifs').vers).toBe('/compte-rendu/42/objectifs')
    expect(lienEtape('42', 'jour-2').vers).toBe('/compte-rendu/42/jour/2')
    expect(lienEtape('42', 'fiche-a').vers).toBe('/compte-rendu/42/notes')
    expect(lienEtape('42', 'satisfaction').vers).toBe('/compte-rendu/42/avis')
    expect(lienEtape('42', 'cloture')).toBeNull()
  })

  it('« Rédiger » ou « Ajouter » en primaire seulement quand manque ce que l’action remplit', () => {
    expect(actionSurPlace('fiche-a', ['l’appréciation'])).toEqual({ libelle: 'Rédiger l’appréciation', primaire: true })
    expect(actionSurPlace('fiche-a', ['les notes (étape 4)'])).toEqual({ libelle: 'Modifier l’appréciation', primaire: false })
    expect(actionSurPlace('jour-1', ['les photos'])).toEqual({ libelle: 'Ajouter les photos', primaire: true })
    expect(actionSurPlace('jour-1', ['les points forts']).libelle).toBe('Modifier les photos')
    expect(actionSurPlace('participants', ['la photo de groupe']).libelle).toBe('Ajouter les photos')
    expect(actionSurPlace('participants', ['les stagiaires']).libelle).toBe('Modifier les photos')
    expect(actionSurPlace('couverture', ['le lieu'])).toEqual({ libelle: 'Modifier le sous-titre', primaire: false })
    expect(actionSurPlace('bilan', ['le bilan'])).toEqual({ libelle: 'Rédiger le bilan', primaire: true })
    expect(actionSurPlace('bilan', [])).toEqual({ libelle: 'Modifier le bilan', primaire: false })
    expect(actionSurPlace('objectifs', ['les objectifs'])).toBeNull()
  })
})

describe('boutonSurPlace : une page à la fois', () => {
  const action = { libelle: 'Rédiger le bilan', primaire: true }
  it('rien d’ouvert : actif, infobulle « Sur place »', () => {
    const b = boutonSurPlace('bilan', action, null)
    expect(b).toMatchObject({ libelle: 'Rédiger le bilan', nom: 'Rédiger le bilan, sur place', actif: true, ouvert: false })
    expect(b.infobulle).toMatch(/^Sur place : le bilan\./)
  })
  it('la page ouverte devient « En modification »', () => {
    expect(boutonSurPlace('bilan', action, 'bilan')).toMatchObject({
      libelle: 'En modification', nom: 'En modification : le bilan', actif: true, ouvert: true,
    })
  })
  it('une autre page ouverte : inactif, avec la raison', () => {
    expect(boutonSurPlace('bilan', action, 'couverture')).toMatchObject({
      actif: false, ouvert: false, infobulle: 'Une page à la fois : enregistrez ou annulez d’abord la page en cours.',
    })
  })
  it('pas d’action sur place : pas de bouton', () => {
    expect(boutonSurPlace('objectifs', null, null)).toBeNull()
  })
})
