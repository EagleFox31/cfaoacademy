import { partieRetenue } from '../data/mock_sessions_formateur'
import { calculer, afficher, afficherProgression, seuilDe, baremesDe } from './baremeCfao'
import { periodeLongue, nombreDeJours, titreDeCouverture } from './compteRendu'
import { syntheseSatisfaction, satisfactionStagiaire, afficherTaux, detailParCritere,
  CRITERES_FORMATION, CRITERES_ACCUEIL, reponsesRetenues } from './satisfactionCfao'
import { objectifsInitiaux } from './etapeObjectifs'
import { participantPourMoteur } from './redaction'
import { satisfactionPresents, donneesSession, formeBilan, paragrapheBilan, rubriquesBilan } from './remarquesSession'
import { formateurInitial } from './formateurParDefaut'
import { estCertification, calculerCertification, libelleModule } from './certification'
import { candidatPourMoteur, donneesCertification, statutElearning } from './remarquesCertification'
import { blocsDuJour } from './journees'

/**
 * Les pages du rapport (etape 5) : leur composition depuis le brouillon,
 * ce qui manque a chacune et leur regroupement en sections. Partage par
 * la page « Le rapport » et l'assistant, pour que les deux comptent et
 * produisent exactement les memes pages.
 */
/**
 * Ce que le moteur recoit pour ecrire le texte `cle` — et dont l'empreinte
 * dit si le texte suit encore les notes. Les constats de resultats ne
 * dependent que des chiffres, pas des journees ni de l'intitule.
 */
export function entreeMoteur(b, session, cle) {
  const certif = estCertification(b)
  const fiche = /^fiche-(.+)\.appreciation$/.exec(cle)
  if (fiche) {
    const p = (b.participants || []).find(x => String(x.id) === fiche[1])
    if (!p) return null
    if (certif) return candidatPourMoteur(p, b)
    const propre = satisfactionStagiaire(reponsesRetenues(b)[p.id] || {})
    return participantPourMoteur(p, calculer(p, baremesDe(b), seuilDe(b)), propre?.formation, propre?.accueil, seuilDe(b))
  }
  const d = certif ? donneesCertification(b, session) : donneesSession(b, session)
  if (!cle.startsWith('resultats.')) return d
  const { effectif, reussis, entree, sortie, progression, taux, theorie, pratique, participants } = d
  return { effectif, reussis, entree, sortie, progression, taux, theorie, pratique, participants }
}

/** Le formateur de la session, prerempli et modifiable — tel qu'il a
 *  choisi de se presenter, s'il l'a retenu apres un compte rendu.
 *
 *  La session n'en designe qu'un ; une formation peut en compter
 *  plusieurs, que le formateur ajoute lui-meme. On part donc de celui
 *  qui est connu plutot que d'une ligne vide.
 */

export function formateursInitiaux(session) {
  return [formateurInitial(session)]
}

// Les etapes 2 et 3 du parcours ne montrent que leurs pages. La partie
// est forcee a la saisie : decochee dans le rapport, elle se remplit
// quand meme, et l'ecran le dit.
export const SOUS_ENSEMBLES = {
  objectifs: { partie: 'objectifs', garde: p => p.cle === 'objectifs' },
  journees: { partie: 'deroule', garde: p => /^jour-\d+$/.test(p.cle) },
}

/**
 * Le moteur a-t-il de quoi rediger ?
 *
 * Il n'invente rien : chaque champ absent retire simplement le
 * mouvement de phrase qui en depend. Sans note, il ne resterait qu'une
 * formule d'accueil, et la proposition serait plus pauvre qu'une
 * saisie. On exige donc le score final et la progression.
 */
/** Une seule epreuve de sortie saisie : « evaluation incomplete » (D7). */
export function incompleteSaisie(c) {
  return !!c?.incomplet && (c.sortieTheorique != null || c.sortiePratique != null)
}

export function chiffresSuffisants(calcul) {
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
export function manquesDe(page, b, session) {
  const cle = page?.cle || ''
  const t = b.textes || {}
  const rempli = v => String(v ?? '').trim() !== ''
  const manques = []
  const exiger = (ok, quoi) => { if (!ok) manques.push(quoi) }

  if (cle === 'couverture') {
    const champ = (k, defaut) => t[`couverture.${k}`] ?? defaut
    exiger(rempli(champ('code', page.code)) || rempli(champ('intitule', page.intitule)), 'le titre')
    exiger(rempli(champ('periode', page.periode)), 'les dates')
    exiger(rempli(champ('lieu', page.lieu)), 'le lieu')
  } else if (cle === 'objectifs') {
    const objectifs = b.objectifs ?? objectifsInitiaux(b) ?? []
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
    blocsDuJour(b, cle.slice(5)).forEach(x => exiger(x.fait, x.libelle))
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
 * Un compte rendu est termine quand sa date de fin est posee et qu'aucune
 * page n'est a remplir : la meme regle pour les listes, la page du compte
 * rendu et chaque page d'etape (DECISIONS 30/11).
 */
export const compteRenduTermine = (b, session) => !!b?.termineLe && pagesARemplir(b, session) === 0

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
export function etatPage(page, b, session) {
  return manquesDe(page, b, session).length ? 'afaire' : 'fait'
}

/** Ce que le formateur doit faire sur une page, en une phrase. */
export function consigneDe(page) {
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
export function jalonner(pages) {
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

/**
 * La fiche d'un candidat de certification (diapositive 26).
 *
 * Elle montre ce que la diapositive posera : les notes de chaque module,
 * l'e-learning et le resultat final. Seule l'appreciation s'ecrit ici ;
 * le reste vient de l'etape 2.
 */
export function ficheCertification(b, p) {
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
export function composerPages(b, session, s) {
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
      const retenues = reponsesRetenues(b)
      const siennes = retenues[p.id] ? { [p.id]: retenues[p.id] } : {}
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
