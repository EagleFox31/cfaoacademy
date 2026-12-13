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
    justifEnCours: null, occupe: false, mode: null, justifs: {}, nbJustifs: 0,
    // Comme le crochet : ni a venir, ni sans inscrit.
    peutValider: Boolean(appel) && !lecture && vue.restants === 0 && !appel?.aVenir && vue.inscrits.length > 0,
    choisir: rien, marquerTousPresents: rien, valider: rien, ouvrirCorrection: rien, fermerCorrection: rien,
    setMotif: rien, enregistrerCorrection: rien, justifier: rien, retirerJustif: rien, enregistrer: rien,
    ...reste,
  }
}
const rendu = a => renderToStaticMarkup(h(VueBlocAppel, { a, session: '7', jour: '2026-11-24' }))
// La confirmation fermee (`<dialog>` sans `open`) ne s'affiche pas : son texte est ecarte.
const VALIDE = {
  etat: 'valide', peutFaire: true, revision: 3, validePar: 'M. K', valideLe: '2026-11-24T10:00:00Z',
  inscrits: [INSCRITS[0], { ...INSCRITS[1], statut: 'absent' }],
}
const texte = a => rendu(a).replace(/<dialog[^>]*>[\s\S]*?<\/dialog>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe('bloc « Présence » de la page du jour', () => {
  it('en chargement : le titre et un message d’attente', () => {
    expect(texte(etat({ appel: null }))).toContain('Chargement de la présence…')
  })
  it('en erreur : le message en alerte', () => {
    const html = rendu(etat({ appel: null, erreur: 'Le service ne répond pas.' }))
    expect(html).toContain('role="alert"')
    expect(html).toContain('Le service ne répond pas.')
  })
  it('appel partiel : badge, compte, liste ouverte, trois segments, Tous présents, Enregistrer inactif', () => {
    const html = rendu(etat())
    const t = texte(etat())
    expect(t).toContain('1 sur 2')
    expect(t).toContain('1 présent · 1 à renseigner')
    expect(t).toContain('Tous présents')
    expect(t).toContain('Replier')
    expect(html).not.toMatch(/<ul[^>]*hidden/)
    expect((html.match(/type="radio"/g) || []).length).toBe(6)
    expect(html).not.toContain('Absent excusé')
    expect(html).toMatch(/disabled=""[^>]*>(?:<svg[^>]*><path[^>]*>(?:<\/path>)?<\/svg>)?Enregistrer la présence/)
    expect(html).toContain('aria-live="polite"')
  })
  it('appel complet : replié à l’ouverture, « Modifier », pas de Tous présents', () => {
    const appel = { etat: 'en_cours', peutFaire: true, revision: 2, inscrits: [INSCRITS[0], { ...INSCRITS[1], statut: 'retard' }] }
    const a = etat({ appel })
    const html = rendu(a)
    expect(texte(a)).toContain('Terminé')
    expect(texte(a)).toContain('1 présent · 1 retard')
    expect(texte(a)).toContain('Modifier')
    expect(texte(a)).not.toContain('Modifier l’appel')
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
    expect(texte(a)).not.toContain('Enregistrer la présence')
    expect(texte(a)).not.toContain('Tous présents')
  })
  it('présence enregistrée : repliée, « Voir » à gauche de « Modifier »', () => {
    const a = etat({ appel: VALIDE })
    const html = rendu(a)
    const t = texte(a)
    expect(t).toContain('Enregistrée par M. K')
    expect(html).toMatch(/<ul[^>]*hidden/)
    expect(t.indexOf('Voir')).toBeLessThan(t.indexOf('Modifier'))
    expect(t).not.toContain('Corriger')
  })
  it('lecture seule enregistrée : « Voir » seul', () => {
    const t = texte(etat({ appel: { ...VALIDE, peutFaire: false } }))
    expect(t).toContain('Voir')
    expect(t).not.toContain('Modifier')
  })
  it('Voir et Modifier annoncent leur état (aria-expanded) ; en vue Voir, le même bouton devient « Modifier »', () => {
    const ferme = rendu(etat({ appel: VALIDE }))
    expect(ferme).toMatch(/aria-expanded="false"[^>]*>(?:<svg[^>]*><path[^>]*>(?:<\/path>)?<\/svg>)?Voir/)
    expect(ferme).toMatch(/aria-expanded="false"[^>]*>(?:<svg[^>]*><path[^>]*>(?:<\/path>)?<\/svg>)?Modifier/)
    const t = texte(etat({ appel: VALIDE, mode: 'voir' }))
    expect(t).toContain('Modifier')
    expect(t).not.toMatch(/ Voir | Replier /)
  })
  it('lecture seule en vue Voir : « Replier » (aria-expanded vrai), sans Modifier', () => {
    const html = rendu(etat({ appel: { ...VALIDE, peutFaire: false }, mode: 'voir' }))
    expect(html).toMatch(/aria-expanded="true"[^>]*>(?:<svg[^>]*><path[^>]*>(?:<\/path>)?<\/svg>)?Replier/)
    expect(texte(etat({ appel: { ...VALIDE, peutFaire: false }, mode: 'voir' }))).not.toContain('Modifier')
  })
  it('historique : bouton avec le nombre d’entrées, liste masquée, correction (ancien → nouveau, motif) et justificatif', () => {
    const historique = [
      { type: 'correction', auteur: 'M. K', le: '2026-11-24T11:00:00Z', motif: 'Arrivé en retard',
        changements: [{ nom: 'Diallo Ibou', avant: 'present', apres: 'retard' }] },
      { type: 'justificatif', auteur: 'M. K', le: '2026-11-24T12:00:00Z', changements: [{ nom: 'Diallo Ibou', action: 'depose' }] },
    ]
    const a = etat({ appel: { ...VALIDE, historique } })
    const html = rendu(a)
    const t = texte(a)
    expect(html).toMatch(/aria-expanded="false" aria-controls="cra-histo-2026-11-24"/)
    expect(html).toMatch(/<ol id="cra-histo-2026-11-24" class="cra-histo" hidden/)
    expect(t).toContain('Historique 2')
    expect(t).toContain('Correction')
    expect(t).toContain('Motif Arrivé en retard')
    expect(t).toMatch(/Présent → Retard/)
    expect(t).toContain('Justificatif déposé')
    expect(html).toContain('cra-histo-entree cra-histo-entree--justif')
  })
  it('Voir : une ligne par stagiaire (statut + Justifier), Enregistrer inactif sans changement', () => {
    const html = rendu(etat({ appel: VALIDE, mode: 'voir' }))
    expect(html).not.toMatch(/<ul[^>]*hidden/)
    expect(html).not.toContain('type="radio"')
    expect((html.match(/class="cra-stagiaire cra-stagiaire--lu"/g) || []).length).toBe(2)
    expect(html).toContain('aria-label="Joindre le justificatif de Diallo Ibou"')
    expect(html).not.toContain('Joindre le justificatif de Kouassi Ama')
    expect(html).toMatch(/disabled=""[^>]*>(?:<svg[^>]*><path[^>]*>(?:<\/path>)?<\/svg>)?Enregistrer</)
    expect(html).not.toContain('Aucun justificatif')
  })
  it('Voir : un fichier choisi attend « Enregistrer » (actif, ligne marquée), Annuler possible', () => {
    const fichier = { name: 'certificat.jpg' }
    const html = rendu(etat({ appel: VALIDE, mode: 'voir', justifs: { 2: fichier }, nbJustifs: 1 }))
    const t = texte(etat({ appel: VALIDE, mode: 'voir', justifs: { 2: fichier }, nbJustifs: 1 }))
    expect(t).toContain('certificat.jpg')
    expect(t).toContain('1 justificatif à enregistrer (ou annuler) avant de modifier la présence.')
    // « Modifier » reste focalisable : sa raison est annoncee par la note du pied.
    expect(html).toMatch(/aria-disabled="true" aria-describedby="cra-note-voir-2026-11-24"/)
    expect(html).toContain('id="cra-note-voir-2026-11-24"')
    expect(t).toContain('Annuler')
    expect(html).toContain('cra-ligne--modifiee')
    // Le nom du fichier precede le badge, devenu « Justifie » ; la ligne propose « Annuler », pas « Retirer ».
    expect(html.indexOf('certificat.jpg')).toBeLessThan(html.indexOf('cra-o-j'))
    expect(t).toContain('Justifié')
    expect(html).toContain('aria-label="Ne pas joindre le fichier choisi pour')
    expect(html).not.toContain('Retirer le fichier choisi')
    expect(html).not.toMatch(/disabled=""[^>]*>(?:<svg[^>]*><path[^>]*>(?:<\/path>)?<\/svg>)?Enregistrer</)
  })
  it('Voir : un justificatif enregistré se lit en lien, son retrait attend « Enregistrer »', () => {
    const avec = { ...VALIDE, inscrits: [INSCRITS[0], { ...VALIDE.inscrits[1], justificatif: { par: 'M. K', le: '2026-11-24T11:00:00Z' } }] }
    expect(texte(etat({ appel: avec, mode: 'voir' }))).toContain('Justificatif de Diallo Ibou')
    const t = texte(etat({ appel: avec, mode: 'voir', justifs: { 2: null }, nbJustifs: 1 }))
    expect(t).toContain('Retrait à enregistrer')
    expect(t).toContain('Justifier')
  })
  it('Modifier : segments, motif obligatoire, « Enregistrer » inactif sans changement', () => {
    const html = rendu(etat({ appel: VALIDE, mode: 'modifier', edition: true, choixOuverts: true }))
    expect((html.match(/type="radio"/g) || []).length).toBe(6)
    expect(html).toContain('Motif de la modification')
    expect(html).toMatch(/disabled=""[^>]*>(?:<svg[^>]*><path[^>]*>(?:<\/path>)?<\/svg>)?Enregistrer</)
    // Un statut change, motif vide : actif ; le clic signale le motif manquant.
    const change = rendu(etat({ appel: VALIDE, mode: 'modifier', edition: true, choixOuverts: true,
      changements: [{ id: 2, avant: 'present', apres: 'retard' }], motif: '' }))
    expect(change).not.toMatch(/disabled=""[^>]*>(?:<svg[^>]*><path[^>]*>(?:<\/path>)?<\/svg>)?Enregistrer</)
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
    expect(t).toContain('Chaque choix est gardé au fur et à mesure.')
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
