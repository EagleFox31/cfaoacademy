import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { VueBlocAppel } from './BlocAppel'
import { vueAppel } from '../../utils/appelQuotidien'

const rien = () => {}
const INSCRITS = [
  { id: '1', nom: 'Kouassi', prenom: 'Ama', statut: 'present' },
  { id: '2', nom: 'Diallo', prenom: 'Ibou', statut: null },
]

/** Un etat de `useAppelDuJour` : appel du serveur + saisie en attente. */
function etat({ appel = { etat: 'en_cours', peutFaire: true, revision: 1, inscrits: INSCRITS }, saisie = {}, ...reste } = {}) {
  const vue = vueAppel(appel, saisie)
  const valide = appel?.etat === 'valide'
  const lecture = valide || appel?.peutFaire === false
  return {
    appel, erreur: null, message: null, envoi: false, envoiAuto: false, suspendu: false, valide, lecture, edition: false,
    choixOuverts: !lecture, peutCorriger: valide && appel?.peutFaire === true, vue,
    enregistres: Object.fromEntries((appel?.inscrits || []).map(i => [i.id, i])),
    nbEnAttente: Object.keys(saisie).length, changements: [], lignesChangees: new Set(), motif: '',
    justifEnCours: null, occupe: false,
    // Comme le crochet : ni a venir, ni sans inscrit.
    peutValider: Boolean(appel) && !lecture && vue.restants === 0 && !appel?.aVenir && vue.inscrits.length > 0,
    choisir: rien, marquerTousPresents: rien, valider: rien, ouvrirCorrection: rien, fermerCorrection: rien,
    setMotif: rien, enregistrerCorrection: rien, justifier: rien, retirerJustif: rien, enregistrer: rien,
    ...reste,
  }
}
const rendu = a => renderToStaticMarkup(h(VueBlocAppel, { a, session: '7', jour: '2026-11-24' }))
// La confirmation fermee (`<dialog>` sans `open`) ne s'affiche pas : son texte est ecarte.
const texte = a => rendu(a).replace(/<dialog[^>]*>[\s\S]*?<\/dialog>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe('bloc « L’appel » de la page du jour', () => {
  it('en chargement : le titre et un message d’attente', () => {
    expect(texte(etat({ appel: null }))).toContain('Chargement de l’appel…')
  })
  it('en erreur : le message en alerte', () => {
    const html = rendu(etat({ appel: null, erreur: 'Le service ne répond pas.' }))
    expect(html).toContain('role="alert"')
    expect(html).toContain('Le service ne répond pas.')
  })
  it('appel partiel : badge, compte, liste ouverte, trois segments, Tous présents, Valider inactif', () => {
    const html = rendu(etat())
    const t = texte(etat())
    expect(t).toContain('1 sur 2')
    expect(t).toContain('1 présent · 1 à renseigner')
    expect(t).toContain('Tous présents')
    expect(t).toContain('Replier l’appel')
    expect(html).not.toMatch(/<ul[^>]*hidden/)
    expect((html.match(/type="radio"/g) || []).length).toBe(6)
    expect(html).not.toContain('Absent excusé')
    expect(html).toMatch(/disabled=""[^>]*>Valider l’appel|Valider l’appel/)
    expect(html).toContain('aria-live="polite"')
  })
  it('appel complet : replié à l’ouverture, « Modifier l’appel », pas de Tous présents', () => {
    const appel = { etat: 'en_cours', peutFaire: true, revision: 2, inscrits: [INSCRITS[0], { ...INSCRITS[1], statut: 'retard' }] }
    const a = etat({ appel })
    const html = rendu(a)
    expect(texte(a)).toContain('Terminé')
    expect(texte(a)).toContain('1 présent · 1 retard')
    expect(texte(a)).toContain('Modifier l’appel')
    expect(texte(a)).not.toContain('Tous présents')
    expect(html).toMatch(/<ul[^>]*hidden/)
    expect(html).toContain('aria-expanded="false"')
  })
  it('un ancien « Absent excusé » s’affiche, coché et non saisissable', () => {
    const appel = { etat: 'en_cours', peutFaire: true, inscrits: [{ id: '1', nom: 'A', prenom: 'B', statut: 'absent_excuse' }, INSCRITS[1]] }
    const html = rendu(etat({ appel }))
    expect(html).toMatch(/disabled="" checked="" value="absent_excuse"/)
  })
  it('consultation : statuts en lecture, ni segments ni validation', () => {
    const appel = { etat: 'en_cours', peutFaire: false, inscrits: INSCRITS }
    const a = etat({ appel })
    const html = rendu(a)
    expect(html).not.toContain('type="radio"')
    expect(texte(a)).toContain('Lecture seule')
    expect(texte(a)).toContain('Non renseigné')
    expect(texte(a)).not.toContain('Valider l’appel')
    expect(texte(a)).not.toContain('Tous présents')
  })
  it('appel validé : « Corriger l’appel » une fois déplié', () => {
    const appel = { etat: 'valide', peutFaire: true, validePar: 'M. K', valideLe: '2026-11-24T10:00:00Z', inscrits: [INSCRITS[0]] }
    const a = etat({ appel })
    expect(texte(a)).toContain('Validé par M. K')
    expect(texte(a)).toContain('Modifier l’appel')
  })
  it('un refus avec des choix en attente propose « Enregistrer maintenant »', () => {
    const a = etat({ saisie: { 2: 'absent' }, message: { ton: 'erreur', texte: 'Pas de réseau.' } })
    expect(texte(a)).toContain('Enregistrer maintenant')
  })
  it('des choix retrouvés (avis, suspendu) proposent aussi « Enregistrer maintenant »', () => {
    const avis = { ton: 'info', texte: 'Des choix non envoyés ont été retrouvés.' }
    expect(texte(etat({ saisie: { 2: 'absent' }, suspendu: 'retrouves', message: avis }))).toContain('Enregistrer maintenant')
    expect(texte(etat({ saisie: { 2: 'absent' }, message: { ton: 'ok', texte: 'Justificatif enregistré.' } })))
      .not.toContain('Enregistrer maintenant')
  })
  it('le badge suit l’appel enregistré, le compte suit l’écran', () => {
    const a = etat({ saisie: { 2: 'absent' } })
    const t = texte(a)
    expect(t).toContain('1 sur 2')
    expect(t).toContain('1 présent · 1 absent')
    expect(t).toContain('Chaque choix s’enregistre seul.')
  })
  it('l’indication d’envoi reste hors de la zone annoncée', () => {
    const html = rendu(etat({ saisie: { 2: 'absent' } }))
    expect(html).toMatch(/<span aria-live="polite">[^<]*<\/span><span class="cra-envoi">/)
  })
  it('echec de lecture : « Réessayer » dans l’alerte', () => {
    const html = rendu(etat({ appel: null, erreur: 'Le service ne répond pas.' }))
    expect(html).toMatch(/class="cra-message cra-message--erreur" role="alert">Le service ne répond pas\.<button[^>]*>Réessayer</)
  })
  it('pendant un envoi : choix inactifs sans perdre le focus (aria-disabled), un seul ancien choix desactive', () => {
    const html = rendu(etat({ envoi: true }))
    expect(html).toContain('aria-disabled="true"')
    expect(html).not.toMatch(/type="radio"[^>]*disabled=""[^>]*value="present"/)
  })
  it('classes du module, sans bouton rouge ni styles de l’assistant', () => {
    const html = rendu(etat({ saisie: { 2: 'absent' } }))
    expect(html).not.toContain('cr-appel')
    // Le rouge reste au pied de la page (et a l'action du dialogue de confirmation).
    expect(html.replace(/<dialog[\s\S]*<\/dialog>/, '')).not.toContain('crm-btn--p')
    expect(html).toContain('role="alertdialog"')
  })
})
