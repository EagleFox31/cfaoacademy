import { describe, it, expect } from 'vitest'
import {
  lireNote, nettoyerNote, enPourcentage, calculer, syntheseGroupe, anomalies, seuilDe, SEUIL_DEFAUT,
  reglesAuSeuil, afficher, afficherProgression, baremesDe, convertirNote, alertesNotes,
  BAREMES, BAREMES_POURCENTAGE,
} from './baremeCfao'

describe('nettoyerNote', () => {
  it('garde la virgule : « 12,5 » ne devient plus « 125 »', () => {
    expect(nettoyerNote('12,5')).toBe('12,5')
    expect(nettoyerNote('12.5')).toBe('12.5')
  })
  it('limite à une décimale et un seul séparateur', () => {
    expect(nettoyerNote('12,55')).toBe('12,5')
    expect(nettoyerNote('12,5,3')).toBe('12,5')
    expect(nettoyerNote('1a2 ,x5')).toBe('12,5')
  })
  it('laisse la saisie en cours et le champ vide', () => {
    expect(nettoyerNote('12,')).toBe('12,')
    expect(nettoyerNote('')).toBe('')
  })
  it('limite la partie entière à trois chiffres', () => {
    expect(nettoyerNote('12345')).toBe('123')
  })
})

describe('lireNote', () => {
  it('lit la virgule comme un point', () => {
    expect(lireNote('12,5')).toBe(12.5)
    expect(lireNote(' 7 ')).toBe(7)
    expect(lireNote(18)).toBe(18)
  })
  it('renvoie null pour vide ou non numérique', () => {
    expect(lireNote('')).toBeNull()
    expect(lireNote(null)).toBeNull()
    expect(lireNote(',')).toBeNull()
    expect(lireNote('abc')).toBeNull()
  })
})

describe('enPourcentage', () => {
  it('calcule une note décimale', () => {
    expect(enPourcentage('15,0', 30)).toBe(50)
  })
  it('exclut une note au-dessus du barème ou négative', () => {
    expect(enPourcentage('32', 30)).toBeNull()
    expect(enPourcentage('125', 30)).toBeNull()
    expect(enPourcentage('-1', 30)).toBeNull()
  })
})

describe('note invalide', () => {
  const p = { entreeBrut: '15', sortieTheoBrut: '32', sortiePratBrut: '16' }
  it('n’entre ni dans la progression ni dans le score', () => {
    const c = calculer(p)
    expect(c.sortieTheorique).toBeNull()
    expect(c.progression).toBeNull()
    expect(c.scoreFinal).toBeNull()
    expect(c.complet).toBe(false)
  })
  it('reste signalée en erreur', () => {
    expect(anomalies(p)).toEqual([
      expect.objectContaining({ champ: 'sortieTheoBrut', niveau: 'erreur' }),
    ])
  })
  it('signale une valeur non numérique', () => {
    expect(anomalies({ entreeBrut: ',' })[0].message).toMatch(/non numérique/)
  })
})

describe('syntheseGroupe', () => {
  it('applique le barème modifié', () => {
    const participants = [{ entreeBrut: '10', sortieTheoBrut: '20', sortiePratBrut: '20' }]
    const baremes = { entreeTheorique: 20, sortieTheorique: 20, sortiePratique: 20 }
    expect(syntheseGroupe(participants).scoreFinal).toBeCloseTo(83.3, 1)
    expect(syntheseGroupe(participants, baremes).scoreFinal).toBe(100)
  })
})

describe('seuil de validation du compte rendu', () => {
  it('seuilDe : 70 par defaut, valeur du brouillon sinon', () => {
    expect(SEUIL_DEFAUT).toBe(70)
    expect(seuilDe({})).toBe(70)
    expect(seuilDe(undefined)).toBe(70)
    expect(seuilDe({ seuil: '' })).toBe(70)
    expect(seuilDe({ seuil: 0 })).toBe(70)
    expect(seuilDe({ seuil: 150 })).toBe(70)
    expect(seuilDe({ seuil: '80' })).toBe(80)
    expect(seuilDe({ seuil: 65 })).toBe(65)
  })

  const sur100 = { entreeTheorique: 100, sortieTheorique: 100, sortiePratique: 100 }
  const p = { entreeBrut: '', sortieTheoBrut: '75', sortiePratBrut: '75' }

  it('calculer : valide a 70 par defaut, refuse 75 avec un seuil de 80', () => {
    expect(calculer(p, sur100).valide).toBe(true)
    expect(calculer(p, sur100, 80).valide).toBe(false)
    expect(calculer(p, sur100, 75).valide).toBe(true)
  })

  it('syntheseGroupe : le nombre en retrait suit le seuil', () => {
    const groupe = [p, { ...p, sortieTheoBrut: '90', sortiePratBrut: '90' }]
    expect(syntheseGroupe(groupe, sur100).enRetrait).toBe(0)
    expect(syntheseGroupe(groupe, sur100, 80).enRetrait).toBe(1)
    expect(syntheseGroupe(groupe, sur100, 95).enRetrait).toBe(2)
  })
})

describe('corrections de la revue L0', () => {
  it('une note de sortie hors barème bloque le score final', () => {
    const c = calculer({ sortieTheoBrut: "24", sortiePratBrut: "25" }, undefined, 70)
    expect(c.scoreFinal).toBeNull()
    expect(c.valide).toBeNull()
  })

  it('les règles du modèle suivent le seuil', () => {
    const r = reglesAuSeuil([
      { type: 'cellIs', operator: 'between', formulae: ['70%', '100%'] },
      { type: 'cellIs', operator: 'between', formulae: ['0%', '69.99%'] },
      { type: 'cellIs', operator: 'greaterThanOrEqual', formulae: ['0.7'] },
      { type: 'cellIs', operator: 'between', formulae: ['0.001', '0.699'] },
    ], 80)
    expect(r.map(x => x.formulae)).toEqual([['80%', '100%'], ['0%', '79.99%'], ['0.8'], ['0.001', '0.799']])
  })
})

describe('affichage à la française', () => {
  it('écrit les décimales avec une virgule', () => {
    expect(afficher(57.5)).toBe('57,5 %')
    expect(afficher(null)).toBe('—')
  })
  it('signe la progression', () => {
    expect(afficherProgression(12.5)).toBe('+12,5 %')
    expect(afficherProgression(-3)).toBe('-3 %')
    expect(afficherProgression(null)).toBe('—')
  })
})

describe('baremesDe', () => {
  it('rend les baremes du compte rendu, completes par ceux par defaut', () => {
    expect(baremesDe({ baremes: { sortiePratique: 40 } })).toEqual({ entreeTheorique: 30, sortieTheorique: 30, sortiePratique: 40 })
    expect(baremesDe(null)).toEqual(BAREMES)
  })
  it('ecarte une valeur douteuse et une colonne inconnue, comme le service', () => {
    for (const douteux of [true, Infinity, NaN, '1e1', '40', 0, -5, null, [40]]) {
      expect(baremesDe({ baremes: { entreeTheorique: douteux } })).toEqual(BAREMES)
    }
    expect(baremesDe({ baremes: { entreeTheorique: 40.5, inconnu: 9 } })).toEqual({ ...BAREMES, entreeTheorique: 40.5 })
  })
  it('rend 100 partout en saisie en pourcentage', () => {
    expect(baremesDe({ notesEnPourcentage: true, baremes: { sortiePratique: 40 } })).toEqual(BAREMES_POURCENTAGE)
  })
})

describe('convertirNote', () => {
  it('passe des points au pourcentage et retour, a une decimale', () => {
    expect(convertirNote('15', 30, 100)).toBe('50')
    expect(convertirNote('12,5', 20, 100)).toBe('62,5')
    expect(convertirNote('50', 100, 30)).toBe('15')
    expect(convertirNote('33', 100, 30)).toBe('9,9')
  })
  it('laisse une saisie vide ou illisible telle quelle', () => {
    expect(convertirNote('', 30, 100)).toBe('')
    expect(convertirNote('abc', 30, 100)).toBe('abc')
  })
})

describe('alertesNotes', () => {
  const p = (id, nom, e, t, pr) => ({ id, prenom: 'Jean', nom, entreeBrut: e, sortieTheoBrut: t, sortiePratBrut: pr })
  it('nomme la ligne, le stagiaire, la colonne et le bareme depasse', () => {
    const a = alertesNotes([p(1, 'Martin', '10', '20', '15'), p(2, 'Durand', '10', '20', '22')])
    expect(a).toHaveLength(1)
    expect(a[0]).toMatchObject({ participant: 2, champ: 'sortiePratBrut', niveau: 'erreur' })
    expect(a[0].message).toBe('Ligne 2, Jean Durand, Pratique : 22 dépasse le barème de 20')
  })
  it('met les erreurs avant les avertissements', () => {
    const a = alertesNotes([p(1, 'A', '20', '10', '15'), p(2, 'B', '35', '20', '15')])
    expect(a.map(x => x.niveau)).toEqual(['erreur', 'avertissement'])
    expect(a[1].message).toBe('Ligne 1, Jean A : la théorie finale est inférieure au test d’entrée')
  })
  it('signale une note illisible ou negative', () => {
    const a = alertesNotes([p(1, 'A', 'x', '-2', '')])
    expect(a.map(x => x.message)).toEqual([
      'Ligne 1, Jean A, Test d’entrée : x n’est pas une note',
      'Ligne 1, Jean A, Théorie finale : -2 est négatif',
    ])
  })
  it('parle en pourcentage en saisie en pourcentage', () => {
    const a = alertesNotes([p(1, 'A', '120', '', '')], BAREMES_POURCENTAGE, { pourcentage: true })
    expect(a[0].message).toBe('Ligne 1, Jean A, Test d’entrée : 120 dépasse 100 %')
  })
  it('ne signale rien sans saisie', () => {
    expect(alertesNotes([p(1, 'A', '', '', '')])).toEqual([])
  })
})

describe('note manquante et progression (D7, D8)', () => {
  it('progression = écart rapporté au barème : 10 → 20 sur 30 donne +33,3', () => {
    expect(calculer({ entreeBrut: '10', sortieTheoBrut: '20', sortiePratBrut: '15' }).progression).toBe(33.3)
  })
  it('progression affichée avec une entrée à 0', () => {
    expect(calculer({ entreeBrut: '0', sortieTheoBrut: '15', sortiePratBrut: '10' }).progression).toBe(50)
  })
  it('progression négative quand la sortie recule', () => {
    expect(calculer({ entreeBrut: '20', sortieTheoBrut: '15', sortiePratBrut: '10' }).progression).toBe(-16.7)
  })
  it('une seule épreuve de sortie : pas de note finale, évaluation incomplète, ni validé ni non validé', () => {
    for (const p of [{ sortieTheoBrut: '25' }, { entreeBrut: '10', sortiePratBrut: '5' }]) {
      const c = calculer(p)
      expect(c.scoreFinal).toBeNull()
      expect(c.valide).toBeNull()
      expect(c.incomplet).toBe(true)
    }
  })
  it('les deux épreuves de sortie : complet, pas incomplet', () => {
    const c = calculer({ sortieTheoBrut: '24', sortiePratBrut: '16' })
    expect(c.scoreFinal).toBe(80)
    expect(c.incomplet).toBe(false)
  })
  it('aucune note de sortie : incomplet aussi', () => {
    expect(calculer({ entreeBrut: '12' }).incomplet).toBe(true)
  })
  it('la synthèse écarte les incomplets de la moyenne et du taux de réussite, et les compte', () => {
    const groupe = [
      { sortieTheoBrut: '24', sortiePratBrut: '16' },   // 80 : validé
      { sortieTheoBrut: '12', sortiePratBrut: '8' },    // 40 : en retrait
      { sortieTheoBrut: '6' },                          // incomplet (aurait été 20 % en retrait)
      { sortieTheoBrut: '30', present: false },         // absent : ignoré
    ]
    const s = syntheseGroupe(groupe)
    expect(s.effectif).toBe(3)
    expect(s.saisis).toBe(2)
    expect(s.incomplets).toBe(1)
    expect(s.scoreFinal).toBe(60)
    expect(s.enRetrait).toBe(1)
    expect(s.tauxReussite).toBe(50)
  })
})
