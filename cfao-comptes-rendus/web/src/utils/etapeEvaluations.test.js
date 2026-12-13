import { describe, expect, it } from 'vitest'
import {
  allerALEtape5, badgeCompte, chiffresNotes, convertirNotes, effacement, effacerNotesDe, etatAvis, etatNotes, etatQuestionnaire,
  initialesDe, modeBloc, notesEntamees, phaseApresAvis, stagiaireParDefaut,
} from './etapeEvaluations'
import { CRITERES_FORMATION } from './satisfactionCfao'

const formation = (mention = 'satisfaisant') =>
  Object.fromEntries(CRITERES_FORMATION.map(c => [c.cle, mention]))

describe('étape 4 : badges', () => {
  it('0 → Pas commencé, n/N → « n sur N », N/N → Terminé', () => {
    expect(badgeCompte(0, 4)).toEqual({ statut: 'a_rediger', libelle: 'Pas commencé' })
    expect(badgeCompte(0, 4, true)).toEqual({ statut: 'en_cours', libelle: '0 sur 4' })
    expect(badgeCompte(2, 4)).toEqual({ statut: 'en_cours', libelle: '2 sur 4' })
    expect(badgeCompte(4, 4)).toEqual({ statut: 'termine', libelle: 'Terminé' })
    expect(badgeCompte(0, 0)).toEqual({ statut: 'a_rediger', libelle: 'Pas commencé' })
  })
})

describe('étape 4 : notes', () => {
  const b = { participants: [
    { id: 1, entreeBrut: '12' }, { id: 2 }, { id: 3, present: false, sortieTheoBrut: '20' },
  ] }
  it('notes entamées : présents seulement, tests ou modules', () => {
    expect(notesEntamees(b)).toBe(true)
    expect(notesEntamees({ participants: [{ id: 3, present: false, entreeBrut: '1' }] })).toBe(false)
    expect(notesEntamees({ participants: [{ id: 1, notesModules: { m1: '80' } }] }, true)).toBe(true)
    expect(notesEntamees({ participants: [{ id: 1, notesModules: { m1: ' ' } }] }, true)).toBe(false)
  })
  it('état : badge depuis la synthèse, saisie partielle = commencé', () => {
    expect(etatNotes(b, { saisis: 0, effectif: 2 }).badge.libelle).toBe('0 sur 2')
    expect(etatNotes({}, { saisis: 2, effectif: 2, complet: true })).toMatchObject({
      complet: true, badge: { statut: 'termine' },
    })
  })
  it('chiffres de synthèse : validés au seuil, sans rang', () => {
    expect(chiffresNotes({ saisis: 3, effectif: 4, scoreFinal: 71.5, enRetrait: 1 }))
      .toEqual({ notes: '3/4', moyenne: 71.5, valides: '2 sur 3', nbValides: 2 })
    expect(chiffresNotes({ saisis: 2, effectif: 2, scoreFinal: 80, reussis: 2, enRetrait: 0 }, true).valides)
      .toBe('2 sur 2')
    expect(chiffresNotes(undefined)).toEqual({ notes: '0/0', moyenne: null, valides: '0 sur 0', nbValides: 0 })
  })
})

describe('étape 4 : avis', () => {
  it('questionnaire saisi = les 7 critères formation ; l’accueil est facultatif', () => {
    expect(etatQuestionnaire(undefined)).toBe('vide')
    expect(etatQuestionnaire({ aeroport: 'moyen' })).toBe('entame')
    expect(etatQuestionnaire({ themes: 'moyen' })).toBe('entame')
    expect(etatQuestionnaire(formation())).toBe('saisi')
  })
  it('état du bloc : présents seulement, satisfaction du groupe', () => {
    const b = {
      participants: [{ id: 1 }, { id: 2 }, { id: 3, present: false }],
      satisfaction: { 1: { ...formation(), aeroport: 'tres_satisfaisant' }, 2: { themes: 'moyen' }, 3: formation('insatisfaisant') },
    }
    const e = etatAvis(b)
    expect(e).toMatchObject({ saisis: 1, effectif: 2, complet: false, badge: { libelle: '1 sur 2' }, accueil: 100 })
    // (75 × 7 / 7 + 50) / 2 — l'absent n'entre pas
    expect(e.formation).toBe(62.5)
    expect(etatAvis({ participants: [{ id: 1 }], satisfaction: { 1: formation() } }))
      .toMatchObject({ complet: true, badge: { statut: 'termine' }, accueil: null })
    expect(etatAvis({ participants: [{ id: 1 }] }).badge.statut).toBe('a_rediger')
  })
  it('stagiaire par défaut : le premier non saisi, sinon le premier', () => {
    const P = [{ id: 1 }, { id: 2 }]
    expect(stagiaireParDefaut({ participants: P, satisfaction: { 1: formation() } })).toBe(2)
    expect(stagiaireParDefaut({ participants: P, satisfaction: { 1: formation(), 2: formation() } })).toBe(1)
    expect(stagiaireParDefaut({ participants: [] })).toBeNull()
  })
  it('initiales', () => {
    expect(initialesDe({ prenom: 'awa', nom: 'Diallo' })).toBe('AD')
    expect(initialesDe({})).toBe('?')
  })
})

describe('étape 4 : formats du tableau des notes', () => {
  it('progrès, moyennes au barème, note finale, pied', async () => {
    const m = await import('./etapeEvaluations')
    expect(m.progresEnPoints(12.4)).toBe('+12 pts')
    expect(m.progresEnPoints(-3.2)).toBe('−3 pts')
    expect(m.progresEnPoints(0)).toBe('+0 pts')
    expect(m.progresEnPoints(null)).toBe('—')
    expect(m.moyenneAuBareme(50, 30)).toBe('15')
    expect(m.moyenneAuBareme(71.67, 30)).toBe('21,5')
    expect(m.moyenneAuBareme(null, 30)).toBe('—')
    expect(m.noteFinale(71.6)).toBe('72 %')
    expect(m.noteFinale(null)).toBe('—')
    expect(m.piedValides(1, 1)).toBe('1 validé sur 1 noté')
    expect(m.piedValides(2, 3)).toBe('2 validés sur 3 notés')
    expect(m.piedValides(0, 0)).toBe('Aucun stagiaire noté')
  })
  it('état d’une ligne : validé, non validé, en attente (ce qui manque), vide', async () => {
    const { etatLigneNote } = await import('./etapeEvaluations')
    expect(etatLigneNote({}, { scoreFinal: 80, valide: true })).toMatchObject({ libelle: 'Validé', ton: 'ok' })
    expect(etatLigneNote({}, { scoreFinal: 50, valide: false })).toMatchObject({ libelle: 'Non validé', ton: 'ko' })
    expect(etatLigneNote({ entreeBrut: '12' }, { scoreFinal: null }))
      .toEqual({ libelle: 'En attente', ton: 'attente', manque: ['la sortie théorie', 'la pratique'] })
    expect(etatLigneNote({ sortieTheoBrut: '20' }, { scoreFinal: null }).manque).toEqual(['la pratique'])
    expect(etatLigneNote({}, { scoreFinal: null })).toEqual({ libelle: '', ton: null, manque: [] })
  })
})

describe('étape 4 : règles des blocs', () => {
  it('mode du bloc : complet replié, incomplet en saisie, lecture seule en consultation', () => {
    expect(modeBloc(undefined, true, false)).toBe(null)
    expect(modeBloc(undefined, false, false)).toBe('modifier')
    expect(modeBloc(undefined, false, true)).toBe('voir')
    expect(modeBloc('voir', true, false)).toBe('voir')
    expect(modeBloc('modifier', true, true)).toBe('voir')
    // Incomplet, le choix « replié » ne tient pas : il reste a saisir.
    expect(modeBloc(null, false, false)).toBe('modifier')
  })

  it('bascule points ↔ % : convertit les notes saisies, aller-retour stable', () => {
    const points = { entreeTheorique: 40, sortieTheorique: 40, sortiePratique: 20 }
    const p = [{ id: 'a', entreeBrut: '10', sortieTheoBrut: '30', sortiePratBrut: '' }]
    const pct = convertirNotes(p, true, points)
    expect(pct[0]).toMatchObject({ entreeBrut: '25', sortieTheoBrut: '75', sortiePratBrut: '' })
    expect(convertirNotes(pct, false, points)[0]).toMatchObject({ entreeBrut: '10', sortieTheoBrut: '30' })
    expect(p[0].entreeBrut).toBe('10')
  })

  it('effacer : un stagiaire ou tous les présents, l’absent et les avis intacts ; annuler = l’état d’avant', () => {
    const avant = [
      { id: 'a', entreeBrut: '10', sortieTheoBrut: '20', sortiePratBrut: '5' },
      { id: 'b', entreeBrut: '8' },
      { id: 'c', present: false, entreeBrut: '9' },
    ]
    const un = effacerNotesDe(avant, { id: 'a' })
    expect(un[0].entreeBrut).toBe('')
    expect(un[1].entreeBrut).toBe('8')
    const tous = effacerNotesDe(avant, null)
    expect(tous.map(p => p.entreeBrut)).toEqual(['', '', '9'])
    expect(avant[0].entreeBrut).toBe('10')
    const certif = effacerNotesDe([{ id: 'a', notesModules: { m: '80' }, elearning: { requis: '2' } }], null, true)
    expect(certif[0]).toMatchObject({ notesModules: {}, elearning: {} })
  })

  it('effacer puis annuler : le brouillon retrouve ses notes', () => {
    const b = { participants: [{ id: 'a', entreeBrut: '10' }, { id: 'b', entreeBrut: '8' }] }
    const e = effacement(b, null)
    expect(e.annulable.texte).toBe('Toutes les notes sont effacées.')
    const apres = { ...b, ...e.appliquer(b) }
    expect(apres.participants.map(p => p.entreeBrut)).toEqual(['', ''])
    expect(apres.reinitialiseLe).toEqual(expect.any(String))
    const restaure = { ...apres, ...e.annulable.avant }
    expect(restaure.participants).toEqual(b.participants)
    expect(effacement(b, { id: 'a' }, false, 'Awa Diop').annulable.texte).toBe('Notes de Awa Diop effacées.')
  })
})

describe('étape 4 : passage à l’étape 5 depuis l’avis', () => {
  it('la phase monte à 4 au moins, sans jamais redescendre', () => {
    expect(phaseApresAvis(2)).toBe(4)
    expect(phaseApresAvis(undefined)).toBe(4)
    expect(phaseApresAvis(5)).toBe(5)
  })
  it('on ne part qu’une fois demandé et la phase ≥ 4 enregistrée', () => {
    expect(allerALEtape5(true, 3)).toBe(false)
    expect(allerALEtape5(false, 4)).toBe(false)
    expect(allerALEtape5(true, 4)).toBe(true)
    expect(allerALEtape5(true, 5)).toBe(true)
  })
})
