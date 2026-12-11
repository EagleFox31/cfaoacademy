import { useMemo, useState } from 'react'
import { entreeMoteur } from '../utils/pagesRapport'
import { proposerTexte } from '../utils/redaction'
import { chiffresSession, constatsParDefaut, donneesSession, paragrapheBilan, redigerRemarque, rubriquesBilan }
  from '../utils/remarquesSession'
import { empreinte, etatTexte } from '../utils/empreintes'
import { estCertification } from '../utils/certification'
import { donneesCertification } from '../utils/remarquesCertification'

/**
 * La redaction assistee des textes du rapport (remarques, bilan,
 * appreciations), partagee par l'assistant et la page « Le rapport ».
 * Chaque proposition garde le texte qu'elle remplace, pour que « Annuler »
 * le rende. `maj` recoit un patch du compte rendu (ou du brouillon local
 * d'un formulaire sur place).
 */
export default function useRedactionRapport(brouillon, maj, session) {
  const [redigeant, setRedigeant] = useState(null)
  const [avant, setAvant] = useState({})
  const [panne, setPanne] = useState(false)

  // Chaque ecriture part de l'etat courant (`maj` recoit une fonction) :
  // une reponse du moteur arrive apres une attente, pendant laquelle le
  // formateur a pu modifier un autre texte.
  function majTexte(cle, valeur) {
    maj(v => ({ textes: { ...(v.textes || {}), [cle]: valeur } }))
  }

  // Le texte que le moteur vient d'ecrire, avec l'empreinte de ses chiffres.
  // `nouveaux` recoit les textes courants (repli d'une rubrique sans reponse) ;
  // l'empreinte reste celle des chiffres envoyes au moteur (`brouillon`).
  function noterRediges(nouveaux) {
    maj(v => {
      const textes = v.textes || {}
      const ecrits = nouveaux(textes)
      return {
        textes: { ...textes, ...ecrits },
        empreintes: {
          ...(v.empreintes || {}),
          ...Object.fromEntries(Object.entries(ecrits).map(([k, texte]) => [k, {
            texte, chiffres: empreinte(entreeMoteur(brouillon, session, k)),
          }])),
        },
      }
    })
  }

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
    const nouveaux = courants => (type === 'bilan'
      ? Object.fromEntries(cles.map(k => [k, sortie[k.slice('bilan.'.length)] ?? courants[k]]))
      : { [cles[0]]: sortie })
    const defauts = {
      ...Object.fromEntries(rubriquesBilan(brouillon).map(r => [`bilan.${r.cle}`, r.texte])),
      'bilan.paragraphe': paragrapheBilan(textes, rubriquesBilan(brouillon)),
    }
    setAvant(a => ({
      ...a,
      ...Object.fromEntries(cles.map(k => [k, textes[k] ?? defauts[k] ?? ''])),
    }))
    noterRediges(nouveaux)
  }

  // Une proposition pour un texte d'une page (l'appreciation d'une fiche).
  async function proposer(page, cle) {
    const k = `${page.cle}.${cle}`
    setRedigeant(k)
    setPanne(false)
    const texte = await proposerTexte(entreeMoteur(brouillon, session, k),
      estCertification(brouillon) ? 'certification' : 'accueil')
    setRedigeant(null)
    if (!texte) { setPanne(true); return }
    const textes = brouillon.textes || {}
    setAvant(a => ({ ...a, [k]: textes[k] ?? '' }))
    noterRediges(() => ({ [k]: texte }))
  }

  // Les textes ecrits sur d'anciennes notes : le formateur est prevenu, et
  // choisit de faire reecrire ou de garder le sien. Un texte jamais
  // retouche l'est aussi le temps de sa reecriture, ou si elle echoue.
  const perimes = useMemo(() => new Set(Object.keys(brouillon.empreintes || {})
    .filter(k => ['perime', 'a-reecrire']
      .includes(etatTexte(brouillon, k, empreinte(entreeMoteur(brouillon, session, k)))))),
  [brouillon, session])

  const redaction = {
    redigeant, panne, avant,
    chiffres: chiffresSession(brouillon),
    defauts: constatsParDefaut(brouillon),
    constat: cle => rediger(
      cle === 'commentaireProgression' ? 'progression' : 'acquisition', [`resultats.${cle}`]),
    bilan: rubrique => rediger('bilan', [`bilan.${rubrique}`], rubrique),
    proposer,
    annuler: cle => {
      majTexte(cle, avant[cle])
      setAvant(a => { const suite = { ...a }; delete suite[cle]; return suite })
    },
    perime: cle => perimes.has(cle),
    // Garder son texte : l'empreinte suit les chiffres actuels, le texte
    // reste « retouche » et ne sera pas reecrit d'office.
    garder: cle => maj(v => ({
      empreintes: {
        ...(v.empreintes || {}),
        [cle]: { ...v.empreintes?.[cle], chiffres: empreinte(entreeMoteur(v, session, cle)) },
      },
    })),
  }

  return { redaction, majTexte }
}
