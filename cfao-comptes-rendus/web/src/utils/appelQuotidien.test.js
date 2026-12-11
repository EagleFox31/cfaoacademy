import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  adresseJustificatif, aujourdhuiIso, changementsCorrection, correctionValide, corrigerAppel, issueFermeture,
  deposerJustificatif, enregistrerAppel, ErreurAppel, garderSaisie,
  ETATS_APPEL, joursConnus, jourDAppel, jourLong, libelleHistorique, lireAppel, lireJours, lireSaisie, messageAppel, oublierSaisie, peutJustifier,
  resumeAppel, retirerJustificatif, saisieUtile, tousPresents, validerAppel, vueAppel,
  attendreEnvois, suivreEnvoi, confirmationRetirer, confirmationValider,
  choixDe, envoiAutoPossible, STATUTS_SAISIS, initiales, resumeBlocAppel,
  envoiImmediatPossible, messageApresEnvoiAuto, ouvertureAppel, SUSPENSION, suspensionApresEchec,
} from './appelQuotidien'
import { oublierVisite } from './memoireVisite'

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

  it('retient les derniers jours lus, oublies a la deconnexion', async () => {
    expect(joursConnus(null)).toBeUndefined()
    expect(joursConnus('42')).toBeUndefined()
    reponse = { status: 200, corps: { jours: [{ jour: '2026-03-09', etat: 'valide' }] } }
    await lireJours(42)
    expect(joursConnus('42')).toEqual([{ jour: '2026-03-09', etat: 'valide' }])
    vi.stubGlobal('sessionStorage', { length: 0, key: () => null, removeItem() {} })
    oublierVisite()
    expect(joursConnus('42')).toBeUndefined()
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
    expect(appels[1].keepalive).toBeUndefined()
  })

  it('au départ de la page, l’envoi survit à sa fermeture (keepalive)', async () => {
    await enregistrerAppel('7', '2026-03-10', 2, { 2: 'absent' }, { keepalive: true })
    expect(appels[0]).toMatchObject({ method: 'PUT', keepalive: true })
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
    expect(messageAppel(409, 'sans_statut')).toMatch(/Enregistrez d’abord le statut/)
    expect(messageAppel(404, 'introuvable')).toMatch(/n’existe plus/)
    expect(messageAppel(400, 'image')).toMatch(/photo n’a pas pu être lue/)
    expect(messageAppel(400, 'motif')).toMatch(/500 caractères/)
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

  it('formate les dates', () => {
    expect(aujourdhuiIso(new Date(2026, 2, 9, 23, 30))).toBe('2026-03-09')
  })
})

describe('correction d’un appel valide', () => {
  it('issueFermeture : ce que fait le repli selon le mode et ce qui a change', () => {
    const un = [{ id: 1, avant: 'present', apres: 'absent' }]
    expect(issueFermeture({ mode: null })).toBe('replier')
    expect(issueFermeture({ mode: 'voir', nbJustifs: 0 })).toBe('replier')
    expect(issueFermeture({ mode: 'voir', nbJustifs: 2 })).toBe('justifs')
    expect(issueFermeture({ mode: 'modifier', changements: [], motif: '' })).toBe('replier')
    expect(issueFermeture({ mode: 'modifier', changements: un, motif: ' ' })).toBe('motif')
    expect(issueFermeture({ mode: 'modifier', changements: un, motif: 'Erreur' })).toBe('correction')
  })

  it('changementsCorrection ne garde que les vrais changements', () => {
    const saisie = { 1: 'present', 2: 'absent', 3: null, 99: 'retard' }
    expect(changementsCorrection(APPEL.inscrits, saisie)).toEqual([{ id: '2', avant: null, apres: 'absent' }])
    expect(changementsCorrection(APPEL.inscrits, { 1: 'retard' }))
      .toEqual([{ id: '1', avant: 'present', apres: 'retard' }])
    expect(changementsCorrection(undefined, saisie)).toEqual([])
    expect(changementsCorrection(APPEL.inscrits, undefined)).toEqual([])
  })

  it('correctionValide exige un changement et un motif de 3 caracteres', () => {
    const un = [{ id: '1', avant: 'present', apres: 'absent' }]
    expect(correctionValide(un, 'Erreur')).toBe(true)
    expect(correctionValide(un, '  ab ')).toBe(false)
    expect(correctionValide(un, '')).toBe(false)
    expect(correctionValide([], 'Erreur de saisie')).toBe(false)
    expect(correctionValide(undefined, 'Erreur de saisie')).toBe(false)
  })

  it('corrigerAppel envoie la revision, les statuts et le motif', async () => {
    await corrigerAppel('7', '2026-03-10', 4, { 2: 'absent' }, 'Arrive en retard')
    expect(appels[0].url).toMatch(/appels\/2026-03-10\/correction$/)
    expect(appels[0].method).toBe('POST')
    expect(JSON.parse(appels[0].body)).toEqual({ revision: 4, statuts: { 2: 'absent' }, motif: 'Arrive en retard' })
  })

  it('les refus de correction se disent clairement', () => {
    expect(messageAppel(409, 'pas_valide')).toMatch(/Seul un appel validé/)
    expect(messageAppel(400, 'motif')).toMatch(/motif/)
    expect(messageAppel(400, 'aucun_changement')).toMatch(/rien à corriger/)
    expect(messageAppel(400, 'inscrit')).toMatch(/ne fait pas partie/)
    expect(messageAppel(400, 'statut_inconnu')).toMatch(/n’existe pas/)
  })
})

describe('justificatif d’absence', () => {
  it('peutJustifier : retard et absences seulement', () => {
    expect(['retard', 'absent', 'absent_excuse'].every(peutJustifier)).toBe(true)
    expect(peutJustifier('present')).toBe(false)
    expect(peutJustifier(null)).toBe(false)
    expect(peutJustifier(undefined)).toBe(false)
  })

  it('deposerJustificatif envoie l’image telle quelle', async () => {
    const fichier = new Blob(['x'], { type: 'image/png' })
    await deposerJustificatif('7', '2026-03-10', '2', fichier)
    expect(appels[0].url).toMatch(/appels\/2026-03-10\/justificatifs\/2$/)
    expect(appels[0].method).toBe('PUT')
    expect(appels[0].body).toBe(fichier)
    expect(appels[0].headers['Content-Type']).toBe('image/png')
  })

  it('retirerJustificatif appelle DELETE', async () => {
    await retirerJustificatif('7', '2026-03-10', '2')
    expect(appels[0].method).toBe('DELETE')
    expect(appels[0].url).toMatch(/justificatifs\/2$/)
  })

  it('un justificatif refuse rend le message du code', async () => {
    reponse = { status: 409, corps: { code: 'statut' } }
    const e = await deposerJustificatif('7', '2026-03-10', '1', new Blob(['x'])).catch(x => x)
    expect(e.message).toMatch(/retard ou une absence/)
  })

  it('adresseJustificatif termine par .jpg et porte la version', () => {
    expect(adresseJustificatif('7', '2026-03-10', '2'))
      .toMatch(/appels\/2026-03-10\/justificatifs\/2\.jpg$/)
    expect(adresseJustificatif('7', '2026-03-10', '2', '2026-03-10T08:00:00Z'))
      .toMatch(/justificatifs\/2\.jpg\?v=2026-03-10T08%3A00%3A00Z$/)
  })
})

describe('libelleHistorique', () => {
  it('decrit une correction avec son motif', () => {
    const entree = {
      type: 'correction', motif: 'Erreur de saisie',
      changements: [{ id: '2', nom: 'ZOLA Max', avant: 'absent', apres: 'present', justificatifRetire: true }],
    }
    expect(libelleHistorique(entree))
      .toBe('Correction : ZOLA Max absent → présent (justificatif retiré) — Erreur de saisie')
  })

  it('decrit un statut vide avant correction', () => {
    const entree = { type: 'correction', motif: 'Oubli', changements: [{ nom: 'KONE Zoé', avant: null, apres: 'retard' }] }
    expect(libelleHistorique(entree)).toBe('Correction : KONE Zoé — → en retard — Oubli')
  })

  it('decrit un justificatif depose, remplace ou retire', () => {
    const f = action => libelleHistorique({ type: 'justificatif', changements: [{ nom: 'ZOLA Max', action }] })
    expect(f('depose')).toBe('Justificatif déposé : ZOLA Max')
    expect(f('remplace')).toBe('Justificatif remplacé : ZOLA Max')
    expect(f('retire')).toBe('Justificatif retiré : ZOLA Max')
    expect(libelleHistorique({ type: 'justificatif', changements: [] })).toBe('Justificatif modifié')
  })
})

describe('jourDAppel : la page jour-N du compte rendu et son appel', () => {
  const jours = [
    { jour: '2026-03-09', etat: 'valide' },
    { jour: '2026-03-10', etat: 'en_cours' },
    { jour: '2026-03-11', etat: 'a_faire' },
  ]
  it('le N-ième jour d’appel', () => {
    expect(jourDAppel(jours, '1')).toEqual(jours[0])
    expect(jourDAppel(jours, 3)).toEqual(jours[2])
  })
  it('jours pas encore lus : undefined (chargement)', () => {
    expect(jourDAppel(undefined, 1)).toBeUndefined()
  })
  it('au-delà des jours d’appel, ou numéro invalide : null (pas d’appel)', () => {
    expect(jourDAppel(jours, 4)).toBeNull()
    expect(jourDAppel([], 1)).toBeNull()
    expect(jourDAppel(jours, 0)).toBeNull()
    expect(jourDAppel(jours, 'x')).toBeNull()
  })
  it('chaque état du serveur a un libellé', () => {
    for (const j of jours) expect(ETATS_APPEL[j.etat].libelle).toBeTruthy()
  })
})

describe('resumeAppel : en-tête du volet d’appel dans Journées', () => {
  const auj = '2026-03-10'
  it('jour connu : date, état, ton ok seulement si validé', () => {
    const v = resumeAppel({ jour: { jour: '2026-03-09', etat: 'valide' } }, auj)
    expect(v).toEqual({ resume: jourLong('2026-03-09'), valeur: ETATS_APPEL.valide.libelle, ton: 'ok' })
    expect(resumeAppel({ jour: { jour: '2026-03-11', etat: 'a_faire' } }, auj)).toMatchObject({ valeur: 'À venir', ton: null })
  })
  it('pas d’appel : explication selon que la session a des jours ou non', () => {
    expect(resumeAppel({ jour: null, jours: [] }, auj).explication).toMatch(/aucun jour d’appel/)
    expect(resumeAppel({ jour: null, jours: [{ jour: auj }] }, auj).explication).toMatch(/dépasse/)
    expect(resumeAppel({ jour: null }, auj).resume).toBe('Pas d’appel pour ce jour')
  })
  it('jour pas encore lu : chargement, ou indisponible en cas d’erreur', () => {
    expect(resumeAppel({}, auj)).toEqual({ resume: 'Chargement…', valeur: '—', ton: null })
    expect(resumeAppel({ erreur: 'x' }, auj).resume).toBe('Indisponible')
    expect(resumeAppel(undefined, auj).resume).toBe('Chargement…')
  })
})

describe('saisie de l’appel : trois choix et envoi automatique', () => {
  it('propose trois choix ; un ancien « Absent excusé » reste affiché, marqué ancien', () => {
    expect(STATUTS_SAISIS.map(s => s.cle)).toEqual(['present', 'retard', 'absent'])
    expect(choixDe('absent')).toBe(STATUTS_SAISIS)
    expect(choixDe(null)).toBe(STATUTS_SAISIS)
    const c = choixDe('absent_excuse')
    expect(c.map(s => s.cle)).toEqual(['present', 'retard', 'absent', 'absent_excuse'])
    expect(c[3]).toMatchObject({ libelle: 'Absent excusé', ancien: true })
  })
  it('part seul seulement avec des choix en attente, rien en cours, ni lecture, ni correction, ni suspension', () => {
    const ok = { enAttente: 1, envoi: false, lecture: false, edition: false, suspendu: false }
    expect(envoiAutoPossible(ok)).toBe(true)
    expect(envoiAutoPossible({ ...ok, enAttente: 0 })).toBe(false)
    expect(envoiAutoPossible({ ...ok, envoi: true })).toBe(false)
    expect(envoiAutoPossible({ ...ok, lecture: true })).toBe(false)
    expect(envoiAutoPossible({ ...ok, edition: true })).toBe(false)
    expect(envoiAutoPossible({ ...ok, justif: true })).toBe(false)
    Object.values(SUSPENSION).forEach(suspendu => expect(envoiAutoPossible({ ...ok, suspendu })).toBe(false))
  })
  it('au retour du réseau et au départ de la page : part malgré une suspension réseau, jamais après un refus ni des choix retrouvés', () => {
    const ok = { enAttente: 2, envoi: false, justif: false, lecture: false, edition: false, suspendu: false }
    expect(envoiImmediatPossible(ok)).toBe(true)
    expect(envoiImmediatPossible({ ...ok, suspendu: SUSPENSION.reseau })).toBe(true)
    expect(envoiImmediatPossible({ ...ok, suspendu: SUSPENSION.refus })).toBe(false)
    expect(envoiImmediatPossible({ ...ok, suspendu: SUSPENSION.retrouves })).toBe(false)
    expect(envoiImmediatPossible({ ...ok, enAttente: 0, suspendu: SUSPENSION.reseau })).toBe(false)
    expect(envoiImmediatPossible({ ...ok, envoi: true })).toBe(false)
    expect(envoiImmediatPossible({ ...ok, justif: true })).toBe(false)
    expect(envoiImmediatPossible({ ...ok, edition: true })).toBe(false)
  })
  it('un échec suspend l’envoi automatique : réseau coupé (statut 0) ou refus du serveur', () => {
    expect(suspensionApresEchec(new ErreurAppel(0))).toBe(SUSPENSION.reseau)
    expect(suspensionApresEchec(new ErreurAppel(409, 'revision'))).toBe(SUSPENSION.refus)
    expect(suspensionApresEchec(new ErreurAppel(500))).toBe(SUSPENSION.refus)
    expect(suspensionApresEchec(new Error('x'))).toBe(SUSPENSION.refus)
  })
  it('à l’ouverture : les choix retrouvés attendent le formateur, avec un avis', () => {
    const appel = { etat: 'en_cours', peutFaire: true, inscrits: [{ id: 'a', statut: 'present' }, { id: 'b', statut: null }] }
    const o = ouvertureAppel(appel, { a: 'present', b: 'absent', z: 'retard' })
    expect(o).toMatchObject({ saisie: { b: 'absent' }, oublier: false, suspendu: SUSPENSION.retrouves })
    expect(o.message).toMatchObject({ ton: 'info' })
    expect(ouvertureAppel(appel, { a: 'present' })).toEqual({ saisie: {}, oublier: false, suspendu: false, message: null })
  })
  it('à l’ouverture : un appel validé ou en lecture seule oublie les choix de l’appareil', () => {
    const inscrits = [{ id: 'b', statut: null }]
    const vide = { saisie: {}, oublier: true, suspendu: false, message: null }
    expect(ouvertureAppel({ etat: 'valide', peutFaire: true, inscrits }, { b: 'absent' })).toEqual(vide)
    expect(ouvertureAppel({ etat: 'en_cours', peutFaire: false, inscrits }, { b: 'absent' })).toEqual(vide)
  })
  it('après un envoi automatique accepté : l’erreur et l’avis des choix retrouvés s’effacent', () => {
    expect(messageApresEnvoiAuto({ ton: 'erreur', texte: 'x' })).toBeNull()
    expect(messageApresEnvoiAuto({ ton: 'info', texte: 'x' })).toBeNull()
    const ok = { ton: 'ok', texte: 'Justificatif enregistré.' }
    expect(messageApresEnvoiAuto(ok)).toBe(ok)
    expect(messageApresEnvoiAuto(null)).toBeNull()
  })
  it('après un envoi, un choix fait pendant la requête reste en attente', () => {
    const serveur = { inscrits: [{ id: 'a', statut: 'present' }, { id: 'b', statut: null }] }
    expect(saisieUtile(serveur, { a: 'present', b: 'retard' })).toEqual({ b: 'retard' })
  })
})

describe('resumeBlocAppel : en-tête du bloc « L’appel » de la page du jour', () => {
  const l = (...st) => st.map((statut, n) => ({ id: String(n), statut }))
  it('pas commencé, n sur N, terminé', () => {
    expect(resumeBlocAppel(l(null, null))).toEqual({
      statut: 'a_rediger', libelle: 'Pas commencé', compte: '0 présent · 2 à renseigner', complet: false,
    })
    expect(resumeBlocAppel(l('present', null, 'retard'))).toMatchObject({
      statut: 'en_cours', libelle: '2 sur 3', compte: '1 présent · 1 retard · 1 à renseigner',
    })
    expect(resumeBlocAppel(l('present', 'present', 'absent', 'absent_excuse'))).toMatchObject({
      statut: 'termine', libelle: 'Terminé', compte: '2 présents · 2 absents', complet: true,
    })
  })
  it('sans stagiaire : terminé, et le dit', () => {
    expect(resumeBlocAppel([])).toMatchObject({ complet: true, compte: 'Aucun stagiaire inscrit' })
  })
  it('initiales', () => {
    expect(initiales('Kouassi Ama')).toBe('KA')
    expect(initiales('Essomba Jean-Pierre')).toBe('EJ')
    expect(initiales('')).toBe('')
  })
})

describe('envois partis au depart d’une page : la relecture les attend', () => {
  it('attend tous les envois du jour, reussis ou non, et seulement ceux-la', async () => {
    const ordre = []
    let finir, echouer
    suivreEnvoi('7', '2026-11-24', new Promise(r => { finir = r })).catch(() => {})
    suivreEnvoi('7', '2026-11-24', new Promise((_, r) => { echouer = r })).catch(() => {})
    const attente = attendreEnvois('7', '2026-11-24').then(() => ordre.push('relu'))
    await attendreEnvois('7', '2026-11-25').then(() => ordre.push('autre jour'))
    finir()
    await Promise.resolve()
    expect(ordre).toEqual(['autre jour'])
    echouer(new Error('reseau'))
    await attente
    expect(ordre).toEqual(['autre jour', 'relu'])
    await attendreEnvois('7', '2026-11-24')
  })
  it('un envoi suivi pendant l’attente est attendu lui aussi', async () => {
    let premier, second
    suivreEnvoi('8', '2026-11-24', new Promise(r => { premier = r }))
    let fini = false
    const attente = attendreEnvois('8', '2026-11-24').then(() => { fini = true })
    suivreEnvoi('8', '2026-11-24', new Promise(r => { second = r }))
    premier()
    await new Promise(r => setTimeout(r, 0))
    expect(fini).toBe(false)
    second()
    await attente
    expect(fini).toBe(true)
  })
  it('textes de confirmation', () => {
    expect(confirmationRetirer('Diallo Ibou')).toBe('Le justificatif de Diallo Ibou sera retiré de l’appel.')
    expect(confirmationValider('2026-11-24')).toBe('L’appel du mardi 24 novembre 2026 sera figé : il ne se modifiera plus qu’en correction, avec un motif.')
  })
})
