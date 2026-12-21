// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { LocaleProvider } from '../../context/LocaleProvider.jsx'
import fr from '../../i18n/locales/fr/centerHome.json'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } }

const { authMock, campagnesMock, catalogueMock, resumeMock } = vi.hoisted(() => ({
  authMock: vi.fn(), campagnesMock: vi.fn(), catalogueMock: vi.fn(),
  resumeMock: vi.fn(() => Promise.resolve({ years: [] })),
}))
vi.mock('../../hooks/useAuth', () => ({ default: () => authMock() }))
vi.mock('../../lib/needsApi.js', () => ({ needsApi: { campaigns: () => campagnesMock(), catalog: id => catalogueMock(id) } }))
vi.mock('../../lib/planningApi.js', () => ({ planningApi: { yearSummary: () => resumeMock() } }))
vi.mock('../../components/Nav', () => ({ default: () => <nav data-testid="nav" /> }))
vi.mock('../../components/Footer', () => ({ default: () => null }))
vi.mock('../../components/PortalDemoBar', () => ({ default: () => null }))
vi.mock('../../hooks/useSiteEffects', () => ({ default: () => {} }))
vi.mock('../../hooks/usePortalReveal', () => ({ default: () => {} }))
vi.mock('../../hooks/usePortalBackground', () => ({ default: () => {} }))
vi.mock('../../hooks/useBrandDetailEntrance.js', () => ({ default: () => {}, animateBrandDetailExit: async () => {} }))

const { default: Page } = await import('./CenterOffresPoleDetail.jsx')
const { default: CenterDirectorSections } = await import('./CenterDirectorSections.jsx')

const L = (family_key, code, brand_code = null, extra = {}) => ({
  id: code, family_key, code, title: `Titre ${code}`, title_en: `Title ${code}`, level_label: 'Junior',
  brand_code, brand_label: brand_code ? brand_code.toUpperCase() : null, sort_order: 0, ...extra,
})
const CATALOGUE_2027 = [
  L('techniques-motors', 'TFT01', 'toyota'),
  L('techniques-motors', 'BEV01', 'byd'),
  L('process-sav-motors', 'SAV01'),
  L('process-parts-motors', 'PART01', 'toyota'),
  L('process-sav-motors', 'SAV02', 'toyota', { sort_order: -1 }),
  L('techniques-equipment', 'JCB01', 'jcb'),
]

let racine = null
let hote = null
beforeEach(() => {
  localStorage.clear()
  authMock.mockReturnValue({ status: 'ready', user: { id: 'u1', roles: ['center_director'] } })
  campagnesMock.mockResolvedValue({ results: [{ id: 'c26', year: 2026 }, { id: 'c27', year: 2027 }] })
  catalogueMock.mockImplementation(id => Promise.resolve(id === 'c27' ? CATALOGUE_2027 : []))
})
afterEach(() => {
  act(() => racine?.unmount())
  hote?.remove()
  racine = hote = null
})

async function rendre(chemin, element = <Page />, motif = '/portail/centre/offres/:pole') {
  hote = document.createElement('div')
  document.body.appendChild(hote)
  racine = createRoot(hote)
  await act(async () => {
    racine.render(
      <LocaleProvider>
        <MemoryRouter initialEntries={[chemin]}>
          <Routes>
            <Route path={motif} element={element} />
            <Route path="/portail" element={<p data-testid="portail">portail</p>} />
          </Routes>
        </MemoryRouter>
      </LocaleProvider>,
    )
  })
  await act(async () => {})
}

const tableaux = () => [...hote.querySelectorAll('[data-testid^="offres-marque-"]')]
const codes = el => [...el.querySelectorAll('[data-testid="offres-ligne"] td:first-child')].map(td => td.textContent)

describe('Offres de formation d’un pôle (directeur du centre)', () => {
  it('organisation SAV Motors : catalogue le plus récent, un tableau par marque, colonne Domaine', async () => {
    await rendre('/portail/centre/offres/orga-motors')
    expect(catalogueMock).toHaveBeenCalledWith('c27')
    const page = hote.querySelector('[data-testid="offres-pole"]')
    expect(page.querySelector('h1').textContent).toBe(fr['dir_offres_pole_orga-motors'])
    expect(page.textContent).toContain('3 formations au catalogue 2027')
    const [toutes, toyota] = tableaux()
    expect(toutes.querySelector('h2').textContent).toBe(`${fr.dir_offres_toutes_marques}1`)
    expect(toyota.querySelector('img').getAttribute('alt')).toBe('TOYOTA')
    expect(codes(toyota)).toEqual(['SAV02', 'PART01'])
    expect([...toyota.querySelectorAll('th')].map(th => th.textContent)).toEqual(['Code', 'Formation', 'Domaine', 'Niveau'])
    expect([...toyota.querySelectorAll('tbody tr')].map(tr => tr.children[2].textContent)).toEqual(['SAV', 'Pièces'])
  })

  it('véhicules légers : pas de colonne Domaine, marques par ordre alphabétique', async () => {
    await rendre('/portail/centre/offres/vl')
    expect(tableaux().map(t => t.dataset.testid)).toEqual(['offres-marque-byd', 'offres-marque-toyota'])
    expect(tableaux()[0].querySelectorAll('th')).toHaveLength(3)
  })

  it('en anglais : le titre anglais de la formation', async () => {
    localStorage.setItem('cfao_locale_v1', 'en')
    await rendre('/portail/centre/offres/pl')
    expect(hote.querySelector('[data-testid="offres-ligne"]').children[1].textContent).toBe('Title JCB01')
  })

  it('conduite sans formation : « Aucune formation au catalogue 2027 », rien d’inventé', async () => {
    await rendre('/portail/centre/offres/conduite')
    expect(hote.querySelector('[data-testid="offres-aucune"]').textContent).toBe('Aucune formation au catalogue 2027')
    expect(tableaux()).toHaveLength(0)
  })

  it('catalogue injoignable : le dit', async () => {
    campagnesMock.mockRejectedValue(new Error('503'))
    await rendre('/portail/centre/offres/vl')
    expect(hote.querySelector('[role="alert"]').textContent).toBe(fr.dir_offres_erreur)
  })

  it('pôle inconnu ou autre profil : renvoyé au portail, sans appel', async () => {
    await rendre('/portail/centre/offres/inconnu')
    expect(hote.querySelector('[data-testid="portail"]')).toBeTruthy()
    act(() => racine.unmount())
    hote.remove()
    authMock.mockReturnValue({ status: 'ready', user: { id: 'u2', roles: ['training_coordinator'] } })
    await rendre('/portail/centre/offres/vl')
    expect(hote.querySelector('[data-testid="portail"]')).toBeTruthy()
    expect(campagnesMock).not.toHaveBeenCalled()
  })
})

describe('rubrique « Offres de formation » du portail directeur', () => {
  it('six cartes par pôle ; un pôle vide le dit, sans lien', async () => {
    await rendre('/vitrine', <CenterDirectorSections t={fr} access={{}} sections={['offres']} />, '/vitrine')
    const carte = id => hote.querySelector(`[data-testid="offres-${id}"]`)
    expect(hote.querySelectorAll('[data-testid^="offres-"]')).toHaveLength(6)
    expect(carte('vl').textContent).toContain(fr.dir_offres_pole_vl)
    expect(carte('vl').textContent).toContain('Catalogue 2027')
    expect(carte('vl').textContent).toContain(fr.dir_offres_cta)
    expect(carte('conduite').textContent).toContain('Aucune formation au catalogue 2027')
    expect(carte('conduite').textContent).not.toContain(fr.dir_offres_cta)
  })
})

describe('rubrique « Devis des filiales » : places attribuées face au contractuel', () => {
  it('contractuel connu : « 457 / 1 656 » et sa barre ; inconnu : les places seules', async () => {
    const an = (year, seats, contractual, status = 'DRAFT') =>
      ({ year, status, answered: 35, known: 35, needs: 0, seats, seats_offered: null, fill_rate: null, contractual })
    resumeMock.mockResolvedValueOnce({ years: [an(2027, 457, 1656), an(2026, 1481, null, 'FROZEN')] })
    await rendre('/vitrine', <CenterDirectorSections t={fr} access={{}} sections={['devis']} />, '/vitrine')
    const [c2027, c2026] = [...hote.querySelectorAll('.portal-card-anchor')]
    expect(c2027.textContent).toContain(fr.kpi_seats_contractual)
    expect(c2027.querySelector('.portal-kpi-total').textContent.replace(/\s/g, '')).toBe('/1656')
    const barre = c2027.querySelector('[role="progressbar"]')
    expect(barre.getAttribute('aria-valuenow')).toBe('28')
    expect(c2027.querySelector('.portal-kpi-barre--vide')).toBeTruthy() // la case voisine garde l'alignement
    expect(barre.parentElement.querySelector('.portal-kpi-barre-part').textContent.replace(/\s/g, '')).toBe('28%')
    expect(c2026.textContent).toContain(fr.kpi_seats)
    expect(c2026.querySelector('[role="progressbar"]')).toBeNull()
  })
})
