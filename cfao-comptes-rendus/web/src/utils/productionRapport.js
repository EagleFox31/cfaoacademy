import { adresse } from '../lib/adresse'
import { avecIntercalaires, diapoDe, valeursDrapeaux } from './diapositives'
import { estCertification } from './certification'
import { nomFichier, tamponEvaluation } from './exportEvaluation'
import { lotsDesFiches } from './pagesRapport'

/**
 * La production du PowerPoint (etape 5), partagee par la page « Le rapport »,
 * la liste et l'assistant : meme corps envoye au service, meme fichier.
 */

/**
 * Le document final reprend page par page ce que montrent les apercus :
 * meme diapositive, memes valeurs. Les pages repetees (jours, fiches) y
 * gardent chacune les leurs ; chaque section y est annoncee par
 * l'intercalaire du modele.
 */
export function corpsDuRapport({ pages, brouillon, session, synthese, refsPhotos }) {
  return {
    pages: avecIntercalaires(pages
      .map(p => ({
        cle: p.cle,
        diapo: diapoDe(p, brouillon),
        valeurs: valeursDrapeaux(brouillon, session, synthese, p, refsPhotos),
      }))
      .filter(p => p.diapo))
      .map(({ diapo, valeurs }) => ({ diapo, valeurs })),
  }
}

/**
 * Les fiches individuelles (D9) : un lot par stagiaire, sa page telle que
 * l'apercu la montre, nomme `CODE_NOM_Prenom`. Vide sans fiche a produire.
 */
export function lotsDuRapport({ pages, brouillon, session, synthese, refsPhotos }) {
  const code = brouillon.codeFormation || session?.codeFormation || ''
  return lotsDesFiches(pages, code, p => ({
    diapo: diapoDe(p, brouillon),
    valeurs: valeursDrapeaux(brouillon, session, synthese, p, refsPhotos),
  }))
}

/**
 * Le numero de page de chaque fiche de stagiaire dans le rapport telecharge
 * (`{ idParticipant: n }`), intercalaires compris, comme `corpsDuRapport`.
 */
export function pagesDesFiches(pages, brouillon) {
  const numeros = {}
  avecIntercalaires(pages
    .map(p => ({ cle: p.cle, diapo: diapoDe(p, brouillon) }))
    .filter(p => p.diapo))
    .forEach((p, i) => { if (p.cle?.startsWith('fiche-')) numeros[p.cle.slice(6)] = i + 1 })
  return numeros
}

/**
 * Un simple lien : le navigateur ecrit le fichier sur le disque au fil
 * de l'eau. Le lire d'abord en memoire (blob) echouait sur les gros
 * rapports, pourtant bien produits.
 */
export function telecharger(url) {
  const a = document.createElement('a')
  a.href = url
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}

/**
 * Le PowerPoint, produit en tache de fond par le service ; renvoie
 * l'adresse du fichier, nomme `nom`.
 *
 * La production dure de 40 s a plus d'une minute sans que rien ne
 * transite : des postes coupent une requete aussi longtemps muette, et
 * le rapport, pourtant pret, n'arrivait jamais. On lance donc la
 * production, on suit son etat par des requetes courtes, puis on
 * telecharge le fichier. Quelques coupures pendant le suivi sont
 * tolerees ; au-dela de dix minutes, on abandonne.
 */
export async function rapportProduit(corps, nom) {
  const json = { 'Content-Type': 'application/json' }
  const lancement = await fetch(adresse('/apercu/rapports'), { method: 'POST', headers: json, body: JSON.stringify(corps) })
  if (!lancement.ok) throw new Error(String(lancement.status))
  const { id } = await lancement.json()
  const limite = Date.now() + 10 * 60_000
  let coupures = 0
  for (;;) {
    await new Promise(r => setTimeout(r, 2000))
    if (Date.now() > limite) throw new Error('delai')
    let etat
    try {
      const r = await fetch(adresse(`/apercu/rapports/${id}`))
      if (!r.ok) throw new Error(String(r.status))
      ;({ etat } = await r.json())
      coupures = 0
    } catch (e) {
      if (++coupures > 5) throw e
      continue
    }
    if (etat === 'pret') break
    if (etat === 'echec') throw new Error('echec')
  }
  return adresse(`/apercu/rapports/${id}/fichier?nom=${encodeURIComponent(nom)}`)
}

/**
 * Les trois telechargements d'un compte rendu (decision du 11/12), au
 * meme endroit sur la page « Le rapport » et dans la liste (sans
 * brouillon : detail de la fiche Excel neutre).
 */
export function choixTelechargement(brouillon = null) {
  const detailExcel = !brouillon ? 'Le classeur d’évaluation de la session'
    : estCertification(brouillon) ? 'Avis des stagiaires sur la formation' : 'Notes des tests et avis des stagiaires'
  return [
    { quoi: 'rapport', libelle: 'Rapport PowerPoint', detail: 'Le compte rendu complet' },
    { quoi: 'excel', libelle: 'Fiche d’évaluation Excel', detail: detailExcel },
    { quoi: 'tout', libelle: 'Les deux (.zip)', detail: 'Le rapport et la fiche, dans un seul fichier' },
  ]
}
export const QUOI_TELECHARGEMENT = ['rapport', 'excel', 'tout']

function enBase64(tampon) {
  const octets = new Uint8Array(tampon)
  let binaire = ''
  for (let i = 0; i < octets.length; i += 0x8000) {
    binaire += String.fromCharCode.apply(null, octets.subarray(i, i + 0x8000))
  }
  return btoa(binaire)
}

/** La fiche d'evaluation jointe au .zip : 5 Mo au plus, comme le service. */
export const CLASSEUR_MAX_OCTETS = 5 * 1024 * 1024

/**
 * Le corps du rapport, accompagne de la fiche d'evaluation Excel : le
 * service les rend ensemble dans un .zip, nommes `nom`.pptx et comme le
 * classeur telecharge seul.
 */
export async function corpsAvecClasseur(corps, nom, brouillon, session) {
  const tampon = await tamponEvaluation(brouillon, session)
  // Le service refuse au-dela : inutile d'envoyer le rapport pour rien.
  if ((tampon?.byteLength ?? 0) > CLASSEUR_MAX_OCTETS) throw new Error('fiche Excel trop lourde : 5 Mo au plus')
  return { ...corps, nom, classeur: { nom: nomFichier(brouillon, session), contenu: enBase64(tampon) } }
}
