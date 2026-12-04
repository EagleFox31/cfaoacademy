import { describe, expect, it } from 'vitest'
import {
  PAR_PAGE, compteurs, dateModification, ecrireEtat, filtrerLignes, filtresOuTriActifs, lignesComptesRendus,
  libelleMois, lireEtat, optionsFiltres, periodeCourte, resumeFiltres, statutCompteRendu, trierLignes, vueListe,
} from './listeComptesRendus'

const JOUR = '2026-12-04'
const session = (id, debut, fin, extra = {}) => ({
  id, codeSession: id.toUpperCase(), moduleFormation: `Formation ${id}`, debut, fin,
  lieu: 'Abidjan', paysHote: "Côte d'Ivoire", marque: 'Toyota',
  formateurs: [{ nom: 'E. Essai' }], statut: 'a_venir', ...extra,
})
const brouillon = (id, extra = {}) => ({
  id, formateurs: [], session: `Formation ${id}`, code: '', debut: '', fin: '', marque: '', lieu: '',
  modifieLe: '2026-12-01T17:42:00', phase: 1, termine: false, termineLe: '', ...extra,
})

describe('statutCompteRendu (D17)', () => {
  it('brouillon termine : termine', () => {
    expect(statutCompteRendu(null, { termine: true }, JOUR)).toBe('termine')
  })
  it('brouillon non termine : en cours', () => {
    expect(statutCompteRendu(session('a', '2026-12-10', '2026-12-12'), { termine: false }, JOUR)).toBe('en_cours')
  })
  it('session commencee sans brouillon : a rediger, des le premier jour', () => {
    expect(statutCompteRendu(session('a', JOUR, '2026-12-06'), null, JOUR)).toBe('a_rediger')
    expect(statutCompteRendu(session('a', '2026-11-01', '2026-11-03'), null, JOUR)).toBe('a_rediger')
  })
  it('session pas encore commencee : absente', () => {
    expect(statutCompteRendu(session('a', '2026-12-05', '2026-12-06'), null, JOUR)).toBeNull()
  })
  it('planning « a rediger » : a rediger, meme sans date', () => {
    expect(statutCompteRendu(session('a', '', '', { statut: 'a_rediger' }), null, JOUR)).toBe('a_rediger')
  })
  it('termine au serveur sans brouillon ici (co-formateur) : termine ; session absente : rien', () => {
    expect(statutCompteRendu(session('a', '2026-11-01', '2026-11-03', { statut: 'termine' }), null, JOUR)).toBe('termine')
    expect(statutCompteRendu(null, null, JOUR)).toBeNull()
  })
})

describe('lignesComptesRendus et compteurs', () => {
  const sessions = [
    session('a', '2026-11-23', '2026-11-27'),
    session('b', '2026-11-16', '2026-11-20', { paysHote: 'Togo', lieu: 'Lomé', marque: 'Suzuki' }),
    session('c', '2026-12-01', '2026-12-03'),
    session('d', '2026-12-20', '2026-12-22'),
  ]
  const brouillons = [
    brouillon('a', { phase: 2 }),
    brouillon('b', { termine: true, termineLe: '2026-11-28T10:05:00', phase: 4 }),
  ]

  it('une ligne par brouillon puis les sessions a rediger, sans doublon', () => {
    const l = lignesComptesRendus({ sessions, brouillons, jour: JOUR })
    expect(l.map(x => [x.id, x.statut])).toEqual([['a', 'en_cours'], ['b', 'termine'], ['c', 'a_rediger']])
    expect(compteurs(l)).toEqual({ a_rediger: 1, en_cours: 1, termine: 1 })
  })
  it('reprend le cadre de la session et l avancement', () => {
    const [a, b, c] = lignesComptesRendus({ sessions, brouillons, jour: JOUR })
    expect(a).toMatchObject({ code: 'A', pays: "Côte d'Ivoire", formateurs: ['E. Essai'], faites: 2, entamee: true })
    expect(b).toMatchObject({ faites: 5, entamee: false, termineLe: '2026-11-28T10:05:00' })
    expect(c).toMatchObject({ faites: 0, entamee: false, modifieLe: '' })
  })
  it('le lecteur ne voit pas les sessions a commencer', () => {
    const l = lignesComptesRendus({ sessions, brouillons, jour: JOUR, avecARediger: false })
    expect(compteurs(l).a_rediger).toBe(0)
  })
  it('saisie libre : pas de session, code « Saisie libre »', () => {
    const [l] = lignesComptesRendus({ sessions: [], brouillons: [brouillon('manuel-1', { manuel: true })], jour: JOUR })
    expect(l).toMatchObject({ code: 'Saisie libre', statut: 'en_cours', pays: '' })
  })
})

describe('filtres', () => {
  const lignes = lignesComptesRendus({
    sessions: [
      session('a', '2026-11-23', '2026-11-27'),
      session('b', '2026-10-30', '2026-11-02', { paysHote: 'Togo', lieu: 'Lomé', marque: 'Suzuki', formateurs: [{ nom: 'B. Binôme' }] }),
    ],
    brouillons: [],
    jour: JOUR,
  })
  it('recherche sans accents sur code, intitule et lieu', () => {
    expect(filtrerLignes(lignes, { q: 'lome' }).map(l => l.id)).toEqual(['b'])
    expect(filtrerLignes(lignes, { q: 'formation a' }).map(l => l.id)).toEqual(['a'])
  })
  it('mois touche par la session, formateur, pays, marque', () => {
    expect(filtrerLignes(lignes, { mois: '2026-11' }).map(l => l.id)).toEqual(['a', 'b'])
    expect(filtrerLignes(lignes, { mois: '2026-10' }).map(l => l.id)).toEqual(['b'])
    expect(filtrerLignes(lignes, { formateur: 'B. Binôme' }).map(l => l.id)).toEqual(['b'])
    expect(filtrerLignes(lignes, { pays: 'Togo', marque: 'Toyota' })).toEqual([])
  })
  it('options et resume', () => {
    expect(optionsFiltres(lignes)).toEqual({
      mois: ['2026-11', '2026-10'], formateurs: ['B. Binôme', 'E. Essai'],
      pays: ["Côte d'Ivoire", 'Togo'], marques: ['Suzuki', 'Toyota'],
    })
    expect(libelleMois('2026-11')).toBe('Novembre 2026')
    expect(resumeFiltres({ pays: 'Togo', marque: 'Suzuki' })).toBe('Pays « Togo », Marque « Suzuki »')
  })
})

describe('tri', () => {
  const l = [
    { code: 'B', debut: '2026-11-01', faites: 2, entamee: true, modifieLe: '2026-12-01' },
    { code: 'A', debut: '2026-10-01', faites: 4, entamee: true, modifieLe: '2026-11-28' },
    { code: 'C', debut: '2026-12-01', faites: 0, entamee: false, modifieLe: '' },
  ]
  it('par defaut : modifie le plus recent en premier, jamais modifie en dernier', () => {
    expect(trierLignes(l).map(x => x.code)).toEqual(['B', 'A', 'C'])
  })
  it('session croissante, dates et avancement decroissants par defaut', () => {
    expect(trierLignes(l, 'session').map(x => x.code)).toEqual(['A', 'B', 'C'])
    expect(trierLignes(l, 'dates').map(x => x.code)).toEqual(['C', 'B', 'A'])
    expect(trierLignes(l, 'avancement').map(x => x.code)).toEqual(['A', 'B', 'C'])
    expect(trierLignes(l, 'avancement', true).map(x => x.code)).toEqual(['C', 'B', 'A'])
  })
})

describe('etat d URL', () => {
  it('par defaut : en cours, sans filtre, modifie decroissant ; URL vide', () => {
    const e = lireEtat('')
    expect(e).toEqual({ onglet: 'en-cours', filtres: { q: '', mois: '', formateur: '', pays: '', marque: '' }, tri: 'modifie', croissant: false })
    expect(ecrireEtat(e).toString()).toBe('')
    expect(filtresOuTriActifs(e)).toBe(false)
  })
  it('aller-retour avec filtres et tri ; valeurs inconnues ignorees', () => {
    const e = lireEtat('onglet=termines&pays=Togo&tri=session&sens=desc')
    expect(e).toMatchObject({ onglet: 'termines', tri: 'session', croissant: false })
    expect(e.filtres.pays).toBe('Togo')
    expect(lireEtat(ecrireEtat(e))).toEqual(e)
    expect(filtresOuTriActifs(e)).toBe(true)
    expect(lireEtat('onglet=x&tri=y')).toMatchObject({ onglet: 'en-cours', tri: 'modifie' })
  })
})

describe('affichage', () => {
  it('periode courte', () => {
    expect(periodeCourte('2026-11-23', '2026-11-27')).toBe('23–27/11/2026')
    expect(periodeCourte('2026-09-28', '2026-10-02')).toBe('28/09–02/10/2026')
    expect(periodeCourte('2026-12-30', '2027-01-02')).toBe('30/12/2026–02/01/2027')
    expect(periodeCourte('2026-10-05', '')).toBe('05/10/2026')
    expect(periodeCourte('', '')).toBe('—')
  })
  it('date de modification', () => {
    expect(dateModification('2026-12-01T17:42:00')).toBe('01/12/2026 à 17:42')
    expect(dateModification('2026-12-01T17:42:00', false)).toBe('01/12/2026')
    expect(dateModification('')).toBe('—')
  })
})

describe('statutCompteRendu : cas limites', () => {
  it('un brouillon l emporte sur le planning, session close ou pas encore commencee', () => {
    const close = session('a', '2026-11-01', '2026-11-03', { statut: 'termine' })
    expect(statutCompteRendu(close, { termine: false }, JOUR)).toBe('en_cours')
    expect(statutCompteRendu(close, { termine: true }, JOUR)).toBe('termine')
    expect(statutCompteRendu(session('a', '2027-01-10', '2027-01-12'), { termine: false }, JOUR)).toBe('en_cours')
  })
  it('compte rendu d un co-formateur (serveur « en cours ») sans brouillon ici : en cours', () => {
    expect(statutCompteRendu(session('a', '2026-11-01', '2026-11-03', { statut: 'en_cours' }), null, JOUR))
      .toBe('en_cours')
  })
})

describe('lignes : sources des colonnes', () => {
  it('co-formateur : ligne en cours, avancement tire du pourcentage', () => {
    const s = session('c', '2026-11-01', '2026-11-03', { statut: 'en_cours', completion: 45 })
    const [l] = lignesComptesRendus({ sessions: [s], brouillons: [], jour: JOUR })
    expect(l).toMatchObject({ statut: 'en_cours', faites: 2, entamee: true, code: 'C' })
  })
  it('pays et code de session du brouillon hors planning ; titre de la session d abord', () => {
    const [libre] = lignesComptesRendus({
      brouillons: [brouillon('x', { pays: 'Togo', codeSession: 'S-12', code: 'FORM' })], jour: JOUR,
    })
    expect(libre).toMatchObject({ pays: 'Togo', code: 'S-12' })
    const [lie] = lignesComptesRendus({
      sessions: [session('a', '2026-11-01', '2026-11-03')], brouillons: [brouillon('a', { session: 'a' })], jour: JOUR,
    })
    expect(lie.titre).toBe('Formation a')
  })
})

describe('mois, tri et URL : cas limites', () => {
  it('les mois traverses par une session longue sont proposes', () => {
    const l = { debut: '2026-10-28', fin: '2026-12-02', formateurs: [] }
    expect(optionsFiltres([l]).mois).toEqual(['2026-12', '2026-11', '2026-10'])
    expect(optionsFiltres([{ debut: '2026-12-30', fin: '2027-01-02', formateurs: [] }]).mois)
      .toEqual(['2027-01', '2026-12'])
    expect(optionsFiltres([{ debut: '2026-05-01', fin: '2026-04-01', formateurs: [] }]).mois).toEqual(['2026-05'])
  })
  it('codes compares en ordre naturel', () => {
    const l = c => ({ code: c, debut: '', modifieLe: '', faites: 0 })
    expect(trierLignes([l('S-10'), l('S-2'), l('s-1')], 'session', true).map(x => x.code))
      .toEqual(['s-1', 'S-2', 'S-10'])
  })
  it('sens invalide : sens par defaut ; valeurs vides ou blanches absentes de l URL', () => {
    expect(lireEtat('?tri=session&sens=x').croissant).toBe(true)
    expect(ecrireEtat({ onglet: 'en-cours', filtres: { q: '   ', pays: '' }, tri: 'modifie', croissant: false })
      .toString()).toBe('')
  })
  it('seul le sens differe : filtres ou tri actifs', () => {
    expect(filtresOuTriActifs({ filtres: {}, tri: 'modifie', croissant: true })).toBe(true)
    expect(filtresOuTriActifs({ filtres: {}, tri: 'modifie', croissant: false })).toBe(false)
  })
})

describe('vue de la liste', () => {
  const etat = (q = '') => lireEtat(q)
  const termines = Array.from({ length: 23 }, (_, i) => ({
    id: `t${i}`, statut: 'termine', code: `T${i}`, titre: '', lieu: '', debut: '2026-11-01', fin: '',
    pays: '', marque: '', formateurs: [], modifieLe: `2026-11-${String(i + 1).padStart(2, '0')}`, faites: 5,
  }))
  const enCours = { ...termines[0], id: 'e', statut: 'en_cours', code: 'E1', faites: 1 }

  it('chargement : squelette et compteurs en attente', () => {
    const v = vueListe({ lignes: [], etat: etat(), redacteur: true, chargement: true, erreur: false })
    expect(v.contenu).toBe('chargement')
    expect(v.annonce).toBe('Chargement des comptes rendus')
    expect(v.compteOnglet(v.onglet)).toBeNull()
  })
  it('erreur sans rien en local : erreur pleine, pas de compteur', () => {
    const v = vueListe({ lignes: [], etat: etat(), redacteur: true, chargement: true, erreur: true })
    expect(v.contenu).toBe('erreur')
    expect(v.compteOnglet(v.onglet)).toBeUndefined()
    expect(v.annonce).toBe('')
  })
  it('erreur avec des comptes rendus en local : ils restent affiches', () => {
    const v = vueListe({ lignes: [enCours], etat: etat(), redacteur: true, chargement: false, erreur: true })
    expect(v).toMatchObject({ contenu: 'tableau', erreurPartielle: true, nombre: 1 })
    expect(v.compteOnglet(v.onglet)).toBe(1)
  })
  it('onglet vide, puis aucun resultat sous filtres (une seule annonce)', () => {
    expect(vueListe({ lignes: [], etat: etat(), redacteur: true, chargement: false, erreur: false }).contenu)
      .toBe('vide')
    const v = vueListe({ lignes: [enCours], etat: etat('?q=zzz'), redacteur: true, chargement: false, erreur: false })
    expect(v.contenu).toBe('sans-resultat')
    expect(v.annonce).toBe(v.sansResultat)
  })
  it('le lecteur n a pas l onglet « À rédiger », meme demande dans l URL', () => {
    const v = vueListe({ lignes: [], etat: etat('?onglet=a-rediger'), redacteur: false, chargement: false, erreur: false })
    expect(v.onglets.map(o => o.id)).toEqual(['en-cours', 'termines'])
    expect(v.onglet.id).toBe('en-cours')
    expect(vueListe({ lignes: [], etat: etat('?onglet=a-rediger'), redacteur: true, chargement: false, erreur: false })
      .onglet.id).toBe('a-rediger')
  })
  it('les filtres suivent d un onglet a l autre', () => {
    const lignes = [enCours, { ...termines[0], code: 'E1-T' }, termines[1]]
    expect(vueListe({ lignes, etat: etat('?q=e1'), redacteur: true, chargement: false, erreur: false }).nombre).toBe(1)
    expect(vueListe({ lignes, etat: etat('?onglet=termines&q=e1'), redacteur: true, chargement: false, erreur: false })
      .affichees.map(l => l.code)).toEqual(['E1-T'])
  })
  it('« Afficher plus » : termines seulement, par 10', () => {
    const base = { lignes: [...termines, enCours], redacteur: true, chargement: false, erreur: false }
    const t = vueListe({ ...base, etat: etat('?onglet=termines') })
    expect(t).toMatchObject({ pagine: true, nombre: 23, reste: 13 })
    expect(t.affichees).toHaveLength(PAR_PAGE)
    expect(t.affichees[0].code).toBe('T22')
    expect(vueListe({ ...base, etat: etat('?onglet=termines'), affiches: 30 }).reste).toBe(0)
    expect(vueListe({ ...base, etat: etat() }).pagine).toBe(false)
  })
})

describe('comptes rendus des co-formateurs', () => {
  it('le lecteur les voit (en cours, termines), sans les sessions a commencer', () => {
    const sessions = [
      session('a', '2026-11-01', '2026-11-03', { statut: 'en_cours', completion: 20 }),
      session('b', '2026-11-01', '2026-11-03', { statut: 'termine' }),
      session('c', '2026-11-01', '2026-11-03'),
    ]
    const l = lignesComptesRendus({ sessions, brouillons: [], jour: JOUR, avecARediger: false })
    expect(l.map(x => [x.id, x.statut])).toEqual([['a', 'en_cours'], ['b', 'termine']])
  })
})
