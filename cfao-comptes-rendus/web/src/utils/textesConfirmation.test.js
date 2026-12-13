import { describe, expect, it } from 'vitest'
import {
  confirmationDeverrouiller, confirmationEtatCompte, confirmationFermerEdition, confirmationImport,
  confirmationMotDePasse, confirmationRetirer, confirmationSupprimerErreurs,
} from './textesConfirmation'

const complet = d => {
  expect(d.titre).toMatch(/\?$/)
  expect(d.texte.length).toBeGreaterThan(0)
  expect(d.action.length).toBeGreaterThan(0)
}

describe('textesConfirmation', () => {
  it('chaque confirmation a une question, une conséquence et un verbe', () => {
    [
      confirmationImport(), confirmationDeverrouiller('TSH01', 'Awa'), confirmationSupprimerErreurs(1),
      confirmationEtatCompte('u1', 'Awa Diop', true), confirmationEtatCompte('u1', 'Awa Diop', false),
      confirmationMotDePasse('u1'), confirmationRetirer('Diop', 'stagiaires'), confirmationFermerEdition(3),
    ].forEach(complet)
  })

  it('accorde le nombre d’erreurs', () => {
    expect(confirmationSupprimerErreurs(1).titre).toBe('Supprimer 1 erreur du journal ?')
    expect(confirmationSupprimerErreurs(3).titre).toBe('Supprimer 3 erreurs du journal ?')
  })

  it('déverrouiller : sans numéro ni nom, le texte reste correct', () => {
    expect(confirmationDeverrouiller('TSH01', 'Awa Diop')).toMatchObject({
      titre: 'Déverrouiller le compte rendu TSH01 ?',
      texte: expect.stringMatching(/^Awa Diop perdra la main/),
    })
    expect(confirmationDeverrouiller('', '')).toMatchObject({
      titre: 'Déverrouiller le compte rendu ?',
      texte: expect.stringMatching(/^Le formateur perdra la main/),
    })
  })

  it('désactiver et réactiver ont chacun leur verbe', () => {
    expect(confirmationEtatCompte('u1', 'Awa Diop', true).action).toBe('Désactiver')
    expect(confirmationEtatCompte('u1', 'Awa Diop', true).texte).toMatch(/comptes rendus sont conservés/)
    expect(confirmationEtatCompte('u1', 'Awa Diop', false).action).toBe('Réactiver')
  })

  it('retirer nomme la personne et la liste', () => {
    expect(confirmationRetirer('Diop Awa', 'animateurs')).toEqual({
      titre: 'Retirer Diop Awa de la session ?',
      texte: 'Son nom ne figurera plus parmi les animateurs de cette session.',
      action: 'Retirer',
    })
  })

  it('fermer sans enregistrer nomme la page', () => {
    expect(confirmationFermerEdition(7).texte).toMatch(/page 7/)
  })
})
