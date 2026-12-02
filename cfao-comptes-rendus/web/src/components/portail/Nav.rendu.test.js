import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({ user: null }))
vi.mock('../../lib/auth', () => ({
  useAuth: () => ({ user: auth.user, logout: () => {} }),
}))

const compte = roles => ({ firstName: 'Marie', lastName: 'Fictive', filiale: 'CFAO Sénégal', roles })

// PORTAIL_URL est lue au chargement du module : on le recharge après stubEnv.
async function rendre(user, { portail = '', chemin = '/' } = {}) {
  vi.stubEnv('VITE_PORTAIL_URL', portail)
  vi.resetModules()
  auth.user = user
  const { default: Nav } = await import('./Nav.jsx')
  return renderToStaticMarkup(h(MemoryRouter, { initialEntries: [chemin] }, h(Nav)))
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('barre du haut : rendu', () => {
  it('ne montre le journal des erreurs qu\'au superadmin', async () => {
    expect(await rendre(compte(['superadmin']))).toContain('Journal des erreurs')
    expect(await rendre(compte(['trainer']))).not.toContain('Journal des erreurs')
    expect(await rendre(compte(['admin_referentiel']))).not.toContain('Journal des erreurs')
  })

  it("ouvre l'administration à admin_referentiel et au superadmin seulement", async () => {
    for (const roles of [['admin_referentiel'], ['superadmin']]) {
      expect(await rendre(compte(roles))).toContain('href="/portail/administration"')
    }
    for (const roles of [['trainer'], ['lecteur_cr'], ['ki']]) {
      expect(await rendre(compte(roles))).not.toContain('/portail/administration')
    }
  })

  it('ne montre « Retour au portail » que si son adresse est fournie', async () => {
    expect(await rendre(compte(['trainer']))).not.toContain('Retour au portail')
    const html = await rendre(compte(['trainer']), { portail: 'https://portail.example' })
    expect(html).toContain('href="https://portail.example"')
    expect(html).toContain('Retour au portail')
  })

  it('décrit le menu du compte et le tiroir pour les lecteurs d\'écran', async () => {
    const html = await rendre(compte(['trainer']))
    const bouton = html.match(/<button[^>]*class="nav-user-btn"[^>]*>/)[0]
    expect(bouton).toContain('aria-expanded="false"')
    expect(bouton).not.toContain('aria-controls')
    expect(html).toContain('aria-label="Compte de Marie Fictive"')
    expect(html).not.toContain('role="menu')
    expect(html).not.toContain('aria-haspopup')
    const toggle = html.match(/<button[^>]*class="nav-toggle"[^>]*>/)[0]
    expect(toggle).toContain('aria-expanded="false"')
    const cible = toggle.match(/aria-controls="([^"]+)"/)[1]
    expect(html).toContain(`id="${cible}"`)
  })

  it('n\'affiche pas de badge de rôle pour un compte sans rôle connu', async () => {
    const html = await rendre(compte(['inconnu']))
    expect(html).not.toContain('nav-user-dropdown-role')
    expect(html).toContain('CFAO Sénégal')
  })

  it('donne les mêmes ancres de sections à tous les comptes', async () => {
    for (const roles of [['trainer'], ['lecteur_cr'], ['admin_referentiel']]) {
      const html = await rendre(compte(roles))
      for (const id of ['priorites', 'comptes-rendus', 'sessions-a-venir']) {
        expect(html).toContain(`href="/#${id}"`)
      }
      expect(html).not.toContain('À rédiger')
    }
  })

  it('n\'allume aucune section hors de l\'accueil', async () => {
    const html = await rendre(compte(['trainer']), { chemin: '/portail/compte-rendu/en-cours' })
    expect(html).not.toContain('aria-current="location"')
  })

  it('reste en mode « non connecté » sur la page de connexion', async () => {
    const html = await rendre(null, { chemin: '/connexion' })
    expect(html).toContain('Se connecter')
    expect(html).not.toContain('nav-toggle')
  })
})
