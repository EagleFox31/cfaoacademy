import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Un navigateur et un serveur de verrou pilotables : `routes` donne, par
// « METHODE /chemin », la reponse du serveur (`'panne'` : il ne repond pas).
let stockage
let appels
let routes
let ecouteurs

const reponse = (status, json = {}) => ({ status, json })

function navigateur() {
  stockage = new Map()
  appels = []
  routes = {}
  ecouteurs = {}
  const magasin = m => ({
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
  })
  const ecoute = {
    addEventListener: (nom, f) => { (ecouteurs[nom] ||= []).push(f) },
    removeEventListener: (nom, f) => { ecouteurs[nom] = (ecouteurs[nom] || []).filter(x => x !== f) },
  }
  vi.stubGlobal('localStorage', magasin(stockage))
  vi.stubGlobal('sessionStorage', magasin(new Map([['cfao_mock_user', '{"id":"f1"}']])))
  vi.stubGlobal('window', ecoute)
  vi.stubGlobal('document', { visibilityState: 'visible', ...ecoute })
  vi.stubGlobal('fetch', async (url, options = {}) => {
    const methode = options.method || 'GET'
    const chemin = url.split('/brouillons')[1]
    appels.push({ methode, chemin, options })
    const route = routes[`${methode} ${chemin}`]
    // Une route peut repondre plus tard (promesse) : serveur lent ou requete en vol.
    const r = await (typeof route === 'function' ? route(options) : route)
    if (r === 'panne') throw new TypeError('reseau')
    const { status, json } = r || reponse(404)
    return { ok: status >= 200 && status < 300, status, json: async () => json }
  })
}

// Un onglet neuf : le module verrou et le module brouillons partagent leur etat.
async function onglet() {
  vi.resetModules()
  const brouillons = await import('./brouillonsCompteRendu')
  const verrou = await import('./verrouCompteRendu')
  return { brouillons, verrou }
}

const attendre = ms => vi.advanceTimersByTimeAsync(ms)
const methodes = () => appels.map(a => a.methode)
const dernier = quand => quand.mock.calls.at(-1)?.[0]
const LIE = { sessionId: '42', textes: { a: 'v1' }, phase: 1, revision: 1, ecrivain: 'x' }
const local = () => JSON.parse(stockage.get('cfao.comptes-rendus.f1'))

beforeEach(() => {
  vi.useFakeTimers()
  navigateur()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('le demarrage', () => {
  it('un verrou deja detenu par ce poste ouvre la saisie', async () => {
    const { verrou } = await onglet()
    routes['GET /42/verrou'] = reponse(200, { detenu: true })
    const quand = vi.fn()
    const arreter = verrou.suivreVerrou('42', quand)
    await attendre(0)
    expect(quand).toHaveBeenCalledTimes(1)
    expect(dernier(quand)).toEqual({ mode: 'edition' })
    expect(methodes()).toEqual(['GET'])
    arreter()
  })

  it('un verrou libre est pris, puis la saisie s\'ouvre', async () => {
    const { verrou } = await onglet()
    routes['GET /42/verrou'] = reponse(200, { libre: true, revision: 1 })
    routes['POST /42/verrou'] = reponse(200, { detenu: true })
    const quand = vi.fn()
    const arreter = verrou.suivreVerrou('42', quand)
    await attendre(0)
    expect(methodes()).toEqual(['GET', 'POST'])
    expect(dernier(quand)).toEqual({ mode: 'edition' })
    arreter()
  })

  it('un verrou tenu par un autre met l\'ecran en lecture', async () => {
    const { verrou } = await onglet()
    routes['GET /42/verrou'] = reponse(200, { libre: false, detenteurNom: 'Awa K.', prisLe: '2026-11-16T08:00:00Z' })
    const quand = vi.fn()
    const arreter = verrou.suivreVerrou('42', quand)
    await attendre(0)
    expect(dernier(quand)).toEqual({ mode: 'lecture', detenteurNom: 'Awa K.', prisLe: '2026-11-16T08:00:00Z' })
    expect(methodes()).toEqual(['GET'])
    arreter()
    // Rien n'etait detenu : rien a liberer.
    expect(methodes()).toEqual(['GET'])
  })

  it('un POST refuse parce qu\'un autre l\'a pris entre-temps met en lecture', async () => {
    const { verrou } = await onglet()
    routes['GET /42/verrou'] = reponse(200, { libre: true, revision: 1 })
    routes['POST /42/verrou'] = reponse(423, { verrou: { detenteurNom: 'Awa K.' } })
    const quand = vi.fn()
    const arreter = verrou.suivreVerrou('42', quand)
    await attendre(0)
    expect(dernier(quand)).toMatchObject({ mode: 'lecture', detenteurNom: 'Awa K.' })
    arreter()
  })

  it('pas encore de brouillon cote serveur : la saisie s\'ouvre', async () => {
    const { verrou } = await onglet()
    const quand = vi.fn()
    const arreter = verrou.suivreVerrou('42', quand)
    await attendre(0)
    expect(dernier(quand)).toEqual({ mode: 'edition' })
    expect(methodes()).toEqual(['GET'])
    arreter()
  })

  it('un identifiant non numerique n\'appelle pas le reseau', async () => {
    const { verrou } = await onglet()
    const quand = vi.fn()
    const arreter = verrou.suivreVerrou('manuel-1', quand)
    await attendre(60000)
    arreter()
    expect(dernier(quand)).toEqual({ mode: 'libre' })
    expect(appels).toEqual([])
  })

  it('prendre accorde l\'edition ou renvoie celui qui tient le verrou', async () => {
    const { verrou } = await onglet()
    routes['POST /42/verrou'] = reponse(200, { detenu: true })
    expect(await verrou.prendre('42')).toEqual({ mode: 'edition' })
    routes['POST /42/verrou'] = reponse(423, { verrou: { detenteurNom: 'Awa K.' } })
    expect(await verrou.prendre('42')).toMatchObject({ mode: 'lecture', detenteurNom: 'Awa K.' })
    routes['POST /42/verrou'] = 'panne'
    expect(await verrou.prendre('42')).toEqual({ mode: 'horsLigne', detient: false })
  })

  it('un compte rendu inconnu du serveur : saisie ouverte, rien a liberer a l\'arret', async () => {
    const { verrou } = await onglet()
    const arreter = verrou.suivreVerrou('42', vi.fn())
    await attendre(0)
    arreter()
    expect(methodes()).toEqual(['GET'])
  })

  it('le createur qui part avant le premier signe de vie rend le verrou que son envoi lui a donne', async () => {
    const { verrou } = await onglet()
    verrou.suivreVerrou('42', vi.fn())
    await attendre(0)
    stockage.set('cfao.comptes-rendus.f1', JSON.stringify({ 42: LIE }))
    ecouteurs.pagehide.forEach(f => f({ persisted: false }))
    await attendre(0)
    expect(methodes()).toEqual(['GET', 'DELETE'])
  })
})

describe('le depart de la page', () => {
  // Recette 5 jours : le verrou rendu avant le dernier envoi, celui-ci
  // etait refuse (423) et la fin du rapport ne restait que dans le navigateur.
  async function enEdition() {
    const o = await onglet()
    o.brouillons.adopter('42', LIE)
    routes['GET /42/verrou'] = reponse(200, { detenu: true })
    routes['DELETE /42/verrou'] = reponse(200, {})
    routes['PUT /42'] = options => reponse(200, { ecrit: true, brouillon: { ...JSON.parse(options.body), revision: 2 } })
    const arreter = o.verrou.suivreVerrou('42', vi.fn())
    await attendre(0)
    appels.length = 0
    return { ...o, arreter }
  }

  it('la saisie en attente part avant que le verrou soit rendu', async () => {
    const { brouillons, arreter } = await enEdition()
    brouillons.enregistrer('42', { ...LIE, textes: { a: 'appreciation' } })
    arreter()
    await attendre(0)
    expect(methodes()).toEqual(['PUT', 'DELETE'])
    expect(JSON.parse(appels[0].options.body)).toMatchObject({ textes: { a: 'appreciation' } })
  })

  it("l'ecran qui enregistre en se fermant, juste apres l'arret du verrou, est envoye d'abord", async () => {
    const { brouillons, arreter } = await enEdition()
    arreter()
    brouillons.enregistrer('42', { ...LIE, textes: { a: 'termine' } })
    await attendre(0)
    expect(methodes()).toEqual(['PUT', 'DELETE'])
  })

  it("l'etape suivante ne prend le verrou qu'une fois rendu par la precedente", async () => {
    const { brouillons, verrou, arreter } = await enEdition()
    brouillons.enregistrer('42', { ...LIE, textes: { a: 'etape 3' } })
    arreter()
    const quand = vi.fn()
    const suivante = verrou.suivreVerrou('42', quand)
    await attendre(0)
    expect(methodes()).toEqual(['PUT', 'DELETE', 'GET'])
    expect(dernier(quand)).toEqual({ mode: 'edition' })
    suivante()
  })

  it('une saisie restee sans reponse repart avant que le verrou soit rendu', async () => {
    const { brouillons, arreter } = await enEdition()
    const put = routes['PUT /42']
    routes['PUT /42'] = 'panne'
    brouillons.enregistrer('42', { ...LIE, textes: { a: 'hors ligne' } })
    await attendre(1000)
    routes['PUT /42'] = put
    appels.length = 0
    arreter()
    await attendre(0)
    expect(methodes()).toEqual(['PUT', 'DELETE'])
    expect(brouillons.aEnvoyer('42')).toBe(false)
  })

  it('un envoi deja parti est attendu, et la saisie faite pendant repart, avant que le verrou soit rendu', async () => {
    const { brouillons, arreter } = await enEdition()
    const put = routes['PUT /42']
    const reponses = []
    routes['PUT /42'] = options => new Promise(fin => { reponses.push(() => fin(put(options))) })
    brouillons.enregistrer('42', { ...LIE, textes: { a: 'en vol' } })
    await attendre(1000)
    expect(methodes()).toEqual(['PUT'])
    arreter()
    brouillons.enregistrer('42', { ...LIE, textes: { a: 'en vol, suite' } })
    await attendre(0)
    // Le DELETE ne double pas le PUT sans reponse : il serait refuse (423).
    expect(methodes()).toEqual(['PUT'])
    reponses.shift()()
    await attendre(0)
    expect(methodes()).toEqual(['PUT', 'PUT'])
    expect(JSON.parse(appels[1].options.body)).toMatchObject({ textes: { a: 'en vol, suite' } })
    reponses.shift()()
    await attendre(0)
    expect(methodes()).toEqual(['PUT', 'PUT', 'DELETE'])
    expect(brouillons.aEnvoyer('42')).toBe(false)
  })

  it("un serveur qui ne repond plus ne bloque l'etape suivante que quelques secondes", async () => {
    const { brouillons, verrou, arreter } = await enEdition()
    routes['PUT /42'] = () => new Promise(() => {})
    brouillons.enregistrer('42', { ...LIE, textes: { a: 'serveur lent' } })
    arreter()
    const quand = vi.fn()
    const suivante = verrou.suivreVerrou('42', quand)
    await attendre(0)
    expect(methodes()).toEqual(['PUT'])
    expect(quand).not.toHaveBeenCalled()
    await attendre(verrou.ATTENTE_LIBERATION)
    // La page suivante a pris le relais : le DELETE tardif ne part plus.
    expect(methodes()).toEqual(['PUT', 'GET'])
    expect(dernier(quand)).toEqual({ mode: 'edition' })
    suivante()
  })
})

describe('le signe de vie', () => {
  it('part toutes les 30 s ; la saisie n\'est declaree qu\'apres noterSaisie', async () => {
    const { verrou } = await onglet()
    routes['GET /42/verrou'] = reponse(200, { detenu: true })
    routes['PATCH /42/verrou'] = reponse(200, {})
    const arreter = verrou.suivreVerrou('42', vi.fn())
    await attendre(29000)
    expect(methodes()).toEqual(['GET'])
    await attendre(1000)
    verrou.noterSaisie('42')
    await attendre(30000)
    await attendre(30000)
    const signes = appels.filter(a => a.methode === 'PATCH').map(a => JSON.parse(a.options.body))
    expect(signes).toEqual([{ saisie: false }, { saisie: true }, { saisie: false }])
    arreter()
  })
})

describe('un signe de vie refuse (423) : le verrou est perdu', () => {
  // Ce poste detenait le verrou ; sa saisie est restee en souffrance parce
  // que le serveur l'a refusee faute du verrou.
  async function perdu() {
    const o = await onglet()
    o.brouillons.adopter('42', LIE)
    routes['GET /42/verrou'] = reponse(200, { detenu: true })
    routes['PATCH /42/verrou'] = reponse(423, { verrou: { detenteurNom: 'Awa K.' } })
    routes['PUT /42'] = reponse(423, { verrou: { detenteurNom: 'Awa K.' } })
    const quand = vi.fn()
    const arreter = o.verrou.suivreVerrou('42', quand)
    await attendre(0)
    o.brouillons.enregistrer('42', { ...LIE, textes: { a: 'saisie' } })
    await attendre(1000)
    expect(o.brouillons.aEnvoyer('42')).toBe(true)
    return { ...o, quand, arreter }
  }

  it('libre et sans changement de version : le verrou est repris et la copie locale renvoyee', async () => {
    const { quand, arreter } = await perdu()
    routes['GET /42/verrou'] = reponse(200, { libre: true, revision: 1 })
    routes['POST /42/verrou'] = reponse(200, { detenu: true })
    routes['PUT /42'] = options => reponse(200, { ecrit: true, brouillon: { ...JSON.parse(options.body), revision: 2 } })
    appels.length = 0
    await attendre(29000)
    await attendre(0)
    expect(methodes()).toEqual(['PATCH', 'GET', 'POST', 'PUT'])
    expect(JSON.parse(appels[3].options.body)).toMatchObject({ textes: { a: 'saisie' }, revision: 1 })
    expect(dernier(quand)).toEqual({ mode: 'edition' })
    arreter()
  })

  it('version changee avec une saisie en souffrance : copie mise de cote, jamais ecrasee', async () => {
    const { brouillons, quand, arreter } = await perdu()
    const distant = { ...LIE, textes: { a: 'poste B' }, revision: 5 }
    routes['GET /42/verrou'] = reponse(200, { libre: true, revision: 5 })
    routes['GET /42'] = reponse(200, distant)
    appels.length = 0
    await attendre(29000)
    await attendre(0)
    expect(methodes()).toEqual(['PATCH', 'GET', 'GET'])
    const etat = dernier(quand)
    expect(etat.mode).toBe('perime')
    expect(etat.copie.textes.a).toBe('saisie')
    expect(etat.distant).toMatchObject({ revision: 5, textes: { a: 'poste B' } })
    expect(brouillons.copiesDeCote('42')).toHaveLength(1)
    expect(brouillons.copiesDeCote('42')[0].copie.textes.a).toBe('saisie')
    // La copie d'ici n'est pas ecrasee par la version du serveur.
    expect(local()['42'].textes.a).toBe('saisie')

    // Les signes de vie suivants ne defont pas l'etat ni ne multiplient les copies.
    appels.length = 0
    await attendre(60000)
    expect(dernier(quand).mode).toBe('perime')
    expect(brouillons.copiesDeCote('42')).toHaveLength(1)
    expect(appels).toEqual([])
    arreter()
  })

  it('modifie ailleurs : la version du serveur a avance, un collegue n\'a pas pris la main', async () => {
    const { quand, arreter } = await perdu()
    routes['GET /42/verrou'] = reponse(200, { libre: true, revision: 5 })
    routes['GET /42'] = reponse(200, { ...LIE, textes: { a: 'poste B' }, revision: 5 })
    await attendre(29000)
    await attendre(0)
    expect(dernier(quand)).toMatchObject({ mode: 'perime', ailleurs: true })
    arreter()
  })

  it('un collegue a pris la main : meme version, verrou tenu par un autre', async () => {
    const { quand, arreter } = await perdu()
    routes['GET /42/verrou'] = reponse(200, { libre: false, detenteurNom: 'Awa K.' })
    routes['GET /42'] = reponse(200, { ...LIE, revision: 1 })
    await attendre(29000)
    await attendre(0)
    expect(dernier(quand)).toMatchObject({ mode: 'perime', ailleurs: false, detenteurNom: 'Awa K.' })
    arreter()
  })

  it('version du serveur illisible : la copie locale reste, la version est redemandee au signe de vie suivant', async () => {
    const { brouillons, quand, arreter } = await perdu()
    routes['GET /42/verrou'] = reponse(200, { libre: false, detenteurNom: 'Awa K.' })
    await attendre(29000)
    await attendre(0)
    expect(dernier(quand)).toMatchObject({ mode: 'perime', distant: null })
    expect(brouillons.copiesDeCote('42')).toHaveLength(1)

    routes['GET /42'] = reponse(200, { ...LIE, textes: { a: 'poste B' }, revision: 5 })
    await attendre(30000)
    expect(dernier(quand)).toMatchObject({ mode: 'perime', distant: { revision: 5 } })
    arreter()
  })

  it('la saisie encore en attente d\'envoi est mise de cote et ne part jamais apres l\'adoption', async () => {
    const o = await onglet()
    o.brouillons.adopter('42', LIE)
    routes['GET /42/verrou'] = reponse(200, { detenu: true })
    const quand = vi.fn()
    const arreter = o.verrou.suivreVerrou('42', quand)
    await attendre(0)
    o.brouillons.enregistrer('42', { ...LIE, textes: { a: 'saisie' } })
    const distant = { ...LIE, textes: { a: 'poste B' }, revision: 5 }
    routes['GET /42/verrou'] = reponse(200, { libre: false, detenteurNom: 'Awa K.' })
    routes['GET /42'] = reponse(200, distant)
    ecouteurs.online.forEach(f => f())
    await attendre(100)
    expect(dernier(quand).mode).toBe('perime')
    // L'ecran adopte la version du serveur : plus rien ne doit partir.
    o.brouillons.adopter('42', distant)
    appels.length = 0
    await attendre(2000)
    expect(appels.filter(a => a.methode === 'PUT')).toEqual([])
    expect(o.brouillons.copiesDeCote('42')[0].copie.textes.a).toBe('saisie')
    arreter()
  })

  it('verrou pris par un autre sans saisie en souffrance : lecture', async () => {
    const o = await onglet()
    routes['GET /42/verrou'] = reponse(200, { detenu: true })
    routes['PATCH /42/verrou'] = reponse(423, { verrou: { detenteurNom: 'Awa K.' } })
    const quand = vi.fn()
    const arreter = o.verrou.suivreVerrou('42', quand)
    await attendre(0)
    routes['GET /42/verrou'] = reponse(200, { libre: false, detenteurNom: 'Awa K.', prisLe: '2026-11-16T08:00:00Z' })
    await attendre(30000)
    expect(dernier(quand)).toMatchObject({ mode: 'lecture', detenteurNom: 'Awa K.' })
    arreter()
  })

  it('verrou pris par un autre avec une saisie en souffrance : elle est mise de cote', async () => {
    const { brouillons, quand, arreter } = await perdu()
    routes['GET /42/verrou'] = reponse(200, { libre: false, detenteurNom: 'Awa K.' })
    routes['GET /42'] = reponse(200, { ...LIE, revision: 3 })
    await attendre(29000)
    await attendre(0)
    expect(dernier(quand).mode).toBe('perime')
    expect(brouillons.copiesDeCote('42')).toHaveLength(1)
    arreter()
  })
})

describe('la connexion', () => {
  it('une panne passe en hors ligne ; le retour de la connexion reprend', async () => {
    const { verrou } = await onglet()
    routes['GET /42/verrou'] = reponse(200, { detenu: true })
    routes['PATCH /42/verrou'] = 'panne'
    const quand = vi.fn()
    const arreter = verrou.suivreVerrou('42', quand)
    await attendre(30000)
    expect(dernier(quand)).toEqual({ mode: 'horsLigne', detient: true })

    routes['PATCH /42/verrou'] = reponse(200, {})
    ecouteurs.online.forEach(f => f())
    await attendre(0)
    expect(dernier(quand)).toEqual({ mode: 'edition' })
    arreter()
  })

  it('un lecteur qui perd le reseau reste lecteur : hors ligne sans le verrou', async () => {
    const { verrou } = await onglet()
    routes['GET /42/verrou'] = reponse(200, { libre: false, detenteurNom: 'Awa K.' })
    const quand = vi.fn()
    const arreter = verrou.suivreVerrou('42', quand)
    await attendre(0)
    routes['GET /42/verrou'] = 'panne'
    await attendre(30000)
    expect(dernier(quand)).toEqual({ mode: 'horsLigne', detient: false })
    arreter()
    expect(methodes().filter(m => m === 'DELETE')).toEqual([])
  })

  it('un serveur muet des le depart sur un compte jamais envoye ouvre la saisie hors ligne', async () => {
    const { verrou } = await onglet()
    routes['GET /42/verrou'] = 'panne'
    const quand = vi.fn()
    const arreter = verrou.suivreVerrou('42', quand)
    await attendre(0)
    expect(dernier(quand)).toEqual({ mode: 'horsLigne', detient: true })
    arreter()
  })

  it('un lecteur dont le compte rendu disparait du serveur reste lecteur', async () => {
    const { verrou } = await onglet()
    routes['GET /42/verrou'] = reponse(200, { libre: false, detenteurNom: 'Awa K.' })
    const quand = vi.fn()
    const arreter = verrou.suivreVerrou('42', quand)
    await attendre(0)
    routes['GET /42/verrou'] = reponse(404)
    ecouteurs.online.forEach(f => f())
    await attendre(0)
    expect(dernier(quand).mode).toBe('lecture')
    arreter()
  })

  it('repriseEnCours est vrai pendant la redemande d\'etat', async () => {
    const { verrou } = await onglet()
    routes['GET /42/verrou'] = reponse(200, { detenu: true })
    const arreter = verrou.suivreVerrou('42', vi.fn())
    await attendre(0)
    expect(verrou.repriseEnCours('42')).toBe(false)
    verrou.reprendreMaintenant('42')
    expect(verrou.repriseEnCours('42')).toBe(true)
    await attendre(0)
    expect(verrou.repriseEnCours('42')).toBe(false)
    arreter()
  })

  it('une page mise en cache libere le verrou puis le reprend a son retour', async () => {
    const { verrou } = await onglet()
    routes['GET /42/verrou'] = reponse(200, { detenu: true })
    routes['DELETE /42/verrou'] = reponse(200, {})
    const quand = vi.fn()
    const arreter = verrou.suivreVerrou('42', quand)
    await attendre(0)
    ecouteurs.pagehide.forEach(f => f({ persisted: true }))
    await attendre(0)
    expect(methodes()).toEqual(['GET', 'DELETE'])

    // Le verrou est libre au retour : la saisie le reprend.
    routes['GET /42/verrou'] = reponse(200, { libre: true, revision: 0 })
    routes['POST /42/verrou'] = reponse(200, { detenu: true })
    ecouteurs.pageshow.forEach(f => f({ persisted: true }))
    await attendre(0)
    expect(methodes()).toEqual(['GET', 'DELETE', 'GET', 'POST'])
    expect(dernier(quand)).toEqual({ mode: 'edition' })
    arreter()
  })

  it('un depart de page non mise en cache arrete le suivi', async () => {
    const { verrou } = await onglet()
    routes['GET /42/verrou'] = reponse(200, { detenu: true })
    verrou.suivreVerrou('42', vi.fn())
    await attendre(0)
    ecouteurs.pagehide.forEach(f => f({ persisted: false }))
    await attendre(0)
    expect(methodes()).toEqual(['GET', 'DELETE'])
    expect(ecouteurs.pageshow).toEqual([])
  })

  it('un poste en veille (ecart d\'horloge > 60 s) redemande l\'etat au lieu d\'envoyer un signe de vie', async () => {
    const { brouillons, verrou } = await onglet()
    brouillons.adopter('42', LIE)
    routes['GET /42/verrou'] = reponse(200, { detenu: true })
    routes['PATCH /42/verrou'] = reponse(200, {})
    let t = 1000000
    const quand = vi.fn()
    const arreter = verrou.suivreVerrou('42', quand, { horloge: { now: () => t } })
    await attendre(0)
    appels.length = 0

    // Le poste dormait : le verrou a ete repris par un autre.
    t += 120000
    routes['GET /42/verrou'] = reponse(200, { libre: false, detenteurNom: 'Awa K.' })
    await attendre(30000)
    expect(methodes()).toEqual(['GET'])
    expect(dernier(quand)).toMatchObject({ mode: 'lecture', detenteurNom: 'Awa K.' })
    arreter()
  })

  it('un onglet de nouveau visible redemande l\'etat', async () => {
    const { verrou } = await onglet()
    routes['GET /42/verrou'] = reponse(200, { detenu: true })
    const arreter = verrou.suivreVerrou('42', vi.fn())
    await attendre(0)
    appels.length = 0
    ecouteurs.visibilitychange.forEach(f => f())
    await attendre(0)
    expect(methodes()).toEqual(['GET'])
    arreter()
  })
})

describe('l\'arret', () => {
  it('libere le verrou detenu par un DELETE keepalive', async () => {
    const { verrou } = await onglet()
    routes['GET /42/verrou'] = reponse(200, { detenu: true })
    const arreter = verrou.suivreVerrou('42', vi.fn())
    await attendre(0)
    arreter()
    // Apres la saisie en attente, s'il y en a une (`le depart de la page`).
    await attendre(0)
    const suppr = appels.filter(a => a.methode === 'DELETE')
    expect(suppr).toHaveLength(1)
    expect(suppr[0].chemin).toBe('/42/verrou')
    expect(suppr[0].options.keepalive).toBe(true)

    // Arreter deux fois ne libere pas deux fois ; plus aucun signe de vie.
    arreter()
    await attendre(60000)
    expect(methodes()).toEqual(['GET', 'DELETE'])
  })

  it('un arret avant toute demande ne fait rien partir', async () => {
    const { verrou } = await onglet()
    routes['GET /42/verrou'] = reponse(200, { libre: true, revision: 1 })
    routes['POST /42/verrou'] = reponse(200, { detenu: true })
    const arreter = verrou.suivreVerrou('42', vi.fn())
    arreter()
    await attendre(0)
    expect(methodes()).toEqual([])
  })

  it("un arret pendant la demande d'etat ne prend pas le verrou", async () => {
    const { verrou } = await onglet()
    let repondre
    routes['GET /42/verrou'] = () => new Promise(fin => { repondre = () => fin(reponse(200, { libre: true, revision: 1 })) })
    routes['POST /42/verrou'] = reponse(200, { detenu: true })
    const quand = vi.fn()
    const arreter = verrou.suivreVerrou('42', quand)
    await attendre(0)
    expect(methodes()).toEqual(['GET'])
    arreter()
    repondre()
    await attendre(0)
    expect(methodes()).toEqual(['GET'])
    expect(quand).not.toHaveBeenCalled()
  })
})
