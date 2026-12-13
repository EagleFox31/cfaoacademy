import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import EditionSurPlace from './EditionSurPlace.jsx'

// Donnees fictives : aucun compte reel, aucune base.
const rendre = (carte, b = {}) => renderToStaticMarkup(h(EditionSurPlace, {
  carte, b, session: { code: 'T01' }, onEnregistrer: () => {}, onFermer: () => {},
}))

describe('EditionSurPlace (rendu)', () => {
  it('couverture : sous-titre, titre h4, croix et « Enregistrer »', () => {
    const html = rendre({ cle: 'couverture', n: 1, titre: 'Couverture', page: { cle: 'couverture', sousTitre: '' } },
      { textes: { 'couverture.sousTitre': 'Session fictive' } })
    expect(html).toContain('id="crr-ed-couverture"')
    expect(html).toContain('<h4 id="crr-ed-t-couverture" tabindex="-1">Modifier la page 1 · Couverture</h4>')
    expect(html).toContain('aria-label="Fermer sans enregistrer"')
    expect(html).toContain('value="Session fictive"')
    expect(html).toContain('>Enregistrer</button>')
    expect(html).toContain('Titre, dates, lieu et formateurs viennent de l’étape 1.')
    expect(html).toContain('class="crm-btn crm-btn--p crm-btn--sm"')
  })

  it('participants : portraits et photo de groupe seulement', () => {
    const page = { cle: 'participants', rubrique: 'participants' }
    const html = rendre({ cle: 'participants', n: 2, titre: 'Les participants', page }, {
      formateurs: [{ nom: 'Formateur Fictif', fonction: 'Testeur', portrait: null }],
      participants: [{ id: 1, prenom: 'Awa', nom: 'Fictive', pays: 'SN' }],
    })
    expect(html).toContain('Formateur Fictif')
    expect(html).toContain('aria-label="Portrait du formateur 1"')
    expect(html).not.toContain('aria-label="Nom du formateur 1"')
    expect(html).not.toContain('Ajouter un formateur')
    expect(html).not.toContain('aria-label="Retirer le formateur 1"')
  })

  it('fiche : l’appréciation seulement, sans photo du stagiaire', () => {
    const page = { cle: 'fiche-a', blocs: [{ cle: 'appreciation', titre: 'Appréciation', texte: '' }], calcul: null, sousTitre: '12/20' }
    const html = rendre({ cle: 'fiche-a', n: 9, titre: 'Awa Fictive', page })
    expect(html).toContain('for="crr-ap-fiche-a"')
    expect(html).toContain('Notes reprises de l’étape 4 : 12/20.')
    expect(html).not.toContain('type="file"')
  })
})
