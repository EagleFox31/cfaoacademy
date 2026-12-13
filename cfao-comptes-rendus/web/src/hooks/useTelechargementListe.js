import { useCallback, useEffect, useRef, useState } from 'react'
import { versRapport } from '../utils/adressesModule'
import { signalerErreur } from '../utils/journalErreurs'
import { exporterEvaluation } from '../utils/exportEvaluation'
import { corpsAvecClasseur, rapportProduit, telecharger as enregistrer } from '../utils/productionRapport'
import { preparerDepuisLaListe } from '../utils/telechargementListe'

/**
 * Le telechargement d'un compte rendu termine depuis la liste (R5d, P1 = a) :
 * le PowerPoint se prepare sur place, ligne par ligne (`enCours`, les codes
 * des lignes en preparation). Quand seule la page « Le rapport » peut le
 * produire, on y va, elle lance le telechargement (repli). Quitter la liste
 * ignore le resultat des preparations en cours (ni fichier, ni etat).
 */
const QUEL = {
  rapport: { de: 'du PowerPoint', le: 'Le PowerPoint' },
  excel: { de: 'de la fiche Excel', le: 'La fiche Excel' },
  tout: { de: 'du .zip', le: 'Le .zip' },
}

export default function useTelechargementListe({ sessions, naviguer, depuis }) {
  const [enCours, setEnCours] = useState(() => new Set())
  const [annonce, setAnnonce] = useState('')
  const [echec, setEchec] = useState(null)
  const monte = useRef(true)
  useEffect(() => { monte.current = true; return () => { monte.current = false } }, [])
  const courants = useRef(new Set())

  const finir = id => {
    courants.current.delete(id)
    setEnCours(s => { const n = new Set(s); n.delete(id); return n })
  }

  const telecharger = useCallback(async (l, quoi = 'rapport') => {
    if (courants.current.has(l.id)) return
    courants.current.add(l.id)
    setEnCours(s => new Set(s).add(l.id))
    setEchec(null)
    const quel = QUEL[quoi] || QUEL.rapport
    setAnnonce(`Préparation ${quel.de} de ${l.code}…`)
    let prepare = null
    try {
      prepare = await preparerDepuisLaListe(l.id, sessions)
      if (!monte.current) return
      if (quoi === 'excel' && prepare.session) {
        await exporterEvaluation(prepare.brouillon, prepare.session)
      } else if (prepare.repli) {
        finir(l.id)
        naviguer(versRapport(l.id, null, { telecharger: quoi }), { state: { depuis } })
        return
      } else {
        const envoi = quoi === 'tout'
          ? await corpsAvecClasseur(prepare.corps, prepare.nom, prepare.brouillon, prepare.session)
          : prepare.corps
        const url = await rapportProduit(envoi, prepare.nom)
        if (!monte.current) return
        enregistrer(url)
      }
      if (!monte.current) return
      setAnnonce(`${quel.le} de ${l.code} part dans vos téléchargements.`)
    } catch (e) {
      console.error('Rapport non produit :', e)
      signalerErreur('rapport depuis la liste', e, { diapos: prepare?.corps?.pages?.map(p => p.diapo) })
      if (!monte.current) return
      setEchec({ id: l.id, code: l.code, quoi })
      setAnnonce('')
    }
    finir(l.id)
  }, [sessions, naviguer, depuis])

  return { enCours, annonce, echec, telecharger }
}
