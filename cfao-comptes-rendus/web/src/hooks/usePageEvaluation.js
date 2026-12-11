import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import useEnHautDePage from './useEnHautDePage'
import useFocusDeRepli from './useFocusDeRepli'
import useCompteRendu from './useCompteRendu'
import useEtapesCompteRendu from './useEtapesCompteRendu'
import useJoursAppel from './useJoursAppel'
import { useHauteurSurRacine } from '../components/cr/CadreModule'
import { avecEtape } from '../utils/etapesCompteRendu'
import { usePhotosDuBrouillon } from '../utils/photosService'
import { dateModification } from '../utils/listeComptesRendus'
import { LISTE, versEtape } from '../utils/adressesModule'
import { etapeAReprendre } from '../utils/statutEtapes'
import { compteRenduTermine } from '../utils/pagesRapport'

const heure = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

/**
 * Le socle des pages d'etape hors assistant (« Les notes des tests »,
 * « L'avis des stagiaires », « Le rapport ») : compte rendu ouvert, etapes,
 * fil, en-tete et focus.
 * `libelle` : le nom de la page ; `chemin` : la fin de son adresse (`notes`,
 * `avis`, `rapport`) ; `etape` : l'etape de la page (4 par defaut, 5 pour
 * « Le rapport »).
 * `ailleurs` : ou aller quand l'etape de la page n'est pas encore disponible
 * (l'etape a reprendre, ou la page du compte rendu si c'est deja celle-la :
 * pas de boucle), null sinon. `termine` : date de fin posee et aucune page a
 * remplir — la meme regle que les listes ; `statut` en decoule.
 * `photos` : les photos du brouillon (`usePhotosDuBrouillon`).
 */
export default function usePageEvaluation(libelle, chemin, etape = 4) {
  const { id } = useParams()
  const { user } = useAuth()
  const lieu = useLocation()
  const cr = useCompteRendu({ sessionDemandee: id, user, etapeDemandee: etape })
  const { brouillon: b, session, synthese, ouvert, lectureSeule, setPhase, enregistreA } = cr
  const photos = usePhotosDuBrouillon(b, cr.maj)
  const [saisieA, setSaisieA] = useState(null)
  const maj = patch => { setSaisieA(t => t || new Date()); cr.maj(patch) }
  const joursAppel = useJoursAppel(b)

  // Arrivee par « Étape suivante » du dernier jour : l'etape 4 est atteinte.
  const arrivee = lieu.state?.atteinte
  const atteinte = Math.max(cr.phase, lectureSeule || !Number.isInteger(arrivee) ? 0 : Math.min(arrivee, 3))
  const parcouru = useMemo(() => avecEtape(b, atteinte), [b, atteinte])
  const { etapes, commence } = useEtapesCompteRendu(parcouru, session, synthese, joursAppel)
  useEffect(() => {
    if (ouvert && atteinte > cr.phase) setPhase(p => Math.max(p, atteinte))
  }, [ouvert, atteinte, cr.phase])

  const pret = ouvert && cr.sessionChargee
  const code = !ouvert ? 'Compte rendu'
    : session?.codeSession || b.codeSession || session?.codeFormation || b.codeFormation
      || (b.manuel ? 'Saisie libre' : id)
  const titre = session?.moduleFormation || b.intitule || 'Compte rendu'
  useEnHautDePage(ouvert ? `${code} · ${libelle}` : libelle)

  const termine = useMemo(() => compteRenduTermine(b, session), [b, session])
  const statut = termine ? 'termine' : commence ? 'en_cours' : 'a_rediger'
  const pageCr = `/compte-rendu/${encodeURIComponent(id)}`
  const depuis = { chemin: `${pageCr}/${chemin}`, libelle }
  const fil = [
    { libelle: 'Tous les comptes rendus', vers: LISTE },
    { libelle: code, vers: pageCr },
    { libelle },
  ]

  const h1 = useRef(null)
  const entete = useHauteurSurRacine('--crp-entete-h')
  useEffect(() => { if (pret) h1.current?.focus() }, [pret, chemin])
  useFocusDeRepli(h1)

  const enregistre = enregistreA ? `Enregistré à ${heure(enregistreA)}`
    : commence ? `Enregistré le ${dateModification(b.modifieLe)}` : ''
  const reprise = etapeAReprendre(etapes) + 1
  const ailleurs = pret && !etapes[etape - 1].disponible ? (reprise === etape ? pageCr : versEtape(id, reprise)) : null

  return {
    id, cr, b, maj, saisieA, lieu, pret, code, titre, termine, statut, etapes, pageCr, depuis, fil, h1, entete, enregistre, ailleurs, photos,
  }
}
