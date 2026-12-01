import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import useEnHautDePage from '../hooks/useEnHautDePage'
import useSiteEffects from '../hooks/useSiteEffects'
import useSessionsFormateur from '../hooks/useSessionsFormateur'
import CarteCompteRendu, {
  BadgeCompteRendu, carteDeBrouillon, carteDeSession,
} from '../components/compte-rendu/CarteCompteRendu'
import ListeVide from '../components/compte-rendu/ListeVide'
import FiltresComptesRendus from '../components/compte-rendu/FiltresComptesRendus'
import { brouillonsEnregistres, oublier, synchroniser } from '../utils/brouillonsCompteRendu'
import { aDocumenter } from '../utils/planningFormateur.js'
import {
  FILTRES_CR_VIDES, filtrerComptesRendus, formateursDesComptesRendus, sessionCommeCompteRendu,
} from '../utils/filtresComptesRendus'
import { lecteurSeulement, peutRediger } from '../utils/roles'
import '../styles/compte-rendu.css'

/**
 * Les comptes rendus commences, avant d'en reprendre un.
 *
 * L'accueil n'y mene plus que par une carte : une carte par brouillon
 * noyait les entrees du module des qu'il y en avait trois ou quatre.
 * Ici chaque saisie se presente comme une session du planning — code,
 * intitule, periode, effectif — avec ce qui distingue un brouillon :
 * l'etape atteinte, les notes deja saisies, la derniere modification.
 * Un clic la reprend ; la corbeille la supprime, apres confirmation.
 *
 * Avec `aDocumenterAussi` (carte « Comptes rendus a documenter » de
 * l'accueil), la page liste aussi ce qui reste a commencer : les sessions
 * de formation passees qui n'ont encore aucun compte rendu, dans le meme
 * groupe, sous un seul titre.
 */
export default function TrainerReportsEnCours({ aDocumenterAussi = false }) {
  useEnHautDePage(aDocumenterAussi ? 'Comptes rendus à rédiger' : 'Comptes rendus en cours')
  useSiteEffects()
  const naviguer = useNavigate()
  const { user } = useAuth()
  const { sessions } = useSessionsFormateur(user)
  const [tous, setTous] = useState(() => brouillonsEnregistres())
  useEffect(() => {
    let actif = true
    synchroniser().then(liste => { if (actif && liste) setTous(liste) })
    return () => { actif = false }
  }, [])
  const lecteur = lecteurSeulement(user)
  // Le lecteur ne commence pas de compte rendu : les sessions qui n'en ont
  // pas encore ne lui sont pas proposees.
  const avecACommencer = aDocumenterAussi && peutRediger(user)
  const [filtres, setFiltres] = useState(FILTRES_CR_VIDES)
  const { aContinuer: enCours, aCommencer: sessionsSansCompteRendu } = aDocumenter(sessions, tous)
  // Les sessions sans compte rendu passent par les memes filtres que les brouillons.
  const commeBrouillon = sessionCommeCompteRendu
  const brouillons = filtrerComptesRendus(enCours, filtres)
  const aCommencer = sessionsSansCompteRendu
    .filter(s => filtrerComptesRendus([commeBrouillon(s)], filtres).length)
  const formateurs = formateursDesComptesRendus([
    ...enCours, ...(avecACommencer ? sessionsSansCompteRendu.map(commeBrouillon) : []),
  ])
  const avantFiltres = enCours.length + (avecACommencer ? sessionsSansCompteRendu.length : 0)
  // Un seul groupe : les saisies commencees d'abord, puis les sessions de
  // formation passees sans compte rendu ; le badge de chaque carte les distingue.
  const total = brouillons.length + (avecACommencer ? aCommencer.length : 0)
  const indication = aDocumenterAussi
    ? (total
      ? 'Les comptes rendus en cours, puis les sessions de formation passées qui attendent encore le leur.'
      : 'Tous vos comptes rendus sont à jour.')
    : (total
      ? 'Les comptes rendus en cours, du plus récent au plus ancien.'
      : 'Aucun compte rendu en cours.')
  const aucunResultat = total === 0 && avantFiltres > 0
  // Le bouton retour de l'assistant ramene a cette liste.
  const depuis = {
    chemin: useLocation().pathname,
    libelle: aDocumenterAussi ? 'Comptes rendus à rédiger' : 'Comptes rendus en cours',
  }
  const commencer = s => naviguer(`/portail/compte-rendu/nouveau?session=${s.id}`, { state: { depuis } })

  const reprendre = b => naviguer(`/portail/compte-rendu/nouveau?session=${b.id}`, { state: { depuis } })

  // Le motif d'un refus (un collegue modifie ce compte rendu) reste affiche.
  const [refusSuppression, setRefusSuppression] = useState(null)
  async function supprimer(b) {
    const titre = b.session || 'ce compte rendu'
    if (!window.confirm(`Supprimer « ${titre} » ? Les notes, textes et photos déjà `
      + 'saisis seront perdus.')) return
    setRefusSuppression(null)
    const motif = await oublier(b.id)
    if (motif) setRefusSuppression(motif)
    setTous(brouillonsEnregistres())
  }

  return (
    <>
      <main className="portal-page cr-assistant">
        <header className="cr-home-header cr-home-header--slim">
          <div className="container cr-entete-assistant">
            <button type="button" className="cr-retour"
              onClick={() => naviguer('/')}>
              ← Mes comptes rendus
            </button>
            <h1 className="cr-home-title cr-home-title--sm">
              {aDocumenterAussi ? 'Comptes rendus à rédiger' : 'Comptes rendus en cours'}
            </h1>
          </div>
        </header>

        <section className="cr-etape">
          <div className="container" style={{ padding: '12px 32px 20px' }}>
            <div className="cr-panel cr-panel--choix">
              {/* La liste defile ; l'echappee reste au bas. */}
              <div className="cr-groupes">
                <div className="cr-panel-head">
                  <h2 className="cr-panel-title">
                    {aDocumenterAussi ? `À rédiger (${total})` : (lecteur ? 'Consulter un compte rendu' : 'Reprendre un compte rendu')}
                  </h2>
                  <p className="cr-panel-hint">
                    {aucunResultat ? 'Aucun compte rendu ne correspond à ces filtres.' : indication}
                  </p>
                </div>

                {avantFiltres > 0 && (
                  <FiltresComptesRendus filtres={filtres} onChange={setFiltres}
                    formateurs={formateurs} user={user} />
                )}

                {refusSuppression && (
                  <div className="cr-alerte" role="alert">
                    <p className="cr-alerte-texte">{refusSuppression}</p>
                  </div>
                )}
                {total > 0 && (
                  <div className="cr-session-grid">
                    {brouillons.map(b => (
                      <CarteCompteRendu key={b.id} carte={carteDeBrouillon(b)}
                        badge={<BadgeCompteRendu etat="en_cours_redaction" phase={b.phase}
                          consulter={lecteur || !!b.consultation} />}
                        onClick={() => reprendre(b)} onSupprimer={lecteur || b.consultation ? undefined : () => supprimer(b)} />
                    ))}
                    {avecACommencer && aCommencer.map(s => (
                      <CarteCompteRendu key={s.id} carte={carteDeSession(s)}
                        badge={<BadgeCompteRendu etat="a_rediger" />}
                        onClick={() => commencer(s)} />
                    ))}
                  </div>
                )}
                {total === 0 && !aucunResultat && <ListeVide />}
              </div>

              {peutRediger(user) && <div className="cr-echappee">
                <span className="cr-echappee-texte">Un autre compte rendu à rédiger ?</span>
                <button type="button" className="cr-echappee-lien"
                  onClick={() => naviguer('/portail/compte-rendu/nouveau')}>
                  Nouveau compte rendu →
                </button>
              </div>}
            </div>
          </div>
        </section>
      </main>
    </>
  )
}
