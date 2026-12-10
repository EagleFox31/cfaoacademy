import { useRef, useState } from 'react'
import { exporterEvaluation } from '../utils/exportEvaluation'
import { exporterResultats } from '../utils/exportResultats'
import { lireEvaluation, lireResultats, appliquerEvaluation } from '../utils/importEvaluation'
import { estCertification } from '../utils/certification'
import {
  exporterCertification, lireCertification, appliquerCertification,
} from '../utils/classeurCertification'

/** Le brouillon sans notes ni avis : les noms seuls, pour un modele
 *  a remplir. */
function vierge(b) {
  return {
    ...b,
    satisfaction: {},
    participants: (b.participants || []).map(p => ({
      ...p, entreeBrut: '', sortieTheoBrut: '', sortiePratBrut: '', notesModules: {}, elearning: {},
    })),
  }
}

/** La confirmation par defaut (l'assistant) : la boite du navigateur. */
export const confirmerNatif = ({ titre, texte }) => Promise.resolve(window.confirm(titre ? `${titre}

${texte}` : texte))

/**
 * Les classeurs Excel de l'etape 4 : export (resultats, evaluation, ou
 * leurs modeles vierges) et reprise d'un classeur rempli. Partage par
 * l'assistant (`PhaseResultats`) et la page « Les notes des tests ».
 * `confirmer({ titre, texte, action })` rend une promesse de booleen : la
 * page du module y branche sa fenetre `Confirmer`. Renvoie `{ menuClasseurs,
 * exportEnCours, fichierImport, importer, importInfo, setImportInfo }`.
 */
export default function useClasseursEvaluation({ brouillon, maj, session, onEnregistrer, confirmer = confirmerNatif }) {
  const certif = estCertification(brouillon)
  // En certification, deux classeurs, comme dans les dossiers G3 : les
  // resultats (notes et e-learning) et l'evaluation post-certification
  // (les avis). On enregistre l'un, l'autre ou les deux ; vierges, ce
  // sont les modeles a remplir a la main puis a reprendre ici.
  const [exportEnCours, setExportEnCours] = useState(false)
  async function exporter({ resultats = false, evaluation = false, modele = false }) {
    // Ce qui est a l'ecran part au classeur : on enregistre d'abord.
    onEnregistrer?.()
    setExportEnCours(true)
    const b = modele ? vierge(brouillon) : brouillon
    try {
      if (resultats) {
        await (certif ? exporterCertification : exporterResultats)(b, session, { modele })
      }
      if (evaluation) await exporterEvaluation(b, session, { modele })
    } finally {
      setExportEnCours(false)
    }
  }
  const menuClasseurs = modele => (certif
    ? [
      { libelle: modele ? 'Modèle des résultats' : 'Résultats',
        detail: modele ? 'Notes des modules et e-learning, à remplir' : 'Notes, e-learning et fiche de chaque candidat',
        action: () => exporter({ resultats: true, modele }) },
      { libelle: modele ? 'Modèle d’évaluation' : 'Évaluation',
        detail: modele ? 'Avis des stagiaires, à remplir' : 'Avis des stagiaires sur la formation',
        action: () => exporter({ evaluation: true, modele }) },
      { libelle: modele ? 'Les deux modèles' : 'Tout télécharger',
        detail: 'Résultats et évaluation, en deux fichiers',
        action: () => exporter({ resultats: true, evaluation: true, modele }) },
    ]
    : [
      { libelle: modele ? 'Modèle des résultats' : 'Résultats',
        detail: modele ? 'Notes des tests, à remplir' : 'Notes des tests, pourcentages et progression',
        action: () => exporter({ resultats: true, modele }) },
      { libelle: modele ? 'Modèle d’évaluation' : 'Évaluation',
        detail: modele ? 'Notes des tests et avis des stagiaires, à remplir'
          : 'Notes des tests et avis des stagiaires',
        action: () => exporter({ evaluation: true, modele }) },
      { libelle: modele ? 'Les deux modèles' : 'Tout télécharger',
        detail: 'Résultats et évaluation, en deux fichiers',
        action: () => exporter({ resultats: true, evaluation: true, modele }) },
    ])

  // L'import relit un classeur d'evaluation du meme modele — celui de
  // l'export, ou celui d'un formateur — et en reprend notes et
  // satisfaction. Il demande confirmation avant d'ecraser une note.
  const fichierImport = useRef(null)
  const [importInfo, setImportInfo] = useState(null)
  async function importer(fichier) {
    if (!fichier) return
    // En certification, le classeur des resultats ou celui de
    // l'evaluation post-certification : on reconnait le second a sa
    // feuille « Données Stagiaires ».
    let lus
    try {
      ;({ stagiaires: lus } = await lireEvaluation(fichier))
    } catch (e) {
      if (certif) return importerCertification(fichier)
      // Hors certification : le classeur « Résultats » des formateurs.
      try {
        ;({ stagiaires: lus } = await lireResultats(fichier))
      } catch {
        setImportInfo({ ok: false, texte: `Classeur non reconnu : ${e.message}` })
        return
      }
    }
    try {
      const r = appliquerEvaluation(brouillon, lus)
      if (r.remplaces && !await confirmer({
        titre: 'Remplacer des notes ?', action: 'Remplacer',
        texte: `Le classeur remplace des notes déjà saisies pour ${r.remplaces} stagiaire`
          + `${r.remplaces > 1 ? 's' : ''}. Continuer ?`,
      })) return
      maj({ participants: r.participants, satisfaction: r.satisfaction })
      onEnregistrer?.()
      setImportInfo({
        ok: true,
        texte: `${certif ? 'Avis de ' : ''}${lus.length} stagiaire${lus.length > 1 ? 's' : ''} repris du classeur`
          + (r.ajoutes ? ` (${r.ajoutes} ajouté${r.ajoutes > 1 ? 's' : ''} à la liste)` : ''),
      })
    } catch (e) {
      setImportInfo({ ok: false, texte: `Classeur non reconnu : ${e.message}` })
    }
  }

  async function importerCertification(fichier) {
    try {
      const lu = await lireCertification(fichier)
      const r = appliquerCertification(brouillon, lu)
      if (r.remplaces && !await confirmer({
        titre: 'Remplacer des notes ?', action: 'Remplacer',
        texte: `Le classeur remplace des notes déjà saisies pour ${r.remplaces} candidat`
          + `${r.remplaces > 1 ? 's' : ''}. Continuer ?`,
      })) return
      maj({ modules: r.modules, participants: r.participants })
      onEnregistrer?.()
      setImportInfo({
        ok: true,
        texte: `${lu.candidats.length} candidat${lu.candidats.length > 1 ? 's' : ''} et `
          + `${lu.modules.length} modules repris du classeur`
          + (r.ajoutes ? ` (${r.ajoutes} ajouté${r.ajoutes > 1 ? 's' : ''} à la liste)` : ''),
      })
    } catch (e) {
      setImportInfo({ ok: false, texte: `Classeur non reconnu : ${e.message}` })
    }
  }

  return { menuClasseurs, exportEnCours, fichierImport, importer, importInfo, setImportInfo }
}
