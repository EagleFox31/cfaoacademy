import { useEffect, useMemo, useState, useRef } from 'react'
import { dispositionsPour, partieRetenue } from '../../data/mock_sessions_formateur'
import { idDisposition, modeLegende } from '../../data/dispositions_photos'
import { calculer, afficher, afficherProgression, seuilDe, baremesDe } from '../../utils/baremeCfao'
import { periodeLongue, nombreDeJours, titreDeCouverture }
  from '../../utils/compteRendu'
import { syntheseSatisfaction, satisfactionStagiaire, afficherTaux, detailParCritere,
  CRITERES_FORMATION, CRITERES_ACCUEIL } from '../../utils/satisfactionCfao'
import { nomCompteRendu } from '../../utils/exportEvaluation'
import ApercuReel from './ApercuReel'
import { useLectureSeule } from './lectureSeule'
import { signalerErreur } from '../../utils/journalErreurs'
import Consigne from './Consigne'
import EditeurObjectifs from './EditeurObjectifs'
import EditeurParticipants, { PhotoStagiaire } from './EditeurParticipants'
import EditeurJournee, { MAX_PHOTOS_JOUR } from './EditeurJournee'
import EditeurBilan from './EditeurBilan'
import { avecIntercalaires, diapoDe, valeursDrapeaux } from '../../utils/diapositives'
import { useRefsPhotos, ancrerPhotos, photosTransmises, relancerPhoto, srcPhoto } from '../../utils/photosService'
import { participantPourMoteur, proposerTexte } from '../../utils/redaction'
import { chiffresSession, satisfactionPresents, constatsParDefaut, donneesSession, formeBilan, paragrapheBilan,
  redigerRemarque, rubriquesBilan }
  from '../../utils/remarquesSession'
import BoutonsRedaction, { AlertePerime } from './BoutonsRedaction'
import { empreinte, etatTexte, poserRediges } from '../../utils/empreintes'
import { formateurInitial, nouveautes, retenir } from '../../utils/formateurParDefaut'
import { estCertification, calculerCertification, libelleModule } from '../../utils/certification'
import { candidatPourMoteur, donneesCertification, statutElearning }
  from '../../utils/remarquesCertification'
import { adresse } from '../../lib/adresse'
import { estSessionReferentiel } from '../../utils/brouillonSession'
import { jourDAppel, lireJours } from '../../utils/appelQuotidien'

/**
 * Phase 4 — l'edition du rapport.
 *
 * A ce stade tout est connu : le rapport peut etre compose. On le
 * montre donc, page par page, plutot que de demander encore des
 * informations a l'aveugle.
 *
 * Le formateur voit chaque page telle qu'elle sortira, y depose ses
 * photos, choisit la disposition et **corrige les textes en cliquant
 * dessus**. Pas de formulaire separe : le texte qu'on modifie est
 * celui qu'on lit.
 *
 * Les pages sont a l'echelle : une diapositive 16:9 reduite garde ses
 * proportions, ce qui evite la surprise d'un texte qui deborde une fois
 * le fichier produit.
 */
const SEPARATEUR_OBJECTIFS = new RegExp('\r?\n|(?<=\.)\s+(?=[A-Z\u00C0-\u00DE])')
const PUCE_INITIALE = new RegExp('^[-\u2022*\u2013]\s*')

/** Le modele ne prevoit pas de disposition au-dela de cinq images. */
const MAX_PHOTOS = 5

/**
 * Ce que le moteur recoit pour ecrire le texte `cle` — et dont l'empreinte
 * dit si le texte suit encore les notes. Les constats de resultats ne
 * dependent que des chiffres, pas des journees ni de l'intitule.
 */
function entreeMoteur(b, session, cle) {
  const certif = estCertification(b)
  const fiche = /^fiche-(.+)\.appreciation$/.exec(cle)
  if (fiche) {
    const p = (b.participants || []).find(x => String(x.id) === fiche[1])
    if (!p) return null
    if (certif) return candidatPourMoteur(p, b)
    const propre = satisfactionStagiaire(b.satisfaction?.[p.id] || {})
    return participantPourMoteur(p, calculer(p, baremesDe(b), seuilDe(b)), propre?.formation, propre?.accueil, seuilDe(b))
  }
  const d = certif ? donneesCertification(b, session) : donneesSession(b, session)
  if (!cle.startsWith('resultats.')) return d
  const { effectif, reussis, entree, sortie, progression, taux, theorie, pratique, participants } = d
  return { effectif, reussis, entree, sortie, progression, taux, theorie, pratique, participants }
}

/** Les objectifs d'un brouillon anterieur, repris ligne a ligne.
 *
 *  Les objectifs se saisissaient dans un paragraphe libre. Un brouillon
 *  commence avant ce changement garde ce texte : on le redecoupe en
 *  lignes plutot que de le perdre ou de le laisser invisible.
 */
function objectifsInitiaux(b, page) {
  const texte = b.textes?.['objectifs.objectifs']
    ?? b.textes?.objectifs
    ?? page?.blocs?.[0]?.texte
    ?? ''
  // Une ligne par objectif, ou a defaut une phrase : le paragraphe
  // d'origine tenait souvent les deux formes.
  const lignes = String(texte)
    .split(SEPARATEUR_OBJECTIFS)
    .map(l => l.replace(PUCE_INITIALE, '').trim())
    .filter(Boolean)
  if (!lignes.length) return null
  return [...lignes.map(t => ({ code: '', intitule: '', texte: t })),
    { code: '', intitule: '', texte: '' }]
}

/**
 * Le telechargement demande depuis la liste peut partir : la page est prete
 * (version du serveur et session), le compte rendu est termine, il a des
 * pages et toutes ses photos sont connues du service.
 */
export const telechargementAutoPret = ({ demande, termine, pages, photosPretes }) =>
  Boolean(demande && termine && pages > 0 && photosPretes)

/**
 * Le PowerPoint produit date la fin du compte rendu quand plus rien n'est
 * a remplir ; un telechargement automatique (liste) ne modifie rien.
 */
export const dateLaFin = ({ resteAFaire, auto }) => resteAFaire === 0 && !auto

/** Le formateur de la session, prerempli et modifiable — tel qu'il a
 *  choisi de se presenter, s'il l'a retenu apres un compte rendu.
 *
 *  La session n'en designe qu'un ; une formation peut en compter
 *  plusieurs, que le formateur ajoute lui-meme. On part donc de celui
 *  qui est connu plutot que d'une ligne vide.
 */

function formateursInitiaux(session) {
  return [formateurInitial(session)]
}

// Les etapes 2 et 3 du parcours ne montrent que leurs pages. La partie
// est forcee a la saisie : decochee dans le rapport, elle se remplit
// quand meme, et l'ecran le dit.
const SOUS_ENSEMBLES = {
  objectifs: { partie: 'objectifs', garde: p => p.cle === 'objectifs' },
  journees: { partie: 'deroule', garde: p => /^jour-\d+$/.test(p.cle) },
}

export default function PhaseVerification({
  brouillon, maj, session, synthese, onTerminer, seulement, onAppel, telechargerDesQuePret = false, onTelechargementAuto,
}) {
  // L'appel de chaque journee, pour un compte rendu lie au referentiel :
  // la page `jour-N` porte l'appel du N-ieme jour d'appel de la session.
  const seuleLecture = useLectureSeule()
  const sessionAppel = !seuleLecture && !brouillon.manuel && estSessionReferentiel(brouillon.sessionId)
    ? String(brouillon.sessionId) : null
  const [joursAppel, setJoursAppel] = useState({})
  const [relanceAppel, setRelanceAppel] = useState(0)
  useEffect(() => {
    if (!sessionAppel) return undefined
    let actif = true
    lireJours(sessionAppel)
      .then(jours => { if (actif) setJoursAppel({ session: sessionAppel, jours }) })
      .catch(e => {
        if (!actif) return
        // Une relecture qui echoue garde les jours deja connus : le volet reste ouvert.
        setJoursAppel(p => (p.session === sessionAppel && p.jours ? p : { session: sessionAppel, erreur: e.message }))
      })
    return () => { actif = false }
  }, [sessionAppel, relanceAppel])
  const surAppel = useRef(onAppel)
  surAppel.current = onAppel
  const appelJours = useMemo(() => (sessionAppel ? {
    session: sessionAppel,
    ...(joursAppel.session === sessionAppel ? joursAppel : {}),
    onEnregistre: () => { setRelanceAppel(n => n + 1); surAppel.current?.() },
  } : null), [sessionAppel, joursAppel])

  const sous = SOUS_ENSEMBLES[seulement]
  const pages = useMemo(() => {
    if (!sous) return composerPages(brouillon, session, synthese)
    const force = { ...brouillon, parties: { ...(brouillon.parties || {}), [sous.partie]: true } }
    return composerPages(force, session, synthese).filter(sous.garde)
  }, [brouillon, session, synthese, sous])
  const horsRapport = sous && !partieRetenue(brouillon.parties, sous.partie)
  const [active, setActive] = useState(0)
  const [etat, setEtat] = useState('revue')
  // Deux modes plutot qu'une page a moitie editable : on remplit, ou
  // on regarde le resultat. Un texte cliquable dans un apercu ne dit
  // pas qu'il l'est, et un apercu qu'on modifie n'est plus un apercu.
  const [modeChoisi, setMode] = useState('edition')
  // En lecture seule, seul l'apercu est offert : on tourne les pages et on
  // exporte, sans champ a modifier.
  const lecture = useLectureSeule()
  const mode = lecture ? 'apercu' : modeChoisi
  // Le lecteur ne termine rien : il telecharge.
  const libelleProduire = lecture ? 'Télécharger le PowerPoint' : 'Terminer le compte rendu'
  const page = pages[active]

  // Les drapeaux transmis au service d'apercu. Memorises : une nouvelle
  // reference relancerait une conversion a chaque rendu.
  // Toutes les images a transmettre au service : celles des rubriques,
  // les portraits des formateurs, la photo de groupe et celles des stagiaires.
  const aTransmettre = useMemo(() => ({
    ...(brouillon.photos || {}),
    portraits: (brouillon.formateurs || []).map(f => f.portrait).filter(Boolean),
    groupe: brouillon.photoGroupe ? [brouillon.photoGroupe] : [],
    stagiaires: (brouillon.participants || []).map(p => p.photo).filter(Boolean),
  }), [brouillon.photos, brouillon.formateurs, brouillon.photoGroupe, brouillon.participants])
  const refsPhotos = useRefsPhotos(aTransmettre)

  // Chaque photo envoyee garde son identifiant serveur dans le brouillon :
  // elle est enregistree avec lui, et se retrouve sur un autre poste.
  useEffect(() => {
    if (!ancrerPhotos(brouillon, refsPhotos)) return
    maj(b => ancrerPhotos(b, refsPhotos) || {})
  // `maj` change a chaque rendu ; seul l'etat des photos compte ici.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refsPhotos, brouillon])
  const valeurs = useMemo(
    () => valeursDrapeaux(brouillon, session, synthese, page, refsPhotos),
    [brouillon, session, synthese, page, refsPhotos],
  )
  // Les autres journees, pour l'apercu d'un jour : tous les resumes
  // prennent la taille du plus long, comme dans le rapport.
  const voisines = useMemo(() => {
    if (!(page?.cle || '').startsWith('jour-')) return null
    return pages
      .filter(p => p !== page && (p.cle || '').startsWith('jour-'))
      .map(p => ({
        diapo: diapoDe(p, brouillon),
        valeurs: valeursDrapeaux(brouillon, session, synthese, p, refsPhotos),
      }))
      .filter(p => p.diapo)
  }, [brouillon, session, synthese, pages, page, refsPhotos])

  function majTexte(cle, valeur) {
    maj({ textes: { ...(brouillon.textes || {}), [cle]: valeur } })
  }

  // La redaction assistee des remarques de session. Chaque proposition
  // garde le texte qu'elle remplace, pour que « Annuler » le rende.
  const [redigeant, setRedigeant] = useState(null)
  const [avant, setAvant] = useState({})
  const [panne, setPanne] = useState(false)

  async function rediger(type, cles, rubrique) {
    setRedigeant(rubrique ? `bilan.${rubrique}` : type)
    setPanne(false)
    const certif = estCertification(brouillon)
    const sortie = await redigerRemarque(
      certif && type === 'bilan' ? 'bilan_certification' : type,
      certif ? donneesCertification(brouillon, session) : donneesSession(brouillon, session),
      rubrique)
    setRedigeant(null)
    if (!sortie) { setPanne(true); return }
    const textes = brouillon.textes || {}
    const nouveaux = type === 'bilan'
      ? Object.fromEntries(cles.map(k => [k, sortie[k.slice('bilan.'.length)] ?? textes[k]]))
      : { [cles[0]]: sortie }
    const defauts = {
      ...Object.fromEntries(rubriquesBilan(brouillon).map(r => [`bilan.${r.cle}`, r.texte])),
      'bilan.paragraphe': paragrapheBilan(textes, rubriquesBilan(brouillon)),
    }
    setAvant(a => ({
      ...a,
      ...Object.fromEntries(Object.keys(nouveaux).map(k => [k, textes[k] ?? defauts[k] ?? ''])),
    }))
    noterRediges(textes, nouveaux)
  }

  // Premiere redaction : chaque texte que le moteur sait ecrire recoit
  // une proposition des l'arrivee a l'edition, au lieu d'une phrase de
  // gabarit sans rapport avec les chiffres. Sont concernes les champs
  // jamais renseignes — un texte ecrit, ou vide a dessein, n'est pas
  // touche — et ceux que le moteur avait ecrits sur des notes qui ont
  // change depuis, s'ils n'ont pas ete retouches. Ce qui est saisi
  // pendant la redaction garde la priorite.
  const premiere = useRef(false)
  useEffect(() => {
    if (premiere.current) return
    premiere.current = true
    const t = brouillon.textes || {}
    const empreintes = {}
    const chiffresDe = k => (empreintes[k] ??= empreinte(entreeMoteur(brouillon, session, k)))
    const neuf = k => t[k] === undefined
    const absent = k => neuf(k)
      || etatTexte(brouillon, k, chiffresDe(k)) === 'a-reecrire'
    const redige = k => texte => (texte ? { [k]: { texte, chiffres: chiffresDe(k) } } : {})
    const certif = estCertification(brouillon)
    const donnees = certif ? donneesCertification(brouillon, session) : donneesSession(brouillon, session)
    const travaux = []
    ;(brouillon.participants || []).filter(p => p.present !== false).forEach(p => {
      const k = `fiche-${p.id}.appreciation`
      const c = certif ? calculerCertification(p, brouillon.modules, seuilDe(brouillon))
        : calculer(p, baremesDe(brouillon), seuilDe(brouillon))
      if (!absent(k) || p.appreciation || !chiffresSuffisants(c)) return
      travaux.push(proposerTexte(entreeMoteur(brouillon, session, k), certif ? 'certification' : 'accueil')
        .then(redige(k)))
    })
    // La page de progression n'existe pas en certification.
    ;(certif ? [] : [['resultats.commentaireProgression', 'progression'],
      ['resultats.commentaireAcquisition', 'acquisition']]).forEach(([k, type]) => {
      if (absent(k)) travaux.push(redigerRemarque(type, donnees).then(redige(k)))
    })
    const rubriques = ['contexte', 'resultats', 'vigilance', 'suites']
    // Le paragraphe a sa propre redaction, plus liee que les rubriques mises
    // bout a bout — sauf si une rubrique a deja ete ecrite : elle le compose.
    if (absent('bilan.paragraphe')
      && (!neuf('bilan.paragraphe') || rubriques.every(r => neuf(`bilan.${r}`)))) {
      travaux.push(redigerRemarque(certif ? 'bilan_certification' : 'bilan', donnees, 'paragraphe')
        .then(sortie => redige('bilan.paragraphe')(sortie?.paragraphe)))
    }
    if (rubriques.some(r => absent(`bilan.${r}`))) {
      travaux.push(redigerRemarque(certif ? 'bilan_certification' : 'bilan', donnees).then(sortie => Object.assign({},
        ...rubriques.filter(r => absent(`bilan.${r}`)).map(r => redige(`bilan.${r}`)(sortie?.[r])))))
    }
    if (!travaux.length) return
    Promise.all(travaux).then(parts => {
      const nouveaux = Object.assign({}, ...parts)
      if (!Object.keys(nouveaux).length) return
      maj(b => poserRediges(b, nouveaux))
    })
  // Une seule fois, a l'arrivee dans l'edition.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Les textes ecrits sur d'anciennes notes : le formateur est prevenu, et
  // choisit de faire reecrire ou de garder le sien. Un texte jamais
  // retouche l'est aussi le temps de sa reecriture, ou si elle echoue.
  const perimes = useMemo(() => new Set(Object.keys(brouillon.empreintes || {})
    .filter(k => ['perime', 'a-reecrire']
      .includes(etatTexte(brouillon, k, empreinte(entreeMoteur(brouillon, session, k)))))),
  [brouillon, session])

  // Le texte que le moteur vient d'ecrire, avec l'empreinte de ses chiffres.
  function noterRediges(textes, nouveaux) {
    maj({
      textes: { ...textes, ...nouveaux },
      empreintes: {
        ...(brouillon.empreintes || {}),
        ...Object.fromEntries(Object.entries(nouveaux).map(([k, texte]) => [k, {
          texte, chiffres: empreinte(entreeMoteur(brouillon, session, k)),
        }])),
      },
    })
  }

  const redaction = {
    redigeant, panne, avant,
    chiffres: chiffresSession(brouillon),
    defauts: constatsParDefaut(brouillon),
    constat: cle => rediger(
      cle === 'commentaireProgression' ? 'progression' : 'acquisition', [`resultats.${cle}`]),
    bilan: rubrique => rediger('bilan', [`bilan.${rubrique}`], rubrique),
    annuler: cle => {
      majTexte(cle, avant[cle])
      setAvant(a => { const suite = { ...a }; delete suite[cle]; return suite })
    },
    perime: cle => perimes.has(cle),
    // Garder son texte : l'empreinte suit les chiffres actuels, le texte
    // reste « retouche » et ne sera pas reecrit d'office.
    garder: cle => maj({
      empreintes: {
        ...(brouillon.empreintes || {}),
        [cle]: { ...brouillon.empreintes?.[cle], chiffres: empreinte(entreeMoteur(brouillon, session, cle)) },
      },
    }),
  }

  function ajouterPhotos(rubrique, fichiers) {
    const neuves = Array.from(fichiers)
      .filter(f => f.type.startsWith('image/'))
      .map((f, i) => ({
        id: `${Date.now()}-${i}`,
        nom: f.name,
        apercu: URL.createObjectURL(f),
        legende: '',
      }))
    if (!neuves.length) return
    const actuelles = brouillon.photos?.[rubrique] || []
    // Le plafond suit la rubrique : cinq sur les objectifs, quatre sur
    // une journee — au-dela le modele n'a plus de disposition et les
    // images se tasseraient hors de leur cadre.
    const plafond = /^jour-\d+$/.test(rubrique) ? MAX_PHOTOS_JOUR : MAX_PHOTOS
    const retenues = [...actuelles, ...neuves].slice(0, plafond)
    maj({ photos: { ...(brouillon.photos || {}), [rubrique]: retenues } })
  }

  function retirerPhoto(rubrique, id) {
    const actuelles = brouillon.photos?.[rubrique] || []
    const cible = actuelles.find(p => p.id === id)
    if (cible?.apercu) URL.revokeObjectURL(cible.apercu)
    maj({
      photos: {
        ...(brouillon.photos || {}),
        [rubrique]: actuelles.filter(p => p.id !== id),
      },
    })
  }

  function majPhoto(rubrique, id, patch) {
    const actuelles = brouillon.photos?.[rubrique] || []
    maj({
      photos: {
        ...(brouillon.photos || {}),
        [rubrique]: actuelles.map(p => (p.id === id ? { ...p, ...patch } : p)),
      },
    })
  }

  function legender(rubrique, id, texte) {
    majPhoto(rubrique, id, { legende: texte })
  }

  // La partie de l'image montree dans sa case, en pourcentages.
  function cadrer(rubrique, id, cadrage) {
    majPhoto(rubrique, id, { cadrage })
  }

  // L'adresse du PowerPoint produit, gardee pour le telecharger a nouveau
  // (le service le garde une heure).
  const [fichier, setFichier] = useState(null)
  const [echec, setEchec] = useState(false)

  // Un simple lien : le navigateur ecrit le fichier sur le disque au fil
  // de l'eau. Le lire d'abord en memoire (blob) echouait sur les gros
  // rapports, pourtant bien produits.
  function telecharger(url) {
    const a = document.createElement('a')
    a.href = url
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  }


  /**
   * Le PowerPoint, produit en tache de fond par le service.
   *
   * La production dure de 40 s a plus d'une minute sans que rien ne
   * transite : des postes coupent une requete aussi longtemps muette, et
   * le rapport, pourtant pret, n'arrivait jamais. On lance donc la
   * production, on suit son etat par des requetes courtes, puis on
   * telecharge le fichier. Quelques coupures pendant le suivi sont
   * tolerees ; au-dela de dix minutes, on abandonne.
   */
  async function rapportProduit(corps, nom = nomCompteRendu(brouillon, session)) {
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

  // Le document final reprend page par page ce que montrent les
  // apercus : meme diapositive, memes valeurs. Les pages repetees
  // (jours, fiches) y gardent chacune les leurs ; chaque section y est
  // annoncee par l'intercalaire du modele.
  // `auto` : ouvert depuis la liste pour un simple telechargement ; le
  // compte rendu n'est pas touche (sa date de fin reste celle d'origine).
  async function produire({ auto = false } = {}) {
    setAuto(auto)
    setEtat('production')
    setEchec(false)
    const corps = {
      pages: avecIntercalaires(pages
        .map(p => ({
          cle: p.cle,
          diapo: diapoDe(p, brouillon),
          valeurs: valeursDrapeaux(brouillon, session, synthese, p, refsPhotos),
        }))
        .filter(p => p.diapo))
        .map(({ diapo, valeurs }) => ({ diapo, valeurs })),
    }
    try {
      const url = await rapportProduit(corps)
      setFichier(url)
      telecharger(url)
      // Toutes les pages remplies, le compte rendu est deja a l'archive ;
      // on y date sa sortie. Sinon le PowerPoint n'est qu'une version de
      // travail, et la saisie reste en cours.
      if (dateLaFin({ resteAFaire, auto })) maj({ termineLe: new Date().toISOString() })
      setEtat('fait')
    } catch (e) {
      console.error('Rapport non produit :', e)
      signalerErreur('rapport complet', e, { diapos: corps.pages.map(p => p.diapo) })
      setEchec(true)
      setEtat('revue')
    }
  }

  // Les fiches individuelles, un PowerPoint par stagiaire dans un .zip
  // (D9) : offertes une fois le compte rendu termine, lecteur compris.
  const [fiches, setFiches] = useState('repos')
  async function produireFiches() {
    const code = brouillon.codeFormation || session?.codeFormation || ''
    const lots = lotsDesFiches(pages, code, p => ({
      diapo: diapoDe(p, brouillon),
      valeurs: valeursDrapeaux(brouillon, session, synthese, p, refsPhotos),
    }))
    if (!lots.length) return
    setFiches('production')
    try {
      telecharger(await rapportProduit({ lots }, `Fiches individuelles ${nomCompteRendu(brouillon, session)}`))
      setFiches('repos')
    } catch (e) {
      console.error('Fiches non produites :', e)
      signalerErreur('fiches individuelles', e, { fiches: lots.length })
      setFiches('echec')
    }
  }

  const resteAFaire = pages.filter(p => etatPage(p, brouillon, session) === 'afaire').length

  // Ouvert depuis la liste pour telecharger : le PowerPoint part de lui-meme,
  // une seule fois, quand tout est la. La page fournit la version du serveur
  // et la session (`telechargerDesQuePret`) ; reste que chaque photo ait son
  // identifiant aupres du service, sans quoi elle sortirait vide.
  const [auto, setAuto] = useState(false)
  const autoTelecharge = useRef(false)
  const photosPretes = photosTransmises(aTransmettre, refsPhotos)
  useEffect(() => {
    if (autoTelecharge.current || !telechargementAutoPret({
      demande: telechargerDesQuePret, termine: Boolean(brouillon.termineLe), pages: pages.length, photosPretes,
    })) return
    autoTelecharge.current = true
    onTelechargementAuto?.()
    produire({ auto: true })
  })

  // Apres le telechargement : ce qui s'est passe, ou est le fichier, et
  // deux suites seulement — revenir a l'edition ou a la liste.
  if (etat === 'fait') {
    const termine = resteAFaire === 0
    return (
      <div className="cr-panel cr-fin">
        <Consigne
          faire={lecture || auto ? 'Le compte rendu est téléchargé.'
            : termine ? 'Votre compte rendu est terminé.' : 'Votre version de travail est téléchargée.'}
          ensuite={lecture ? 'Vous le consultez en lecture : rien n’a été modifié.' : auto
            ? 'Rien n’a été modifié : vous pouvez le rouvrir et le modifier à tout moment.' : termine
            ? 'Il est rangé dans « Tous les comptes rendus » : vous pourrez le rouvrir et le modifier à tout moment.'
            : `${resteAFaire} page${resteAFaire > 1 ? 's restent' : ' reste'} à remplir : le compte rendu reste « en cours » tant que tout n’est pas rempli.`} />

        <p className="cr-fin-fichier">
          Le PowerPoint <strong>{nomCompteRendu(brouillon, session)}.pptx</strong> est
          dans vos téléchargements. Il n’est pas arrivé ?{' '}
          <button type="button" className="cr-lien-discret" onClick={() => fichier && telecharger(fichier)}>
            Télécharger à nouveau
          </button>
        </p>
        {termine && pages.some(p => p.participant) && (
          <p className="cr-fin-fichier">
            Une fiche PowerPoint par stagiaire, réunies dans un seul fichier .zip :{' '}
            <button type="button" className="cr-lien-discret" disabled={fiches === 'production'}
              onClick={produireFiches}>
              {fiches === 'production' ? 'Préparation des fiches…' : 'Télécharger les fiches individuelles (.zip)'}
            </button>
            {fiches === 'echec' && (
              <span className="cr-fin-echec" role="alert"> Les fiches n’ont pas pu être préparées : réessayez.</span>
            )}
          </p>
        )}
        {termine && !lecture && (
          <PropositionFormateur session={session}
            formateur={(brouillon.formateurs || formateursInitiaux(session))[0]} />
        )}

        <div className="cr-actions cr-fin-actions">
          <button type="button" className={`cr-btn ${termine ? 'cr-btn--ghost' : 'cr-btn--primary'}`}
            onClick={() => setEtat('revue')}>
            {termine ? 'Revenir à l’édition' : 'Continuer à remplir'}
          </button>
          <button type="button" className={`cr-btn ${termine ? 'cr-btn--primary' : 'cr-btn--ghost'}`}
            onClick={onTerminer}>
            Retour à tous les comptes rendus
          </button>
        </div>
      </div>
    )
  }

  const photos = page?.rubrique ? (brouillon.photos?.[page.rubrique] || []) : []

  return (
    <div className={`cr-revue${sous && pages.length < 2 ? ' cr-revue--seule' : ''}`}>
      {/* ── Sommaire des pages ────────────────────────────── */}
      {(!sous || pages.length > 1) && (
      <nav className="cr-sommaire" aria-label="Pages du rapport">
        <div className="cr-sommaire-titre">
          {pages.length} pages
          {resteAFaire > 0
            ? <span className="cr-sommaire-reste"> · {resteAFaire} à remplir</span>
            : <span className="cr-sommaire-fini"> · tout est rempli</span>}
        </div>
        <div className="cr-fil">
          {jalonner(pages).map(section => (
            <div key={section.cle} className="cr-fil-section">
              <h3 className="cr-fil-jalon">
                <span className="cr-fil-point" aria-hidden="true" />
                {section.titre}
              </h3>
              <ol className="cr-fil-pages">
                {section.pages.map(({ page: p, index: i }) => (
                  <li key={p.cle}>
                    <button type="button"
                      className={`cr-fil-page${i === active ? ' cr-fil-page--on' : ''}`}
                      aria-current={i === active ? 'page' : undefined}
                      onClick={() => setActive(i)}>
                      <span className="cr-fil-num">{i + 1}</span>
                      <span className="cr-fil-nom">{p.titre}</span>
                      {nombreDePhotos(p, brouillon) > 0 && (
                        <span className="cr-sommaire-pastille" aria-label="photos ajoutées"
                          title="Photos ajoutées">
                          {nombreDePhotos(p, brouillon)}
                        </span>
                      )}
                      {/* L'etat ferme la ligne, toujours a la meme place. */}
                      {(() => {
                        const manques = manquesDe(p, brouillon, session)
                        return manques.length
                          ? <span className="cr-fil-etat cr-fil-etat--afaire"
                            title={`À remplir : ${manques.join(', ')}`}
                            aria-label={`à remplir : ${manques.join(', ')}`}>●</span>
                          : <span className="cr-fil-etat cr-fil-etat--fait" title="Rempli"
                            aria-label="rempli">✓</span>
                      })()}
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </nav>
      )}

      {/* ── La page, telle qu'elle sortira ────────────────── */}
      <div className="cr-scene">
        <Consigne className="cr-scene-tete"
          faire={consigneDe(page)}
          ensuite={active < pages.length - 1
            ? `${page?.titre} · page ${active + 1} sur ${pages.length}. Ensuite : ${pages[active + 1].titre}.`
            : sous
              ? `${page?.titre}${pages.length > 1 ? ` · page ${active + 1} sur ${pages.length}` : ''}. Ensuite : l’étape suivante, en bas de l’écran.`
              : `${page?.titre} · dernière page. Il ne reste qu’à cliquer sur « ${libelleProduire} ».`}>
          <div className="cr-modes" role="tablist" aria-label="Mode d’affichage">
            {[
              ['edition', 'Remplir', '✎'],
              ['apercu', 'Voir la page', '▢'],
            ].map(([cle, libelle, signe]) => (
              <button key={cle} type="button" role="tab"
                aria-selected={mode === cle}
                className={`cr-mode${mode === cle ? ' cr-mode--on' : ''}`}
                disabled={lecture && cle === 'edition'}
                onClick={() => setMode(cle)}>
                <span aria-hidden="true">{signe}</span> {libelle}
              </button>
            ))}
          </div>
        </Consigne>

        {horsRapport && (
          <p className="cr-actions-info cr-scene-note">
            Cette partie est décochée dans les pages du rapport (étape 5) : la saisie est gardée,
            mais elle n’apparaîtra pas dans le PowerPoint.
          </p>
        )}

        {mode === 'edition' ? (
          <FormulairePage
            page={page}
            textes={brouillon.textes || {}}
            onTexte={majTexte}
            objectifs={brouillon.objectifs ?? objectifsInitiaux(brouillon, page)}
            marquage={brouillon.marquageObjectifs}
            onObjectifs={v => maj({ objectifs: v })}
            onMarquage={v => maj({ marquageObjectifs: v })}
            onReordonner={v => page?.rubrique && maj({
              photos: { ...(brouillon.photos || {}), [page.rubrique]: v },
            })}
            formateurs={brouillon.formateurs || formateursInitiaux(session)}
            stagiaires={(brouillon.participants || []).filter(p => p.present !== false)}
            photoGroupe={brouillon.photoGroupe}
            onFormateurs={v => maj({ formateurs: v })}
            onPhotoGroupe={v => maj({ photoGroupe: v })}
            onPhotoStagiaire={(id, photo) => maj(b => ({
              participants: (b.participants || []).map(p =>
                (String(p.id) === String(id) ? { ...p, photo } : p)),
            }))}
            redaction={redaction}
            onProposer={async (pg, cle) => {
              const k = `${pg.cle}.${cle}`
              setRedigeant(k)
              setPanne(false)
              const texte = await proposerTexte(entreeMoteur(brouillon, session, k),
                estCertification(brouillon) ? 'certification' : 'accueil')
              setRedigeant(null)
              if (!texte) { setPanne(true); return }
              const textes = brouillon.textes || {}
              setAvant(a => ({ ...a, [k]: textes[k] ?? '' }))
              noterRediges(textes, { [k]: texte })
            }}
            jours={brouillon.jours || {}}
            appelJours={appelJours}
            onJournee={(n, v) => maj({
              jours: { ...(brouillon.jours || {}), [n]: v },
            })}
            legendes={brouillon.legendes || {}}
            onLegende={(cle, v) => maj({
              legendes: { ...(brouillon.legendes || {}), [cle]: v },
            })}
            photos={photos}
            disposition={page?.rubrique
              ? idDisposition(brouillon.dispositions?.[page.rubrique]) : null}
            modeLegende={page?.rubrique ? modeLegende(brouillon, page.rubrique) : null}
            onModeLegende={m => page?.rubrique && maj({
              modesLegende: { ...(brouillon.modesLegende || {}), [page.rubrique]: m },
            })}
            onAjouter={f => page?.rubrique && ajouterPhotos(page.rubrique, f)}
            onRetirer={id => page?.rubrique && retirerPhoto(page.rubrique, id)}
            onLegender={(id, t) => page?.rubrique && legender(page.rubrique, id, t)}
            onCadrer={(id, c) => page?.rubrique && cadrer(page.rubrique, id, c)}
            onDisposition={d => page?.rubrique && maj({
              dispositions: { ...(brouillon.dispositions || {}), [page.rubrique]: d },
            })}
          />
        ) : (
          <ApercuReel
            diapo={diapoDe(page, brouillon)}
            valeurs={valeurs}
            voisines={voisines}
            secours={<ApercuPage page={page} textes={brouillon.textes || {}}
              photos={photos} />} />
        )}

        {(!sous || pages.length > 1) && (
        <div className="cr-actions">
          <button type="button" className="cr-btn cr-btn--ghost"
            onClick={() => setActive(Math.max(0, active - 1))}
            disabled={active === 0}>
            ← Page précédente
          </button>
          <div className="cr-actions-right">
            {sous ? null : etat === 'production' ? null : echec ? (
              <span className="cr-actions-info cr-actions-info--erreur" role="alert">
                Le PowerPoint n’a pas pu être préparé. Réessayez dans un instant.
              </span>
            ) : resteAFaire > 0 && (
              <span className="cr-actions-info">
                Il reste {resteAFaire} page{resteAFaire > 1 ? 's' : ''} à remplir
              </span>
            )}
            {!sous && (
            <button type="button"
              className={`cr-btn ${active < pages.length - 1 ? 'cr-btn--ghost' : 'cr-btn--primary'}`}
              onClick={() => produire()} disabled={etat === 'production'}>
              {etat === 'production' && <span className="cr-btn-roue" aria-hidden="true" />}
              {etat === 'production' ? 'Préparation du PowerPoint…' : libelleProduire}
            </button>
            )}
            {active < pages.length - 1 && (
              <button type="button" className={`cr-btn ${sous ? 'cr-btn--ghost' : 'cr-btn--primary'}`}
                onClick={() => setActive(active + 1)}>
                Page suivante →
              </button>
            )}
          </div>
        </div>
        )}
      </div>
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────
   Le formulaire d'une page : ce qu'elle contient, en clair.
   ───────────────────────────────────────────────────────────── */

/** Les champs de la page courante, preremplis et modifiables.
 *
 *  Chaque page du rapport a sa propre matiere : un titre partout, des
 *  paragraphes sur les pages de texte, des photos sur les pages de
 *  journee. Le formulaire n'affiche que ce que la page accepte —
 *  proposer un champ « legende » sur la couverture n'aurait pas de
 *  sens.
 *
 *  Les valeurs calculees (tableau des participants, chiffres des
 *  resultats) ne sont pas editables ici : elles viennent des etapes
 *  precedentes, et les corriger a deux endroits ferait diverger le
 *  document de ses donnees.
 */
/**
 * Les deux commentaires libres de la page des resultats.
 *
 * Le modele les pose sous chaque graphique de la diapositive 17 :
 * `Rectangle 21` sous le taux de progression, `Rectangle 30` sous le
 * taux d'acquisition. Les textes d'invite reprennent les tournures du
 * modele, que le formateur adapte.
 */
const COMMENTAIRES_RESULTATS = [
  {
    cle: 'commentaireProgression',
    titre: 'Remarque sur la progression',
    exemple: 'Votre constat sur la progression du groupe',
  },
  {
    cle: 'commentaireAcquisition',
    titre: 'Remarque sur l’acquisition des compétences',
    exemple: 'Votre constat sur les compétences acquises',
  },
]

/**
 * Le moteur a-t-il de quoi rediger ?
 *
 * Il n'invente rien : chaque champ absent retire simplement le
 * mouvement de phrase qui en depend. Sans note, il ne resterait qu'une
 * formule d'accueil, et la proposition serait plus pauvre qu'une
 * saisie. On exige donc le score final et la progression.
 */
/** Une seule epreuve de sortie saisie : « evaluation incomplete » (D7). */
function incompleteSaisie(c) {
  return !!c?.incomplet && (c.sortieTheorique != null || c.sortiePratique != null)
}

function chiffresSuffisants(calcul) {
  // En certification, pas de progression : le resultat pratique en tient lieu.
  return calcul?.scoreFinal != null && (calcul?.progression != null || calcul?.pratique != null)
}

/** `CODE_NOM_Prénom` : le nom de la fiche d'un stagiaire dans le .zip (D9). */
export function nomDeFiche(code, p) {
  return [code, (p?.nom || '').toUpperCase(), p?.prenom].map(x => (x || '').replace(/\s+/g, ' ').trim()).filter(Boolean).join('_')
}

/** Un lot par fiche de stagiaire : son nom et sa page, telle que l'apercu la montre. */
export function lotsDesFiches(pages, code, pageVers) {
  return pages
    .filter(p => p.cle?.startsWith('fiche-') && p.participant)
    .map(p => ({ nom: nomDeFiche(code, p.participant), pages: [pageVers(p)].filter(x => x.diapo) }))
    .filter(l => l.pages.length)
}

/**
 * Les photos posees sur une page. Celles de la page des stagiaires ne
 * sont pas des photos de rubrique : les portraits des formateurs et la
 * photo de groupe comptent avec elles.
 */
export function nombreDePhotos(page, b) {
  const rubrique = page?.rubrique ? (b.photos?.[page.rubrique] || []).length : 0
  if (page?.cle !== 'participants') return rubrique
  return rubrique + (b.formateurs || []).filter(f => f.portrait).length + (b.photoGroupe ? 1 : 0)
}

/**
 * Ce qui manque a une page pour etre terminee, en mots ; vide si rien.
 *
 * La regle est stricte : une page est remplie quand tout ce que sa
 * diapositive affiche est renseigne — sinon le PowerPoint garderait le
 * drapeau ou l'emplacement photo du modele. Les pages qui ne se
 * remplissent pas (resultats, satisfaction, derniere page) sont
 * remplies d'office : leurs chiffres viennent de l'etape 2.
 */
function manquesDe(page, b, session) {
  const cle = page?.cle || ''
  const t = b.textes || {}
  const rempli = v => String(v ?? '').trim() !== ''
  const lignes = v => (v || []).some(rempli)
  const photos = rubrique => (b.photos?.[rubrique] || []).length > 0
  const manques = []
  const exiger = (ok, quoi) => { if (!ok) manques.push(quoi) }

  if (cle === 'couverture') {
    const champ = (k, defaut) => t[`couverture.${k}`] ?? defaut
    exiger(rempli(champ('code', page.code)) || rempli(champ('intitule', page.intitule)), 'le titre')
    exiger(rempli(champ('periode', page.periode)), 'les dates')
    exiger(rempli(champ('lieu', page.lieu)), 'le lieu')
  } else if (cle === 'objectifs') {
    const objectifs = b.objectifs ?? objectifsInitiaux(b, page) ?? []
    exiger(objectifs.some(o => rempli(o?.texte)), 'les objectifs')
  } else if (cle === 'participants') {
    // Le formateur et la photo de groupe ne sont pas des photos de
    // rubrique : ils vivent dans `formateurs` et `photoGroupe`.
    // Sans saisie, la page montre le formateur de la session.
    const formateurs = (b.formateurs || formateursInitiaux(session)).filter(f => rempli(f.nom))
    exiger(formateurs.length > 0, 'le formateur')
    exiger(formateurs.every(f => f.portrait), 'le portrait du formateur')
    exiger((b.participants || []).some(p => p.present !== false), 'les stagiaires')
    exiger(!!b.photoGroupe, 'la photo de groupe')
  } else if (cle.startsWith('jour-')) {
    const j = b.jours?.[cle.slice(5)] || {}
    exiger(lignes(j.thematiques), 'les thématiques')
    exiger(lignes(j.forts), 'les points forts')
    exiger(lignes(j.ameliorations), 'les points d’amélioration')
    exiger(photos(cle), 'les photos')
  } else if (cle === 'bilan' && formeBilan(t) === 'paragraphe') {
    exiger(rempli(paragrapheBilan(t, page.blocs)), 'le bilan')
  } else if (cle === 'bilan') {
    const vides = (page.blocs || []).filter(r => !rempli(t[`bilan.${r.cle}`] ?? r.texte))
    exiger(!vides.length, vides.map(r => r.titre.toLowerCase()).join(', '))
  } else if (cle.startsWith('fiche-')) {
    const c = page.calcul || {}
    // Une seule epreuve de sortie suffit a remplir la fiche : le stagiaire
    // qui n'a pas passe l'autre est « evaluation incomplete » (D7), et le
    // compte rendu doit pouvoir se terminer quand meme.
    exiger(estCertification(b) ? c.final != null
      : c.scoreFinal != null || incompleteSaisie(c),
      estCertification(b) ? 'les notes et l’e-learning (étape 4)' : 'les notes (étape 4)')
    exiger(rempli(t[`${cle}.appreciation`]), 'l’appréciation')
  }
  return manques
}

/**
 * Le nombre de pages encore a remplir d'un compte rendu, hors de
 * l'ecran de saisie : les listes s'en servent pour ranger un compte
 * rendu termine (zero) dans l'archive. Meme composition, meme regle
 * que le sommaire.
 */
export function pagesARemplir(b, session) {
  return composerPages(b, session, {}).filter(p => manquesDe(p, b, session).length).length
}

/**
 * Les pages d'une etape (objectifs ou journees) sont toutes remplies :
 * le fil d'etapes ne coche que ce qui l'est, pas ce qui a ete atteint.
 */
export function etapeRemplie(cle, b, session, synthese) {
  const sous = SOUS_ENSEMBLES[cle]
  if (!sous) return true
  const force = { ...b, parties: { ...(b.parties || {}), [sous.partie]: true } }
  const pages = composerPages(force, session, synthese || {}).filter(sous.garde)
  return pages.length > 0 && pages.every(p => !manquesDe(p, force, session).length)
}

/** Ce qui reste a faire sur une page : `afaire`, ou `fait` quand rien ne manque (`manquesDe`). */
function etatPage(page, b, session) {
  return manquesDe(page, b, session).length ? 'afaire' : 'fait'
}

/** Ce que le formateur doit faire sur une page, en une phrase. */
function consigneDe(page) {
  const cle = page?.cle || ''
  if (cle === 'couverture') return 'Vérifiez le titre, les dates et le lieu.'
  if (cle === 'objectifs') return 'Écrivez les objectifs de la formation, un par ligne.'
  if (cle === 'participants') return 'Vérifiez la liste et ajoutez la photo de groupe.'
  if (cle.startsWith('jour-')) {
    return `Écrivez ce que vous avez fait le jour ${cle.slice(5)}. Une idée par ligne.`
  }
  if (cle === 'resultats') return 'Relisez les chiffres, puis écrivez une remarque sous chaque tableau.'
  if (cle === 'satisfaction') return 'Relisez l’avis des stagiaires. Rien d’autre à faire.'
  if (cle === 'bilan') return 'Relisez le bilan de la session et modifiez-le si besoin.'
  if (cle.startsWith('fiche-')) {
    const prenom = page.participant?.prenom || 'ce stagiaire'
    if (incompleteSaisie(page.calcul)) {
      return `Il manque une épreuve de sortie à ${prenom} : son évaluation est incomplète, `
        + 'sans note finale. Écrivez son appréciation.'
    }
    return page.calcul?.scoreFinal == null
      ? `Saisissez d’abord les notes de ${prenom} (étape 4, « Les évaluations »).`
      : `Relisez l’appréciation de ${prenom}. Modifiez-la si besoin.`
  }
  if (cle === 'cloture') return 'Rien à remplir sur cette page.'
  return 'Vérifiez cette page.'
}

/**
 * Les pages regroupees par grande partie du document.
 *
 * Le rapport a ses diapositives de titre — « Detail journalier »,
 * « Resultat individuel » — qui ouvrent chaque partie. Le sommaire les
 * reprend comme jalons pour qu'on se repere autrement qu'en comptant.
 */
function jalonner(pages) {
  const partie = p => {
    const cle = p.cle || ''
    if (cle.startsWith('jour-')) return ['deroule', 'Les journées']
    if (cle.startsWith('fiche-')) return ['fiches', 'Fiches des stagiaires']
    if (cle === 'resultats' || cle === 'satisfaction' || cle === 'bilan') {
      return ['bilan', 'Résultats et bilan']
    }
    if (cle === 'cloture') return ['cloture', 'Fin']
    return ['ouverture', 'Présentation']
  }
  const sections = []
  pages.forEach((page, index) => {
    const [cle, titre] = partie(page)
    const derniere = sections[sections.length - 1]
    if (derniere && derniere.cle === cle) derniere.pages.push({ page, index })
    else sections.push({ cle, titre, pages: [{ page, index }] })
  })
  return sections
}

function TableauxResultats({ tableaux, compact }) {
  if (!tableaux?.length) return null
  return (
    <div className={`cr-res-tableaux${compact ? ' cr-fiche-tableaux' : ''}`}>
      {tableaux.map(t => (
        <table key={t.titre} className="cr-res-tableau">
          <caption>{t.titre}</caption>
          <tbody>
            {t.lignes.map(l => (
              <tr key={l.libelle}
                className={l.total ? 'cr-res-total' : undefined}>
                <th scope="row">{l.libelle}</th>
                <td>{l.valeur}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </div>
  )
}

function FormulairePage({
  page, textes, onTexte, photos, disposition, modeLegende, onModeLegende,
  onAjouter, onRetirer, onLegender, onCadrer, onDisposition,
  objectifs, marquage, onObjectifs, onMarquage, onReordonner,
  formateurs, stagiaires, photoGroupe, onFormateurs, onPhotoGroupe, onPhotoStagiaire,
  jours, onJournee, legendes, onLegende, onProposer, redaction, appelJours,
}) {
  // Une page jour porte son numero : « jour-3 » edite la 3e journee.
  const numeroJour = /^jour-(\d+)$/.exec(page?.cle || '')?.[1]
  if (!page) return null
  const valeur = (cle, defaut) => textes[`${page.cle}.${cle}`] ?? defaut

  return (
    <div className="cr-edition">
      <div className="cr-edition-champs">
        {page.titreLibre && (
          <label className="cr-field">
            <span className="cr-field-label">Titre de la page</span>
            <input className="cr-input" value={valeur('titre', page.titrePage || '')}
              onChange={e => onTexte(`${page.cle}.titre`, e.target.value)} />
          </label>
        )}

        {/* La couverture est pre-remplie depuis l'etape 1, mais rien
            n'y est fige : le titre porte le code, et le formateur
            reecrit ce qu'il veut sans revenir en arriere. */}
        {page.type === 'couverture' && (page.periode || page.lieu) && (
          <div className="cr-couv-saisie cr-edition-large">
            {/* Le code et l'intitule restent deux champs, comme a
                l'etape 1 : le titre de couverture les assemble, mais
                les fondre ici ferait perdre le code au reste du
                document, qui s'en sert pour nommer la session. */}
            <div className="cr-form cr-form--couv">
              <div className="cr-form-ligne cr-form-ligne--code-intitule">
                <label className="cr-field">
                  <span className="cr-field-label">Code</span>
                  <input className="cr-input"
                    value={valeur('code', page.code || '')}
                    placeholder="Exemple : TS05-G3"
                    onChange={e => onTexte(`${page.cle}.code`, e.target.value)} />
                </label>
                <label className="cr-field">
                  <span className="cr-field-label">Intitulé de la formation</span>
                  <input className="cr-input"
                    value={valeur('intitule', page.intitule || '')}
                    placeholder="Exemple : Révision et réparation des organes châssis"
                    onChange={e => onTexte(`${page.cle}.intitule`, e.target.value)} />
                </label>
              </div>

              <div className="cr-form-ligne cr-form-ligne--trois">
                <label className="cr-field">
                  <span className="cr-field-label">Période</span>
                  <input className="cr-input"
                    value={valeur('periode', page.periode || '')}
                    placeholder="Exemple : du 14 au 18 septembre 2026"
                    onChange={e => onTexte(`${page.cle}.periode`, e.target.value)} />
                </label>
                <label className="cr-field">
                  <span className="cr-field-label">Lieu</span>
                  <input className="cr-input"
                    value={valeur('lieu', page.lieu || '')}
                    placeholder="Exemple : Centre CFAO Academy, Douala"
                    onChange={e => onTexte(`${page.cle}.lieu`, e.target.value)} />
                </label>
                <label className="cr-field">
                  <span className="cr-field-label">
                    Sous-titre{' '}
                    <span className="cr-obj-facultatif">facultatif</span>
                  </span>
                  <input className="cr-input"
                    value={valeur('sousTitre', page.sousTitre || '')}
                    placeholder="Rien à préciser"
                    onChange={e => onTexte(`${page.cle}.sousTitre`, e.target.value)} />
                </label>
              </div>
            </div>

            {/* Le titre ne se saisit pas : on le montre tel qu'il
                sortira, pour que le lien entre les deux champs et la
                couverture soit visible. */}
            <div className="cr-couv-rendu">
              <span className="cr-field-label">Titre de la page de garde</span>
              <p className="cr-couv-apercu">
                {titreDeCouverture(
                  valeur('code', page.code || ''),
                  valeur('intitule', page.intitule || ''),
                ).toUpperCase() || (
                  <span className="cr-couv-apercu--vide">
                    Renseignez le code et l’intitulé
                  </span>
                )}
              </p>
            </div>

            <span className="cr-obj-aide">
              Déjà rempli avec votre session. Modifiez si besoin.
            </span>
          </div>
        )}

        {page.type === 'couverture' && !page.periode && !page.lieu && (
          <p className="cr-vide-texte">
            Cette page est fixe : elle clôt le document et n’a rien à
            remplir.
          </p>
        )}

        {page.titreLibre && (page.sousTitre != null || page.type === 'photos') && (
          <label className="cr-field">
            <span className="cr-field-label">
              Sous-titre <span>facultatif</span>
            </span>
            <input className="cr-input" value={valeur('sousTitre', page.sousTitre || '')}
              placeholder="Une ligne de contexte sous le titre"
              onChange={e => onTexte(`${page.cle}.sousTitre`, e.target.value)} />
          </label>
        )}

        {page.cle === 'objectifs' && (
          <div className="cr-edition-large">
            <EditeurObjectifs
              objectifs={objectifs}
              marquage={marquage}
              photos={photos || []}
              disposition={disposition}
              modeLegende={modeLegende}
              onModeLegende={onModeLegende}
              onObjectifs={onObjectifs}
              onMarquage={onMarquage}
              onReordonner={onReordonner}
              onDisposition={onDisposition}
              onAjouter={onAjouter}
              onRetirer={onRetirer}
              onLegender={onLegender}
              legende={legendes?.[page.cle]}
              onLegende={v => onLegende(page.cle, v)}
              onCadrer={onCadrer} />
          </div>
        )}

        {page.cle === 'bilan' && (
          <div className="cr-edition-large">
            <EditeurBilan
              blocs={page.blocs}
              textes={textes}
              photos={photos || []}
              disposition={disposition}
              modeLegende={modeLegende}
              onModeLegende={onModeLegende}
              legende={legendes?.[page.cle]}
              onTexte={onTexte}
              onLegende={v => onLegende(page.cle, v)}
              onAjouter={onAjouter}
              onRetirer={onRetirer}
              onReordonner={onReordonner}
              onDisposition={onDisposition}
              onLegender={onLegender}
              onCadrer={onCadrer}
              redaction={redaction} />
          </div>
        )}

        {page.type === 'texte' && page.cle !== 'objectifs'
          && page.cle !== 'bilan' && (
          <div className="cr-edition-large cr-res-saisie">
            <TableauxResultats tableaux={page.tableaux} compact />
            {page.blocs.map(b => {
              // Avec la photo a cote, le cadre n'est plus un <label> : un
              // clic sur la photo ne doit pas donner le focus au texte.
              const Cadre = page.photo ? 'div' : 'label'
              const texte = (
                <textarea className="cr-textarea cr-res-texte"
                  aria-label={page.photo ? b.titre : undefined}
                  value={valeur(b.cle, b.texte)}
                  onChange={e => onTexte(`${page.cle}.${b.cle}`, e.target.value)} />
              )
              return (
                <Cadre key={b.cle} className="cr-fiche-appreciation">
                  <div className="cr-redac-entete">
                    <span className="cr-field-label">
                      {b.titre} <span>facultatif</span>
                    </span>
                    {page.participant && (
                      <BoutonsRedaction
                        aTexte={!!String(valeur(b.cle, b.texte) || '').trim()}
                        enCours={redaction?.redigeant === `${page.cle}.${b.cle}`}
                        desactive={!chiffresSuffisants(page.calcul)}
                        raison="Saisissez d’abord les notes (étape 4)"
                        onRediger={() => onProposer?.(page, b.cle)}
                        peutAnnuler={`${page.cle}.${b.cle}` in (redaction?.avant || {})}
                        onAnnuler={() => redaction?.annuler(`${page.cle}.${b.cle}`)} />
                    )}
                  </div>
                  {page.photo ? (
                    <div className="cr-fiche-zone">
                      {texte}
                      <PhotoStagiaire stagiaire={page.participant}
                        onPhoto={v => onPhotoStagiaire?.(page.participant.id, v)} />
                    </div>
                  ) : texte}
                  {page.participant && (
                    <AlertePerime cle={`${page.cle}.${b.cle}`} redaction={redaction}
                      onRediger={() => onProposer?.(page, b.cle)} />
                  )}
                </Cadre>
              )
            })}
            {page.participant && redaction?.panne && (
              <p className="cr-redac-panne">
                Le service de rédaction ne répond pas : écrivez l’appréciation, ou réessayez.
              </p>
            )}
          </div>
        )}

        {page.cle === 'participants' && (
          <div className="cr-edition-large">
            <EditeurParticipants
              formateurs={formateurs}
              stagiaires={stagiaires}
              photoGroupe={photoGroupe}
              onFormateurs={onFormateurs}
              onPhotoGroupe={onPhotoGroupe} />
          </div>
        )}

        {numeroJour && (
          <div className="cr-edition-large">
            <EditeurJournee
              jour={Number(numeroJour)}
              journee={jours?.[numeroJour]}
              photos={photos || []}
              disposition={disposition}
              modeLegende={modeLegende}
              onModeLegende={onModeLegende}
              legende={legendes?.[page.cle]}
              onJournee={v => onJournee(numeroJour, v)}
              onLegende={v => onLegende(page.cle, v)}
              onAjouter={onAjouter}
              onRetirer={onRetirer}
              onReordonner={onReordonner}
              onDisposition={onDisposition}
              onLegender={onLegender}
              onCadrer={onCadrer}
              jourPrecedent={Number(numeroJour) > 1
                ? jours?.[Number(numeroJour) - 1] : null}
              onCopierVeille={() => onJournee(numeroJour,
                { ...jours[Number(numeroJour) - 1] })}
              appel={appelJours && {
                session: appelJours.session,
                jour: jourDAppel(appelJours.jours, numeroJour),
                jours: appelJours.jours,
                erreur: appelJours.erreur,
                onEnregistre: appelJours.onEnregistre,
              }} />
          </div>
        )}

        {page.type === 'tableau' && page.cle !== 'participants' && (
          <p className="cr-vide-texte">
            Le tableau reprend les participants de l’étape 1.
            Modifiez-les là-bas pour que le document suive.
          </p>
        )}

        {page.type === 'chiffres' && page.sansCommentaires && (
          <div className="cr-edition-large cr-res-saisie">
            <TableauxResultats tableaux={page.tableaux} />
            <p className="cr-obj-aide">Calculé avec les notes que vous avez saisies.</p>
          </div>
        )}

        {page.type === 'chiffres' && !page.sansCommentaires && (
          <div className="cr-edition-large cr-res-saisie">
            <TableauxResultats tableaux={page.tableaux} />
            <p className="cr-obj-aide">Calculé avec les notes que vous avez saisies.</p>
            <div className="cr-res-commentaires">
              {COMMENTAIRES_RESULTATS.map(c => {
                const cle = `${page.cle}.${c.cle}`
                const ch = redaction?.chiffres
                const possible = c.cle === 'commentaireProgression'
                  ? ch?.progression != null
                  : ch?.scoreFinal != null && ch?.saisis > 0
                const type = c.cle === 'commentaireProgression' ? 'progression' : 'acquisition'
                return (
                  <div key={c.cle} className="cr-res-commentaire">
                    <div className="cr-redac-entete">
                      <label className="cr-field-label" htmlFor={`cr-${c.cle}`}>{c.titre}</label>
                      <BoutonsRedaction
                        aTexte={!!valeur(c.cle, '').trim()}
                        enCours={redaction?.redigeant === type}
                        desactive={!possible}
                        raison="Saisissez d’abord les notes (étape 4)"
                        onRediger={() => redaction?.constat(c.cle)}
                        peutAnnuler={cle in (redaction?.avant || {})}
                        onAnnuler={() => redaction?.annuler(cle)} />
                    </div>
                    <textarea id={`cr-${c.cle}`} className="cr-textarea cr-res-texte"
                      value={valeur(c.cle, '')}
                      placeholder={redaction?.defauts?.[c.cle] || c.exemple}
                      onChange={e => onTexte(cle, e.target.value)} />
                    <AlertePerime cle={cle} redaction={redaction}
                      onRediger={() => redaction?.constat(c.cle)} />
                  </div>
                )
              })}
              {redaction?.panne && (
                <p className="cr-redac-panne">
                  Le service de rédaction ne répond pas : écrivez la remarque, ou réessayez.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {page.rubrique && page.cle !== 'objectifs' && page.cle !== 'bilan'
        && page.cle !== 'participants' && !numeroJour && (
        <PanneauPhotos
          rubrique={page.rubrique}
          photos={photos}
          disposition={disposition}
          onAjouter={onAjouter}
          onRetirer={onRetirer}
          onLegender={onLegender}
          onDisposition={page.cle === 'objectifs' ? null : onDisposition}
        />
      )}
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────
   L'apercu d'une page, a l'echelle d'une diapositive 16:9.
   ───────────────────────────────────────────────────────────── */
function ApercuPage({ page, textes, photos }) {
  if (!page) return null
  // La couverture et la cloture sont centrees, sans bandeau : elles
  // encadrent le document plutot qu'elles n'en portent une rubrique.
  if (page.type === 'couverture') {
    return (
      <div className="cr-page cr-page--couverture" role="group"
        aria-label={`Aperçu — ${page.titre}`}>
        <div className="cr-couv">
          <div className="cr-couv-mention">{page.mention}</div>
          {/* Le titre suit le code et l'intitule corriges sur la page,
              comme le fait le document. */}
          {(() => {
            const t = titreDeCouverture(
              textes[`${page.cle}.code`] ?? page.code,
              textes[`${page.cle}.intitule`] ?? page.intitule,
            ).toUpperCase() || page.titrePage
            return t ? <div className="cr-couv-titre">{t}</div> : null
          })()}
          {(textes[`${page.cle}.sousTitre`] ?? page.sousTitre) && (
            <div className="cr-couv-soustitre">
              {textes[`${page.cle}.sousTitre`] ?? page.sousTitre}
            </div>
          )}
          {(textes[`${page.cle}.periode`] ?? page.periode) && (
            <div className="cr-couv-ligne">
              {textes[`${page.cle}.periode`] ?? page.periode}
            </div>
          )}
          {(textes[`${page.cle}.lieu`] ?? page.lieu) && (
            <div className="cr-couv-ligne">
              {textes[`${page.cle}.lieu`] ?? page.lieu}
            </div>
          )}
        </div>
        <div className="cr-page-pied">CFAO ACADEMY</div>
      </div>
    )
  }

  return (
    <div className="cr-page" role="group" aria-label={`Aperçu — ${page.titre}`}>
      <div className="cr-page-bandeau" />
      <div className="cr-page-corps">
        {page.titrePage && (
          <div className="cr-page-titre">
            {textes[`${page.cle}.titre`] ?? page.titrePage}
          </div>
        )}
        {page.sousTitre && (
          <div className="cr-page-soustitre">
            {textes[`${page.cle}.sousTitre`] ?? page.sousTitre}
          </div>
        )}

        {page.type === 'tableau' && <TableauPage page={page} />}

        {page.type === 'texte' && (
          <div className="cr-page-blocs">
            {page.blocs.map(b => (
              <div key={b.cle} className="cr-page-bloc">
                <div className="cr-page-bloc-titre">{b.titre}</div>
                <div className="cr-page-bloc-texte">
                  {textes[`${page.cle}.${b.cle}`] ?? b.texte}
                </div>
              </div>
            ))}
          </div>
        )}

        {page.type === 'photos' && (
          <div className="cr-page-photos">
            {photos.length === 0 ? (
              <div className="cr-page-photos-vide">
                Aucune photo — la page restera sans illustration
              </div>
            ) : (
              photos.slice(0, 6).map(p => (
                <figure key={p.id} className="cr-page-photo">
                  <img src={srcPhoto(p)} alt={p.legende || p.nom} onError={relancerPhoto} />
                  {p.legende && <figcaption>{p.legende}</figcaption>}
                </figure>
              ))
            )}
          </div>
        )}

        {page.type === 'chiffres' && (
          <div className="cr-page-chiffres">
            {page.chiffres.map(c => (
              <div key={c.libelle} className="cr-page-chiffre">
                <div className="cr-page-chiffre-val">{c.valeur}</div>
                <div className="cr-page-chiffre-lab">{c.libelle}</div>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="cr-page-pied">CFAO ACADEMY</div>
    </div>
  )
}

/** Le tableau des participants, tel qu'il paraitra sur la page. */
function TableauPage({ page }) {
  return (
    <table className="cr-page-tableau">
      <thead>
        <tr>{page.colonnes.map(c => <th key={c}>{c}</th>)}</tr>
      </thead>
      <tbody>
        {page.lignes.slice(0, 9).map((l, i) => (
          <tr key={i}>
            {l.map((c, j) => (
              <td key={j} className={typeof c === 'object' ? `cr-cell--${c.ton}` : undefined}>
                {typeof c === 'object' ? c.valeur : c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/* ─────────────────────────────────────────────────────────────
   Photos et disposition, sous l'apercu de la page concernee.
   ───────────────────────────────────────────────────────────── */
function PanneauPhotos({
  rubrique, photos, disposition, onAjouter, onRetirer, onLegender, onDisposition,
}) {
  // La page des objectifs porte son propre choix de disposition, au
  // plus pres des lignes qu'il met en forme : on ne le repete pas ici.
  const reglable = Boolean(onDisposition)
  const champ = useRef(null)
  const [survol, setSurvol] = useState(false)
  const choix = dispositionsPour(photos.length)

  return (
    <div className="cr-outils">
      <div className="cr-outils-tete">Photos de cette page</div>

      <div className={`cr-drop cr-drop--compact${survol ? ' cr-drop--over' : ''}`}
        onClick={() => champ.current?.click()}
        onDragOver={e => { e.preventDefault(); setSurvol(true) }}
        onDragLeave={() => setSurvol(false)}
        onDrop={e => { e.preventDefault(); setSurvol(false); onAjouter(e.dataTransfer.files) }}
        role="button" tabIndex={0}
        onKeyDown={e => { if (e.key === 'Enter') champ.current?.click() }}>
        <span className="cr-drop-title">Déposez vos photos</span>
        <span className="cr-drop-hint">
          {photos.length >= 5
            ? '5 photos au maximum'
            : `ou cliquez — JPG, PNG · ${5 - photos.length} restante${5 - photos.length > 1 ? 's' : ''}`}
        </span>
        <input ref={champ} type="file" accept="image/*" multiple hidden
          onChange={e => { onAjouter(e.target.files); e.target.value = '' }} />
      </div>

      {photos.length > 0 && (
        <>
          <div className="cr-vignettes">
            {photos.map((p, i) => (
              <div key={p.id} className="cr-vignette">
                <img src={srcPhoto(p)} alt="" onError={relancerPhoto} />
                <input className="cr-photo-legend" value={p.legende}
                  placeholder="Libellé (facultatif)"
                  onChange={e => onLegender(p.id, e.target.value)}
                  aria-label={`Libellé de la photo ${i + 1}`} />
                <button type="button" className="cr-photo-del"
                  onClick={() => onRetirer(p.id)}>Retirer</button>
              </div>
            ))}
          </div>

          {reglable && choix.length > 1 && (
            <>
              <div className="cr-outils-tete" style={{ marginTop: 16 }}>
                Présentation des photos — {photos.length} photo{photos.length > 1 ? 's' : ''}
              </div>
              <div className="cr-layouts">
                {choix.map(d => (
                  <button key={d.id} type="button"
                    className={`cr-layout${disposition === d.id ? ' cr-layout--on' : ''}`}
                    onClick={() => onDisposition(d.id)}>
                    <Vignette disposition={d} />
                    <div className="cr-layout-name">{d.nom}</div>
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}

function Vignette({ disposition: d }) {
  if (d.colonnes) {
    return (
      <div className="cr-layout-preview cr-layout-preview--cols" aria-hidden="true">
        {d.colonnes.map((pile, ci) => (
          <div key={ci} className="cr-layout-col" style={{ flex: d.poids?.[ci] ?? 1 }}>
            {pile.map((_, li) => <div key={li} className="cr-layout-cell" />)}
          </div>
        ))}
      </div>
    )
  }
  return (
    <div className="cr-layout-preview" aria-hidden="true">
      {(d.schema || []).map((ligne, li) => (
        <div key={li} className="cr-layout-row">
          {ligne.map((p, ci) => (
            <div key={ci} className="cr-layout-cell" style={{ flex: p }} />
          ))}
        </div>
      ))}
    </div>
  )
}

/**
 * La fiche d'un candidat de certification (diapositive 26).
 *
 * Elle montre ce que la diapositive posera : les notes de chaque module,
 * l'e-learning et le resultat final. Seule l'appreciation s'ecrit ici ;
 * le reste vient de l'etape 2.
 */
function ficheCertification(b, p) {
  const c = calculerCertification(p, b.modules, seuilDe(b))
  const pc = v => (v == null ? '—' : `${Math.round(v)} %`)
  const e = c.elearning
  return {
    cle: `fiche-${p.id}`, titre: `${p.prenom} ${p.nom}`, type: 'texte',
    participant: p, calcul: c,
    titrePage: `RÉSULTAT INDIVIDUEL DE CERTIFICATION — ${p.prenom} ${p.nom}`.toUpperCase(),
    sousTitre: `Pratique ${pc(c.pourcentage)}${c.pratique ? ` (${c.pratique})` : ''}`
      + ` · e-learning ${statutElearning(c).toLowerCase()}`
      + (c.final ? ` · ${c.final}` : ''),
    blocs: [{ cle: 'appreciation', titre: 'Appréciation du formateur', texte: p.appreciation || '' }],
    tableaux: [
      {
        titre: 'Modules pratiques',
        lignes: [
          ...(b.modules || []).map((m, i) => ({
            libelle: libelleModule(m) || `Module ${i + 1}`,
            valeur: c.notes[i] == null ? '—' : String(c.notes[i]),
          })),
          { libelle: 'Résultat de la session pratique', valeur: c.pratique || pc(c.pourcentage), total: true },
        ],
      },
      {
        titre: 'E-learning',
        lignes: [
          { libelle: 'Modules requis', valeur: e.requis ?? '—' },
          { libelle: 'Modules validés', valeur: e.valides ?? '—' },
          { libelle: 'Taux de participation', valeur: pc(e.taux) },
          { libelle: 'Statut', valeur: statutElearning(c) },
          { libelle: 'Résultat final', valeur: c.final || '—', total: true },
        ],
      },
    ],
  }
}

/* ─────────────────────────────────────────────────────────────
   Composition des pages depuis les donnees saisies.
   ───────────────────────────────────────────────────────────── */
function composerPages(b, session, s) {
  const periode = periodeLongue(b.debut, b.fin)
  const participants = (b.participants || []).filter(p => p.present !== false)
  const pages = []
  // Une certification garde les memes pages, sous son nom ; seules ses
  // fiches different, et elle n'a pas de page de progression.
  const certif = estCertification(b)
  const quoi = certif ? 'CERTIFICATION' : 'FORMATION'

  // La phase « structure » a dit ce que le document contient. Une
  // partie ecartee ne doit pas reapparaitre ici : composer puis laisser
  // retirer page a page reviendrait a ignorer ce choix.
  const retenue = id => partieRetenue(b.parties, id)

  if (retenue('couverture')) {
    // La couverture du modele : mention centree, intitule, puis periode
    // et lieu sur deux lignes, le tout au centre de la diapositive.
    pages.push({
      cle: 'couverture', titre: 'Page de garde', type: 'couverture',
      mention: `COMPTE RENDU DE ${quoi}`,
      titrePage: titreDeCouverture(b.codeFormation, b.intitule).toUpperCase(),
      // Le titre de couverture assemble ces deux champs ; ils restent
      // separes a la saisie, comme a l'etape 1.
      code: b.codeFormation || '',
      intitule: b.intitule || '',
      // Le code est passe dans le titre : le sous-titre est libre.
      sousTitre: '',
      periode,
      lieu: b.lieu || '',
    })
  }

  // L'ordre du modele : la photo de groupe et les stagiaires (section 1)
  // precedent les objectifs (section 2).
  if (retenue('participants')) {
    pages.push({
      cle: 'participants', titre: 'Stagiaires', type: 'tableau',
      titrePage: 'LES PARTICIPANTS',
      rubrique: 'participants',
      colonnes: ['Nom et prénom', 'Pays', 'Fonction'],
      lignes: participants.map(p => [`${p.prenom} ${p.nom}`, p.pays, p.fonction]),
    })
  }

  if (retenue('objectifs')) {
    pages.push({
      cle: 'objectifs', titre: 'Objectifs', type: 'texte',
      titrePage: `OBJECTIFS DE LA ${quoi}`,
      rubrique: 'objectifs',
      blocs: [{
        cle: 'objectifs',
        titre: `À l’issue de la ${quoi.toLowerCase()}`,
        texte: b.textes?.objectifs || '',
      }],
    })
  }

  const jours = session ? nombreDeJours(session) : 0
  if (retenue('deroule')) {
    for (let i = 1; i <= Math.max(jours, 1); i++) {
      pages.push({
        cle: `jour-${i}`, titre: `Jour ${i}`, type: 'photos',
        titrePage: `${i}ᵉ JOUR DE ${quoi}`,
        rubrique: `jour-${i}`,
        sousTitre: '',
      })
    }
  }

  if (retenue('resultats')) {
    // Le modele consacre deux diapositives distinctes aux resultats :
    // la 17 pour la progression et l'acquisition, la 19 pour les taux
    // de satisfaction. On compose donc deux pages, pas une.
    // Les présents seuls, comme le rapport : un absent n'a rien évalué.
    const reponsesPresents = satisfactionPresents(b)
    const sat = syntheseSatisfaction(reponsesPresents)
    // Les deux tableaux de la diapositive 17, lignes comprises : ils
    // se lisent mieux ainsi que sous forme de compteurs isoles.
    const pc = v => (v == null ? '—' : `${Math.round(v)} %`)
    if (!certif) pages.push({
      cle: 'resultats', titre: 'Résultats', type: 'chiffres',
      titrePage: 'RÉSULTAT GLOBAL DE LA SESSION',
      tableaux: [
        {
          titre: 'Taux de progression',
          lignes: [
            { libelle: 'Test théorique d’entrée', valeur: pc(s.entree) },
            { libelle: 'Test théorique de sortie', valeur: pc(s.sortieTheorique) },
            {
              libelle: 'Taux de progression des stagiaires',
              valeur: s.progression == null ? '—'
                : `${s.progression > 0 ? '+' : ''}${Math.round(s.progression)} %`,
              total: true,
            },
          ],
        },
        {
          titre: 'Acquisition des compétences',
          lignes: [
            { libelle: 'Test théorique durant la formation', valeur: pc(s.sortieTheorique) },
            { libelle: 'Test pratique durant la formation', valeur: pc(s.sortiePratique) },
            {
              libelle: 'Taux d’acquisition des compétences',
              valeur: pc(s.scoreFinal), total: true,
            },
          ],
        },
      ],
    })
    // La satisfaction ne se saisit pas : elle sort des questionnaires
    // de l'etape 2 et la diapositive n'a aucune zone libre.
    const critere = (criteres, titre, total, valeur) => ({
      titre,
      lignes: [
        ...detailParCritere(reponsesPresents, criteres).map(c => ({
          libelle: c.libelle,
          valeur: c.moyenne == null ? '—' : `${Math.round(c.moyenne)} %`,
        })),
        { libelle: total, valeur: afficherTaux(valeur), total: true },
      ],
    })
    // Sans note sur la formation ni sur l'accueil, la page n'a rien à
    // montrer : ni tableau, ni anneau. Avec une seule des deux, seul le
    // tableau (et l'anneau) de celle-ci reste, comme dans le rapport.
    const tableauxSatisfaction = [
      sat.formation != null && critere(CRITERES_FORMATION, 'Qualité de la formation',
        'Qualité de la formation', sat.formation),
      sat.accueil != null && critere(CRITERES_ACCUEIL, 'Qualité de l’accueil',
        'Qualité de l’accueil', sat.accueil),
    ].filter(Boolean)
    if (tableauxSatisfaction.length) pages.push({
      cle: 'satisfaction', titre: 'Satisfaction', type: 'chiffres',
      titrePage: 'RÉSULTAT GLOBAL DE LA SESSION',
      sansCommentaires: true,
      tableaux: tableauxSatisfaction,
    })
  }

  if (retenue('bilan')) {
    pages.push({
      cle: 'bilan', titre: 'Bilan', type: 'texte',
      titrePage: `BILAN DE LA ${quoi}`,
      rubrique: 'bilan',
      blocs: rubriquesBilan(b),
    })
  }

  if (retenue('fiches')) {
    const pourcent = v => (v == null ? '—' : `${Math.round(v)} %`)
    const critere = (reponses, criteres, titre, total, valeur) => ({
      titre,
      lignes: [
        // Sur la fiche, on reprend l'intitule exact du classeur de la
        // diapositive 27 : c'est ce que le lecteur compare.
        ...detailParCritere(reponses, criteres).map(cr => ({
          libelle: cr.modele || cr.libelle,
          valeur: cr.moyenne == null ? '—' : `${Math.round(cr.moyenne)} %`,
        })),
        { libelle: total, valeur: afficherTaux(valeur), total: true },
      ],
    })
    if (certif) participants.forEach(p => pages.push(ficheCertification(b, p)))
    else participants.forEach(p => {
      const c = calculer(p, baremesDe(b), seuilDe(b))
      // Les reponses du seul stagiaire : la fiche est la sienne.
      const siennes = b.satisfaction?.[p.id] ? { [p.id]: b.satisfaction[p.id] } : {}
      const satPropre = syntheseSatisfaction(siennes)
      pages.push({
        cle: `fiche-${p.id}`, titre: `${p.prenom} ${p.nom}`, type: 'texte',
        // La fiche de formation accepte une photo du stagiaire.
        participant: p, calcul: c, photo: true,
        titrePage: `RÉSULTAT INDIVIDUEL — ${p.prenom} ${p.nom}`.toUpperCase(),
        sousTitre: `${incompleteSaisie(c) ? 'Évaluation incomplète'
          : `Score final ${afficher(c.scoreFinal)}`} · progression `
          + afficherProgression(c.progression),
        blocs: [{
          cle: 'appreciation',
          titre: 'Appréciation de la formation et de l’accueil',
          texte: p.appreciation || '',
        }],
        tableaux: [
          // Une note absente n'a ni tableau ni anneau dans le rapport :
          // l'écran non plus.
          ...(satPropre.formation != null ? [critere(siennes, CRITERES_FORMATION,
            'Qualité de la formation', 'Qualité de la formation', satPropre.formation)] : []),
          ...(satPropre.accueil != null ? [critere(siennes, CRITERES_ACCUEIL,
            'Qualité de l’accueil', 'Qualité de l’accueil', satPropre.accueil)] : []),
          {
            titre: 'Acquisition des compétences',
            lignes: [
              { libelle: 'Test théorique durant la formation', valeur: pourcent(c.sortieTheorique) },
              { libelle: 'Test pratique durant la formation', valeur: pourcent(c.sortiePratique) },
              {
                libelle: 'Niveau d’acquisition des compétences',
                valeur: incompleteSaisie(c) ? 'Évaluation incomplète' : pourcent(c.scoreFinal),
                total: true,
              },
            ],
          },
          {
            titre: 'Taux de progression',
            lignes: [
              { libelle: 'Test théorique d’entrée', valeur: pourcent(c.entree) },
              { libelle: 'Test théorique de sortie', valeur: pourcent(c.sortieTheorique) },
              {
                libelle: 'Taux de progression',
                valeur: c.progression == null ? '—'
                  : `${c.progression > 0 ? '+' : ''}${Math.round(c.progression)} %`,
                total: true,
              },
            ],
          },
        ],
      })
    })
  }

  if (retenue('cloture')) {
    pages.push({
      cle: 'cloture', titre: 'Dernière page', type: 'couverture',
      mention: 'MERCI DE VOTRE ATTENTION',
      titrePage: '',
      sousTitre: '',
      periode: '',
      lieu: '',
    })
  }

  return pages
}

/**
 * Apres un compte rendu termine : garder, pour les prochains, le nom, la
 * fonction ou le portrait qui y ont change ? On propose sans decider a la
 * place du formateur ; il peut retenir sa reponse et ne plus etre sollicite.
 */
function PropositionFormateur({ formateur, session }) {
  // Calcule une fois : une fois enregistre, la proposition ne revient pas.
  const [diff] = useState(() => nouveautes(formateur, session))
  const [coches, setCoches] = useState({})
  const [fait, setFait] = useState(false)

  const champs = [
    diff.nom && { cle: 'nom', libelle: `Nom : ${diff.nom}` },
    diff.fonction && { cle: 'fonction', libelle: `Fonction : ${diff.fonction}` },
    diff.portrait && { cle: 'portrait', libelle: 'Portrait' },
  ].filter(Boolean)
  if (!champs.length) return null

  if (fait) {
    return (
      <p className="cr-proposition-reponse" role="status">
        Enregistré. Vos prochains comptes rendus seront préremplis.
      </p>
    )
  }

  const choisis = champs.filter(c => coches[c.cle])
  function enregistrer() {
    retenir(Object.fromEntries(choisis.map(c => [c.cle, diff[c.cle]])))
    setFait(true)
  }

  return (
    <section className="cr-proposition cr-section-claire" aria-labelledby="cr-proposition-titre">
      <h3 id="cr-proposition-titre" className="cr-proposition-titre">
        Préremplir vos prochains comptes rendus
      </h3>
      <p className="cr-proposition-aide">Cochez ce que vous voulez retrouver, puis enregistrez.</p>
      <ul className="cr-proposition-liste">
        {champs.map(c => (
          <li key={c.cle}>
            <label className="cr-proposition-choix">
              <input type="checkbox" checked={!!coches[c.cle]}
                onChange={e => setCoches(v => ({ ...v, [c.cle]: e.target.checked }))} />
              {c.cle === 'portrait' && (
                <img className="cr-proposition-portrait" src={srcPhoto(diff.portrait)} alt=""
                  onError={relancerPhoto} />
              )}
              <span>{c.libelle}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="cr-actions cr-proposition-actions">
        <button type="button" className="cr-btn cr-btn--primary" disabled={!choisis.length}
          onClick={enregistrer}>
          Enregistrer
        </button>
      </div>
    </section>
  )
}
