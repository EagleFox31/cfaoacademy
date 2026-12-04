import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Un navigateur : un stockage local partage par ses onglets. Chaque
// onglet est une instance neuve du module (`vi.resetModules`).
let stockage
let envois
let reponse

function navigateur() {
  stockage = new Map()
  envois = []
  reponse = corps => ({ status: 200, json: { ecrit: true, brouillon: { ...corps, revision: corps.revision + 1 } } })
  const magasin = m => ({
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
  })
  vi.stubGlobal('localStorage', magasin(stockage))
  vi.stubGlobal('sessionStorage', magasin(new Map([['cfao_mock_user', '{"id":"f1"}']])))
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} })
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} })
  vi.stubGlobal('fetch', async (url, options = {}) => {
    if (options.method !== 'PUT') return { ok: false, status: 404, json: async () => ({}) }
    const corps = JSON.parse(options.body)
    envois.push(corps)
    const { status, json } = reponse(corps)
    return { ok: status === 200, status, json: async () => json }
  })
}

async function onglet() {
  vi.resetModules()
  return import('./brouillonsCompteRendu')
}

// Laisse partir l'envoi differe et arriver sa reponse.
async function envoyer() {
  await vi.advanceTimersByTimeAsync(1000)
}

const V1 = { sessionId: 's1', textes: { a: 'v1' }, phase: 1, revision: 1, ecrivain: 'x' }
const local = () => JSON.parse(stockage.get('cfao.comptes-rendus.f1'))

beforeEach(() => {
  vi.useFakeTimers()
  navigateur()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('deux onglets sur le meme compte rendu', () => {
  it('l\'onglet reste sur une copie ancienne ne l\'enregistre pas par-dessus l\'autre', async () => {
    const a = await onglet()
    a.adopter('s1', V1)
    const b = await onglet()
    b.adopter('s1', V1)
    b.enregistrer('s1', { ...V1, textes: { a: 'v2' } })
    await envoyer()
    expect(local()).toMatchObject({ s1: { textes: { a: 'v2' }, revision: 2 } })

    // A se ferme sans rien avoir saisi : rien ne part.
    envois = []
    expect(a.enregistrer('s1', V1)).toBe(true)
    await envoyer()
    expect(envois).toEqual([])

    // A retouche sa copie ancienne : refusee et signalee, sans rien ecraser.
    const signale = vi.fn()
    a.surveiller('s1', signale)
    expect(a.enregistrer('s1', { ...V1, textes: { a: 'v1 retouchee' } })).toBe(false)
    await envoyer()
    expect(envois).toEqual([])
    expect(signale).toHaveBeenCalledWith(expect.objectContaining({ textes: { a: 'v2' } }))
    expect(local().s1.textes.a).toBe('v2')
  })

  it('un envoi refuse par le serveur previent l\'ecran avec la version gardee', async () => {
    const a = await onglet()
    a.adopter('s1', V1)
    reponse = () => ({ status: 409, json: { ecrit: false, conflit: true, brouillon: { ...V1, textes: { a: 'poste B' }, revision: 5 } } })
    const signale = vi.fn()
    a.surveiller('s1', signale)
    a.enregistrer('s1', { ...V1, textes: { a: 'v1 retouchee' } })
    await envoyer()
    expect(envois[0].revision).toBe(1)
    expect(signale).toHaveBeenCalledWith(expect.objectContaining({ revision: 5 }))
  })

  it('garder sa version la renvoie depuis la plus recente', async () => {
    const a = await onglet()
    a.adopter('s1', V1)
    a.garder('s1', { ...V1, textes: { a: 'la mienne' } }, { ...V1, revision: 5 })
    await envoyer()
    expect(envois[0]).toMatchObject({ revision: 5, textes: { a: 'la mienne' } })
  })

  it('les envois successifs d\'un onglet repartent de sa derniere revision', async () => {
    const a = await onglet()
    a.adopter('s1', V1)
    a.enregistrer('s1', { ...V1, textes: { a: 'v2' } })
    await envoyer()
    a.enregistrer('s1', { ...V1, textes: { a: 'v3' } })
    await envoyer()
    expect(envois.map(e => e.revision)).toEqual([1, 2])
  })
})

describe('un brouillon supprime sur un autre poste', () => {
  function supprimeAilleurs(supprimes, revisionsSupprimees) {
    const put = globalThis.fetch
    vi.stubGlobal('fetch', async (url, options = {}) => (options.method === 'PUT'
      ? put(url, options)
      : { ok: true, status: 200, json: async () => ({ brouillons: [], supprimes, revisionsSupprimees }) }))
  }

  it('une copie deja enregistree disparait, meme datee apres la suppression', async () => {
    const a = await onglet()
    a.adopter('s1', { ...V1, modifieLe: '2099-01-01T00:00:00.000Z' })
    supprimeAilleurs({ s1: '2026-01-01T00:00:00.000Z' }, { s1: 1 })
    expect(await a.synchroniser()).toEqual([])
    await envoyer()
    expect(envois).toEqual([])
  })

  it('un nouveau brouillon jamais enregistre est garde et envoye', async () => {
    const a = await onglet()
    stockage.set('cfao.comptes-rendus.f1', JSON.stringify({
      s1: { sessionId: 's1', textes: { a: 'neuf' }, modifieLe: '2000-01-01T00:00:00.000Z' },
    }))
    supprimeAilleurs({ s1: '2026-01-01T00:00:00.000Z' }, { s1: 1 })
    expect(await a.synchroniser()).toHaveLength(1)
    await envoyer()
    expect(envois).toMatchObject([{ textes: { a: 'neuf' }, revision: 0 }])
  })

  it('sans revision connue, la date departage encore', async () => {
    const a = await onglet()
    a.adopter('s1', { ...V1, modifieLe: '2026-02-01T00:00:00.000Z' })
    supprimeAilleurs({ s1: '2026-01-01T00:00:00.000Z' }, undefined)
    expect(await a.synchroniser()).toHaveLength(1)
  })
})

describe('un brouillon supprime ailleurs, rouvert ici', () => {
  function supprimeAilleurs(supprimes, revisionsSupprimees) {
    const put = globalThis.fetch
    vi.stubGlobal('fetch', async (url, options = {}) => {
      if (options.method === 'PUT') return put(url, options)
      if (/brouillons\/[^/]+$/.test(url)) return { ok: false, status: 404, json: async () => ({}) }
      return { ok: true, status: 200, json: async () => ({ brouillons: [], supprimes, revisionsSupprimees }) }
    })
  }

  it('ne revient pas : la copie d’ici est retiree et rien ne repart', async () => {
    const a = await onglet()
    a.adopter('s1', V1)
    supprimeAilleurs({ s1: '2026-01-01T00:00:00.000Z' }, { s1: 1 })
    expect(await a.recupererDuServeur('s1')).toBeNull()
    expect(a.recuperer('s1')).toBeNull()
    await envoyer()
    expect(envois).toEqual([])
    expect(local().s1).toBeUndefined()
  })

  it('un nouveau brouillon jamais enregistre reste ici', async () => {
    const a = await onglet()
    stockage.set('cfao.comptes-rendus.f1', JSON.stringify({
      s1: { sessionId: 's1', textes: { a: 'neuf' }, modifieLe: '2000-01-01T00:00:00.000Z' },
    }))
    supprimeAilleurs({ s1: '2026-01-01T00:00:00.000Z' }, { s1: 1 })
    expect(await a.recupererDuServeur('s1')).toBeNull()
    expect(a.recuperer('s1')).toMatchObject({ textes: { a: 'neuf' } })
  })
})

describe('une saisie en cours sur un brouillon supprime ailleurs', () => {
  it('n\'est pas perdue : elle repart comme un nouveau brouillon', async () => {
    const a = await onglet()
    a.adopter('s1', V1)
    reponse = corps => (corps.revision > 0
      ? { status: 200, json: { ecrit: false, brouillon: null } }
      : { status: 200, json: { ecrit: true, brouillon: { ...corps, revision: 3 } } })
    a.enregistrer('s1', { ...V1, textes: { a: 'saisie' } })
    await envoyer()
    await envoyer()
    expect(envois.map(e => e.revision)).toEqual([1, 0])
    expect(local()).toMatchObject({ s1: { textes: { a: 'saisie' }, revision: 3 } })
  })

  it('la synchronisation garde la saisie qui attend de partir', async () => {
    const a = await onglet()
    a.adopter('s1', V1)
    a.enregistrer('s1', { ...V1, textes: { a: 'saisie' } })
    const put = globalThis.fetch
    vi.stubGlobal('fetch', async (url, options = {}) => (options.method === 'PUT'
      ? put(url, options)
      : { ok: true, status: 200, json: async () => ({ brouillons: [], supprimes: { s1: '2026-01-01' }, revisionsSupprimees: { s1: 1 } }) }))
    expect(await a.synchroniser()).toHaveLength(1)
    await envoyer()
    expect(envois).toMatchObject([{ textes: { a: 'saisie' }, revision: 0 }])
  })
})

describe('une session du planning retouchee sans note', () => {
  const session = {
    sessionId: 's2', manuel: false, debut: '2026-10-12', fin: '2026-10-16',
    participants: [{ id: 'p1', prenom: 'Alain', nom: 'K', present: true }],
  }

  it('s’enregistre et figure parmi les comptes rendus en cours', async () => {
    const m = await onglet()
    expect(m.enregistrer('s2', { ...session, infosModifiees: true })).toBe(true)
    await envoyer()
    expect(envois).toHaveLength(1)
    expect(local().s2.debut).toBe('2026-10-12')
    expect(m.brouillonsEnregistres().map(b => b.id)).toContain('s2')
  })

  it('reste non enregistree tant que rien n’est retouche', async () => {
    const m = await onglet()
    m.enregistrer('s2', session)
    await envoyer()
    expect(envois).toHaveLength(0)
  })
})

describe('brouillonsEnregistres', () => {
  it('liste un brouillon de session commence, pas seulement les saisies libres', async () => {
    const m = await onglet()
    m.enregistrer('6', { sessionId: '6', type: 'formation', participants: [{ nom: 'A', entreeBrut: '11' }] })
    m.enregistrer('manuel-1', { sessionId: 'manuel-1', manuel: true, intitule: 'Atelier', lieu: 'Libreville' })
    expect(m.brouillonsEnregistres().map(b => b.id).sort()).toEqual(['6', 'manuel-1'])
  })
})

describe('aDuContenu', () => {
  it("une saisie libre sans information n'est pas un compte rendu", async () => {
    const m = await onglet()
    const vide = { sessionId: 'manuel-1', manuel: true, codeFormation: ' ', type: 'formation', infosModifiees: true }
    expect(m.aDuContenu(vide)).toBe(false)
    expect(m.aDuContenu({ ...vide, intitule: 'Freinage' })).toBe(true)
    expect(m.aDuContenu({ sessionId: 's1', infosModifiees: true })).toBe(true)
  })
})

describe('un enregistrement refuse par le serveur', () => {
  async function refuser(status, json) {
    const a = await onglet()
    a.adopter('42', { ...V1, sessionId: '42' })
    reponse = () => ({ status, json })
    const refus = vi.fn()
    a.surveillerRefus('42', refus)
    a.enregistrer('42', { ...V1, sessionId: '42', textes: { a: 'v2' } })
    await envoyer()
    return { a, refus }
  }

  it('403 : le motif est signale a l ecran', async () => {
    const { refus } = await refuser(403, { detail: 'Interdit.' })
    expect(refus).toHaveBeenCalledWith(expect.stringMatching(/pas le droit/))
  })

  it('400 stagiaire hors session : message clair', async () => {
    const { refus } = await refuser(400, { erreur: 'stagiaire hors session' })
    expect(refus).toHaveBeenCalledWith(expect.stringMatching(/ne fait pas partie de la session/))
  })

  it('un enregistrement reussi efface le refus', async () => {
    const { a, refus } = await refuser(403, {})
    reponse = corps => ({ status: 200, json: { ecrit: true, brouillon: { ...corps, revision: corps.revision + 1 } } })
    a.enregistrer('42', { ...V1, sessionId: '42', textes: { a: 'v3' } })
    await envoyer()
    expect(refus).toHaveBeenLastCalledWith(null)
  })
})

describe('un envoi accepte dont le serveur a reimpose le contenu', () => {
  const LIE = {
    ...V1, sessionId: '42', intitule: 'Faux', codeFormation: 'X', lieu: 'Ailleurs', nbJours: 9,
    participants: [{ id: '', nom: 'dupont', prenom: 'alice', pays: '', present: true, entreeBrut: '9' }],
  }
  const IMPOSE = {
    intitule: 'Diagnostic', codeFormation: 'ABC-101', lieu: 'Douala', nbJours: 3,
    participants: [
      { id: '7', nom: 'DUPONT', prenom: 'Alice', pays: 'Cameroun', present: true, entreeBrut: '9' },
      { id: '8', nom: 'DURAND', prenom: 'Bob', pays: 'Cameroun', present: false, entreeBrut: '' },
    ],
  }
  const reimposer = (corps, plus = {}) => ({
    status: 200, json: { ecrit: true, brouillon: { ...corps, ...IMPOSE, ...plus, revision: corps.revision + 1 } },
  })

  it('la copie d\'ici, restee telle quelle, devient la version du serveur', async () => {
    const a = await onglet()
    a.adopter('42', LIE)
    reponse = corps => reimposer(corps)
    a.enregistrer('42', { ...LIE, textes: { a: 'v2' } })
    await envoyer()
    expect(local()['42']).toMatchObject({ intitule: 'Diagnostic', codeFormation: 'ABC-101', lieu: 'Douala',
      nbJours: 3, revision: 2, textes: { a: 'v2' }, ecrivain: expect.any(String) })
    expect(local()['42'].participants.map(p => [p.id, p.nom])).toEqual([['7', 'DUPONT'], ['8', 'DURAND']])
    expect(local()['42'].participants[0].entreeBrut).toBe('9')
    // Rien de nouveau a envoyer : la copie adoptee n'est pas renvoyee.
    await envoyer()
    expect(envois).toHaveLength(1)
  })

  it('une saisie faite pendant la requete est gardee telle quelle, rien n\'est fusionne', async () => {
    const a = await onglet()
    a.adopter('42', LIE)
    const repris = vi.fn()
    a.surveillerReprise('42', repris)
    reponse = corps => {
      a.enregistrer('42', { ...LIE, textes: { a: 'tape pendant l\'envoi' }, intitule: 'Saisi a la main' })
      return reimposer(corps)
    }
    a.enregistrer('42', { ...LIE, textes: { a: 'v2' } })
    await envoyer()
    expect(local()['42']).toMatchObject({ textes: { a: 'tape pendant l\'envoi' }, intitule: 'Saisi a la main',
      nbJours: 9, revision: 2 })
    expect(repris).not.toHaveBeenCalled()
  })

  it('un changement de session pendant la requete ne recoit rien de l\'ancienne', async () => {
    const a = await onglet()
    a.adopter('42', LIE)
    reponse = corps => {
      a.enregistrer('42', { ...LIE, sessionId: '43', intitule: 'Autre session' })
      return reimposer(corps)
    }
    a.enregistrer('42', { ...LIE, textes: { a: 'v2' } })
    await envoyer()
    expect(local()['42']).toMatchObject({ sessionId: '43', intitule: 'Autre session', nbJours: 9 })
    expect(local()['42'].participants.map(p => p.nom)).toEqual(['dupont'])
  })

  it('la saisie en attente part telle quelle, puis la copie reprend la correction', async () => {
    const a = await onglet()
    a.adopter('42', LIE)
    const repris = vi.fn()
    a.surveillerReprise('42', repris)
    let premier = true
    reponse = corps => {
      if (premier) {
        premier = false
        a.enregistrer('42', { ...LIE, textes: { a: 'suite' } })
      }
      return reimposer(corps)
    }
    a.enregistrer('42', { ...LIE, textes: { a: 'v2' } })
    await envoyer()
    await envoyer()
    expect(envois).toHaveLength(2)
    expect(envois[1]).toMatchObject({ revision: 2, intitule: 'Faux', textes: { a: 'suite' } })
    expect(local()['42']).toMatchObject({ intitule: 'Diagnostic', nbJours: 3, revision: 3, textes: { a: 'suite' } })
    expect(repris).toHaveBeenCalledTimes(1)
    expect(repris.mock.calls[0][0]).toMatchObject({ intitule: 'Diagnostic', textes: { a: 'suite' } })
    expect(a.inchangeDepuis({ ...LIE, textes: { a: 'suite' } }, repris.mock.calls[0][1])).toBe(true)
    // La copie reprise n'est pas renvoyee.
    await envoyer()
    expect(envois).toHaveLength(2)
  })

  it('un participant ajoute pendant la requete reste', async () => {
    const a = await onglet()
    a.adopter('42', LIE)
    const ajoute = { id: 'm-1', nom: 'Nouveau', prenom: 'Zed', present: true, entreeBrut: '5' }
    reponse = corps => {
      a.enregistrer('42', { ...LIE, participants: [...LIE.participants, ajoute], textes: { a: 'v3' } })
      return reimposer(corps)
    }
    a.enregistrer('42', { ...LIE, textes: { a: 'v2' } })
    await envoyer()
    expect(local()['42'].participants.map(p => p.nom)).toEqual(['dupont', 'Nouveau'])
  })

  it('sans difference avec ce qui a ete envoye, la copie n\'est pas reecrite', async () => {
    const a = await onglet()
    a.adopter('42', LIE)
    a.enregistrer('42', { ...LIE, textes: { a: 'v2' } })
    await envoyer()
    expect(local()['42']).toMatchObject({ intitule: 'Faux', nbJours: 9, revision: 2 })
    expect(envois).toHaveLength(1)
  })

  it('une copie ecrite par un autre onglet n\'est pas touchee', async () => {
    const a = await onglet()
    a.adopter('42', LIE)
    reponse = corps => {
      stockage.set('cfao.comptes-rendus.f1', JSON.stringify({ '42': { ...LIE, ecrivain: 'autre', revision: 5, intitule: 'Autre' } }))
      return reimposer(corps)
    }
    a.enregistrer('42', { ...LIE, textes: { a: 'v2' } })
    await envoyer()
    expect(local()['42']).toMatchObject({ intitule: 'Autre', revision: 5 })
  })
})

describe('un envoi refuse faute du verrou', () => {
  const LIE = { ...V1, sessionId: '42' }

  it('previent l\'ecran, garde la saisie et la renvoie sur demande', async () => {
    const a = await onglet()
    a.adopter('42', LIE)
    reponse = () => ({ status: 423, json: { verrou: { detenteurNom: 'Awa K.' } } })
    const prevenu = vi.fn()
    a.surveillerVerrou('42', prevenu)
    a.enregistrer('42', { ...LIE, textes: { a: 'saisie' } })
    await envoyer()
    expect(prevenu).toHaveBeenCalledWith(expect.objectContaining({ verrou: { detenteurNom: 'Awa K.' } }))
    expect(local()['42'].textes.a).toBe('saisie')
    expect(a.aEnvoyer('42')).toBe(true)

    // Le verrou revient : la saisie gardee repart.
    reponse = corps => ({ status: 200, json: { ecrit: true, brouillon: { ...corps, revision: corps.revision + 1 } } })
    envois = []
    expect(await a.renvoyer('42')).toBe(true)
    expect(envois).toMatchObject([{ textes: { a: 'saisie' } }])
    expect(a.aEnvoyer('42')).toBe(false)
  })

  it('un 423 sans corps lisible previent quand meme', async () => {
    const a = await onglet()
    a.adopter('42', LIE)
    const put = globalThis.fetch
    vi.stubGlobal('fetch', async (url, options = {}) => (options.method === 'PUT'
      ? { ok: false, status: 423, json: async () => { throw new Error('vide') } }
      : put(url, options)))
    const prevenu = vi.fn()
    a.surveillerVerrou('42', prevenu)
    a.enregistrer('42', { ...LIE, textes: { a: 'saisie' } })
    await envoyer()
    expect(prevenu).toHaveBeenCalledWith({ verrouille: true, verrou: null })
  })
})

describe('un compte rendu deja ouvert pour la session', () => {
  const LIE = { ...V1, sessionId: '42' }
  const DISTANT = { ...LIE, _id: 'srv-9', textes: { a: 'poste B' }, revision: 4 }
  const adoption = () => ({ status: 409, json: { ecrit: false, conflit: true, adoption: true, brouillon: DISTANT } })

  it('previent l\'adoption, pas le conflit de versions', async () => {
    const a = await onglet()
    a.adopter('42', LIE)
    reponse = adoption
    const adopte = vi.fn()
    const conflit = vi.fn()
    a.surveillerAdoption('42', adopte)
    a.surveiller('42', conflit)
    a.enregistrer('42', { ...LIE, textes: { a: 'saisie' } })
    await envoyer()
    expect(adopte).toHaveBeenCalledWith(expect.objectContaining({ _id: 'srv-9' }))
    expect(conflit).not.toHaveBeenCalled()
  })

  it('adopter met la saisie d\'ici de cote et les envois suivants visent le compte rendu adopte', async () => {
    const a = await onglet()
    a.adopter('42', LIE)
    a.enregistrer('42', { ...LIE, textes: { a: 'saisie' } })
    const { version: v, copie } = a.adopterAdoption('42', DISTANT)
    expect(v).toMatchObject({ identServeur: 'srv-9', textes: { a: 'poste B' } })
    expect(copie.textes.a).toBe('saisie')
    expect(a.identServeur('42')).toBe('srv-9')
    expect(a.copiesDeCote('42')).toHaveLength(1)
    expect(a.copiesDeCote('42')[0].copie.textes.a).toBe('saisie')

    // L'envoi differe de l'ancienne saisie est annule.
    await envoyer()
    expect(envois).toEqual([])

    const urls = []
    const put = globalThis.fetch
    vi.stubGlobal('fetch', async (url, options = {}) => { urls.push(url); return put(url, options) })
    a.enregistrer('42', { ...LIE, textes: { a: 'suite' } })
    await envoyer()
    expect(urls).toHaveLength(1)
    expect(urls[0]).toMatch(/\/srv-9$/)
    expect(envois[0].revision).toBe(4)
  })
})

describe('les corrections apres audit', () => {
  const LIE = { ...V1, sessionId: '42' }
  const DISTANT = { ...LIE, _id: 'srv-9', textes: { a: 'poste B' }, revision: 4 }

  it('adopter purge l\'envoi differe : la saisie en attente ne part pas par-dessus la version reprise', async () => {
    const a = await onglet()
    a.adopter('42', LIE)
    a.enregistrer('42', { ...LIE, textes: { a: 'saisie' } })
    expect(a.aEnvoyer('42')).toBe(true)
    a.mettreDeCote('42', a.recuperer('42'))
    a.adopter('42', DISTANT)
    expect(a.aEnvoyer('42')).toBe(false)
    await envoyer()
    expect(envois).toEqual([])
    expect(a.copiesDeCote('42')[0].copie.textes.a).toBe('saisie')
  })

  it('la reponse d\'un envoi parti avant l\'adoption est ignoree : rien ne reste a renvoyer', async () => {
    const a = await onglet()
    a.adopter('42', LIE)
    const put = globalThis.fetch
    let repondre
    vi.stubGlobal('fetch', (url, options = {}) => (options.method === 'PUT'
      ? new Promise(r => { repondre = () => r({ ok: false, status: 423, json: async () => ({ verrou: null }) }) })
      : put(url, options)))
    const prevenu = vi.fn()
    a.surveillerVerrou('42', prevenu)
    a.enregistrer('42', { ...LIE, textes: { a: 'saisie' } })
    await vi.advanceTimersByTimeAsync(2000)
    expect(repondre).toBeTypeOf('function')
    a.adopter('42', DISTANT)
    repondre()
    await vi.advanceTimersByTimeAsync(10)
    expect(a.aEnvoyer('42')).toBe(false)
    expect(prevenu).not.toHaveBeenCalled()
  })

  it('adopterAdoption remet la connexion a connecte', async () => {
    const a = await onglet()
    a.adopter('42', LIE)
    const etats = []
    a.surveillerConnexion('42', ok => etats.push(ok))
    reponse = () => ({ status: 500, json: {} })
    a.enregistrer('42', { ...LIE, textes: { a: 'saisie' } })
    await envoyer()
    expect(etats).toEqual([false])
    a.adopterAdoption('42', DISTANT)
    expect(etats).toEqual([false, true])
  })

  it('adopterAdoption sans saisie locale ne rend aucune copie', async () => {
    const a = await onglet()
    const { copie } = a.adopterAdoption('42', DISTANT)
    expect(copie).toBeNull()
    expect(a.copiesDeCote('42')).toEqual([])
  })

  it('le PUT d\'un brouillon adopte vise l\'identifiant serveur sans identServeur', async () => {
    const a = await onglet()
    a.adopterAdoption('42', DISTANT)
    a.enregistrer('42', { ...LIE, textes: { a: 'suite' } })
    await envoyer()
    expect(envois).toHaveLength(1)
    expect(envois[0]._id).toBe('srv-9')
    expect(envois[0]).not.toHaveProperty('identServeur')
  })

  it('oublier sur un refus 423 n\'efface rien et le signale', async () => {
    const a = await onglet()
    a.adopter('42', LIE)
    stockage.set('cfao.comptes-rendus.f1', JSON.stringify({ 42: LIE }))
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 423, json: async () => ({ verrou: { detenteurNom: 'Awa K.' } }) }))
    const refus = vi.fn()
    a.surveillerRefus('42', refus)
    const motif = await a.oublier('42')
    expect(motif).toMatch(/ne peut pas être supprimé/)
    expect(refus).toHaveBeenCalledWith(motif)
    expect(local()['42']).toBeTruthy()
  })

  it('oublier efface en local quand le serveur accepte ou ne connait pas le compte rendu', async () => {
    for (const reponse of [
      { ok: true, status: 200, json: async () => ({ supprime: true }) },
      { ok: false, status: 404, json: async () => ({}) },
    ]) {
      const a = await onglet()
      a.adopter('42', LIE)
      vi.stubGlobal('fetch', async () => reponse)
      expect(await a.oublier('42')).toBeNull()
      expect(local()['42']).toBeUndefined()
    }
  })

  it('oublier n efface rien quand le serveur refuse la suppression (403)', async () => {
    const a = await onglet()
    a.adopter('42', LIE)
    vi.stubGlobal('fetch', async () => ({ ok: false, status: 403, json: async () => ({ erreur: 'x' }), text: async () => '' }))
    expect(await a.oublier('42')).toMatch(/depuis votre compte/)
    expect(local()['42']).toBeTruthy()
  })

  it('oublier n efface rien quand le serveur echoue ou ne repond pas', async () => {
    for (const panne of [
      async () => ({ ok: false, status: 500, json: async () => ({}) }),
      async () => { throw new Error('hors ligne') },
    ]) {
      const a = await onglet()
      a.adopter('42', LIE)
      vi.stubGlobal('fetch', panne)
      expect(await a.oublier('42')).toMatch(/n’a pas pu être supprimé/)
      expect(local()['42']).toBeTruthy()
    }
  })
})

describe('un serveur qui ne repond plus', () => {
  const LIE = { ...V1, sessionId: '42' }

  it('previent de la panne puis du retour, la saisie repart avec renvoyer', async () => {
    const a = await onglet()
    a.adopter('42', LIE)
    const etats = []
    a.surveillerConnexion('42', ok => etats.push(ok))
    reponse = () => ({ status: 500, json: {} })
    a.enregistrer('42', { ...LIE, textes: { a: 'saisie' } })
    await envoyer()
    expect(etats).toEqual([false])
    expect(a.aEnvoyer('42')).toBe(true)
    expect(local()['42'].textes.a).toBe('saisie')

    reponse = corps => ({ status: 200, json: { ecrit: true, brouillon: { ...corps, revision: corps.revision + 1 } } })
    expect(await a.renvoyer('42')).toBe(true)
    expect(etats).toEqual([false, true])
    expect(a.aEnvoyer('42')).toBe(false)
  })

  it('renvoyer sans copie locale ne fait rien', async () => {
    const a = await onglet()
    expect(await a.renvoyer('42')).toBe(false)
    expect(envois).toEqual([])
  })
})

describe('les copies mises de cote', () => {
  it('ne gardent que les cinq plus recentes et ignorent une copie identique de suite', async () => {
    const a = await onglet()
    for (let i = 0; i < 7; i++) a.mettreDeCote('42', { ...V1, sessionId: '42', textes: { a: `v${i}` } })
    a.mettreDeCote('42', { ...V1, sessionId: '42', textes: { a: 'v6' } })
    const liste = a.copiesDeCote('42')
    expect(liste.map(c => c.copie.textes.a)).toEqual(['v2', 'v3', 'v4', 'v5', 'v6'])
  })
})

describe('l\'historique d\'un compte rendu', () => {
  it('rend la liste, vide sans historique, null si le serveur ne repond pas', async () => {
    const a = await onglet()
    const repondre = (status, json) => vi.stubGlobal('fetch', async () => ({ ok: status >= 200 && status < 300, status, json: async () => json }))
    repondre(200, { historique: [{ revision: 2 }] })
    expect(await a.chargerHistorique('42')).toEqual([{ revision: 2 }])
    repondre(404, {})
    expect(await a.chargerHistorique('42')).toEqual([])
    repondre(500, {})
    expect(await a.chargerHistorique('42')).toBeNull()
  })
})

describe('le lecteur des comptes rendus', () => {
  function serveur(json) {
    vi.stubGlobal('fetch', async (url, options = {}) => {
      if (options.method === 'PUT') envois.push(JSON.parse(options.body))
      return { ok: true, status: 200, json: async () => json }
    })
  }
  const NEUF = { s1: { sessionId: 's1', textes: { a: 'neuf' }, modifieLe: '2000-01-01T00:00:00.000Z' } }

  it('n\'envoie jamais rien, meme un brouillon present sur son poste', async () => {
    vi.stubGlobal('sessionStorage', {
      getItem: k => (k === 'cfao_mock_user' ? '{"id":"l1","roles":["lecteur_cr"]}' : null),
      setItem() {}, removeItem() {},
    })
    const a = await onglet()
    stockage.set('cfao.comptes-rendus.l1', JSON.stringify(NEUF))
    serveur({ brouillons: [] })
    await a.synchroniser()
    a.enregistrer('s1', { ...NEUF.s1, textes: { a: 'modifie' } })
    await envoyer()
    expect(envois).toEqual([])
  })

  it('un formateur garde ses envois', async () => {
    const a = await onglet()
    stockage.set('cfao.comptes-rendus.f1', JSON.stringify(NEUF))
    serveur({ brouillons: [] })
    await a.synchroniser()
    await envoyer()
    expect(envois).toHaveLength(1)
  })

  it('les formateurs donnes par le service accompagnent chaque compte rendu', async () => {
    const a = await onglet()
    stockage.set('cfao.comptes-rendus.f1', JSON.stringify(NEUF))
    serveur({ brouillons: [], formateurs: { s1: ['Awa K.', 'Paul D.'] } })
    await a.synchroniser()
    expect(a.brouillonsEnregistres().map(b => b.formateurs)).toEqual([['Awa K.', 'Paul D.']])
  })
})

describe('le formateur qui lit aussi les comptes rendus des autres', () => {
  const D_AUTRUI = { _id: 'cr9', sessionId: 's9', textes: { a: 'serveur' }, modifieLe: '2000-01-01T00:00:00.000Z' }
  const A_LUI = { sessionId: 's1', textes: { a: 'le sien' }, modifieLe: '2000-01-01T00:00:00.000Z' }
  function serveur(json) {
    vi.stubGlobal('fetch', async (url, options = {}) => {
      if (options.method === 'PUT') envois.push(JSON.parse(options.body))
      return { ok: true, status: 200, json: async () => json }
    })
  }

  it("consulte celui d'un autre sans jamais le renvoyer, et garde ses envois", async () => {
    const a = await onglet()
    // Une copie d'ici plus recente que celle du serveur ne repart pas.
    stockage.set('cfao.comptes-rendus.f1', JSON.stringify({
      cr9: { ...D_AUTRUI, textes: { a: 'retouche ici' }, modifieLe: '2001-01-01T00:00:00.000Z' }, s1: A_LUI,
    }))
    serveur({ brouillons: [D_AUTRUI], consultation: ['cr9'] })
    await a.synchroniser()
    a.enregistrer('cr9', { ...D_AUTRUI, textes: { a: 'modifie' } })
    await envoyer()
    expect(envois.map(e => e._id)).toEqual(['s1'])
    expect(a.enConsultation('cr9')).toBe(true)
    expect(a.enConsultation('s1')).toBe(false)
    const parId = Object.fromEntries(a.brouillonsEnregistres().map(b => [b.id, b.consultation]))
    expect(parId).toEqual({ cr9: true, s1: false })
  })

  it('ne garde pas une consultation que le service ne donne plus', async () => {
    const a = await onglet()
    serveur({ brouillons: [D_AUTRUI], consultation: ['cr9'] })
    await a.synchroniser()
    serveur({ brouillons: [D_AUTRUI] })
    await a.synchroniser()
    expect(a.enConsultation('cr9')).toBe(false)
  })
})
