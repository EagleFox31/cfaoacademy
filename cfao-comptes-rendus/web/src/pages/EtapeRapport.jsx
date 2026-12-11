import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import usePageEvaluation from '../hooks/usePageEvaluation'
import CadreModule from '../components/cr/CadreModule'
import BadgeStatut from '../components/cr/BadgeStatut'
import AnnonceChargement from '../components/cr/AnnonceChargement'
import CarteContexte from '../components/cr/CarteContexte'
import AlertesCompteRendu from '../components/cr/AlertesCompteRendu'
import AnnonceEnregistrement from '../components/cr/AnnonceEnregistrement'
import ErreurOuverture from '../components/cr/ErreurOuverture'
import Coche from '../components/cr/Coche'
import ApercuReel from '../components/compte-rendu/ApercuReel'
import { versAssistant, versAvis, versEtape } from '../utils/adressesModule'
import { composerPages } from '../utils/pagesRapport'
import { corpsDuRapport, rapportProduit, telecharger } from '../utils/productionRapport'
import { photosTransmises } from '../utils/photosService'
import { nomCompteRendu } from '../utils/exportEvaluation'
import { signalerErreur } from '../utils/journalErreurs'
import {
  etatSection, phraseManques, memoireParPage, pagesDuRapport, partiesAvec, pastilleDe, resumeRapport,
} from '../utils/pageRapport'

const ancre = cle => `crr-${cle}`
// Un apercu se prepare un peu avant que sa carte n'entre a l'ecran ; la
// section marquee au sommaire est celle qui passe au tiers haut de l'ecran.
const MARGE_APERCU = '600px 0px'
const BANDE_SECTION = '-30% 0px -60% 0px'
const TON_PASTILLE = s => (s.retiree || s.nbPages === 0 ? 'x' : !s.aCompleter ? 'ok' : 'w')

/** Le lien « … (étape N) » d'une page : la ou se saisit ce qu'elle montre. */
export function lienEtape(id, cle) {
  if (cle === 'couverture') return { vers: versEtape(id, 1), libelle: 'Modifier titre et dates (étape 1)' }
  if (cle === 'participants') return { vers: versEtape(id, 1), libelle: 'Modifier les stagiaires (étape 1)' }
  if (cle === 'objectifs') return { vers: versEtape(id, 2), libelle: 'Modifier les objectifs (étape 2)' }
  if (cle.startsWith('jour-')) {
    return { vers: versEtape(id, 3, Number(cle.slice(5))), libelle: 'Modifier textes et photos (étape 3)' }
  }
  if (cle === 'resultats' || cle.startsWith('fiche-')) {
    return { vers: versEtape(id, 4), libelle: 'Modifier les notes (étape 4)' }
  }
  if (cle === 'satisfaction') return { vers: versAvis(id), libelle: 'Modifier l’avis (étape 4)' }
  return null
}

/**
 * Ce qui se modifie sur la page elle-meme (R5c) ; en attendant, le bouton
 * ouvre l'assistant sur cette page. « Rédiger » quand il manque ce qu'il remplit.
 */
export function actionSurPlace(cle, manques = []) {
  const objet = cle === 'couverture' ? 'le sous-titre'
    : cle === 'participants' || cle.startsWith('jour-') ? 'les photos'
      : cle === 'resultats' ? 'les remarques'
        : cle === 'bilan' ? 'le bilan'
          : cle.startsWith('fiche-') ? 'l’appréciation' : null
  if (!objet) return null
  // Seul ce que l'action remplit la rend « à faire » : une fiche sans notes
  // se complete a l'etape 4, pas par son appreciation ; le sous-titre et les
  // remarques sont facultatifs.
  const propres = cle === 'participants' ? ['le portrait du formateur', 'la photo de groupe']
    : cle.startsWith('jour-') ? ['les photos']
      : cle.startsWith('fiche-') ? ['l’appréciation']
        : cle === 'bilan' ? manques : []
  const aFaire = manques.some(m => propres.includes(m))
  const verbe = !aFaire ? 'Modifier' : objet === 'les photos' ? 'Ajouter' : 'Rédiger'
  return { libelle: `${verbe} ${objet}`, primaire: aFaire }
}

/** L'apercu reel d'une page, rendu seulement quand sa carte approche de l'ecran. */
function Apercu({ vue, titre }) {
  const cadre = useRef(null)
  const [visible, setVisible] = useState(typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    if (visible || !cadre.current) return undefined
    const o = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) setVisible(true) },
      { rootMargin: MARGE_APERCU })
    o.observe(cadre.current)
    return () => o.disconnect()
  }, [visible])
  return (
    <div className="crr-apercu" ref={cadre} role="img" aria-label={`Aperçu : ${titre}`}>
      {visible && vue
        ? <ApercuReel diapo={vue.diapo} valeurs={vue.valeurs} voisines={vue.voisines}
          secours={<div className="crr-secours">Aperçu indisponible pour le moment.</div>} />
        : <div className="crr-secours" />}
    </div>
  )
}

/** L'interrupteur « Dans le rapport » d'une section (intercalaire). */
function Interrupteur({ section, dans, onBasculer }) {
  return (
    <button type="button" role="switch" aria-checked={dans} className="crv-inter-b crr-inter"
      data-inter={section.id} aria-label={`${section.titre} : dans le rapport`} onClick={() => onBasculer(!dans)}>
      <span className="crv-inter-piste" aria-hidden="true"><span className="crv-inter-pastille" /></span>
      <span>Dans le rapport</span>
    </button>
  )
}

/** Une carte : une page du rapport, ou l'intercalaire d'une section (retiree ou non). */
function CartePage({ id, carte, section, vue, lecture, basculer }) {
  const { cle, n, titre, manques } = carte
  if (carte.retiree) {
    return (
      <li className="crr-pg" id={ancre(cle)} tabIndex={-1}>
        <div className="crr-off">
          <span><b>{titre}</b> · retirée du rapport ({section.nbPages} page{section.nbPages > 1 ? 's' : ''})</span>
          {!lecture && <Interrupteur section={section} dans={false} onBasculer={v => basculer(section.id, v)} />}
        </div>
      </li>
    )
  }
  const etape = !lecture && !carte.intercalaire && lienEtape(id, cle)
  const surPlace = !lecture && !carte.intercalaire && actionSurPlace(cle, manques)
  return (
    <li className="crr-pg" id={ancre(cle)} tabIndex={-1}>
      <div className="crr-pb">
        <h3 className="crr-pb-t"><span className="crr-pb-n">Page {n}</span> · {titre}</h3>
        {manques.length
          ? <span className="crm-badge crm-badge--cours">À compléter</span>
          : <span className="crm-badge crm-badge--ok">Prête</span>}
        {(etape || surPlace || (carte.intercalaire && !lecture && !section.obligatoire)) && (
          <div className="crr-acts">
            {carte.intercalaire && <Interrupteur section={section} dans onBasculer={v => basculer(section.id, v)} />}
            {surPlace && (
              <Link className={`crm-btn crm-btn--sm ${surPlace.primaire ? 'crm-btn--p' : 'crm-btn--s'}`}
                to={versAssistant(id, `?etape=5&page=${cle}`)}>{surPlace.libelle}</Link>
            )}
            {etape && <Link className="crm-btn crm-btn--sm crm-btn--s" to={etape.vers}>{etape.libelle} <span aria-hidden="true">→</span></Link>}
          </div>
        )}
      </div>
      {manques.length > 0 && <p className="crr-manque">{phraseManques(manques)}</p>}
      <Apercu vue={vue} titre={`page ${n}, ${titre}`} />
    </li>
  )
}

/** Le sommaire « Les pages du rapport » de la carte laterale. */
function SommaireRapport({ rapport, visible, aller }) {
  return (
    <nav className="crj-som crr-som" aria-labelledby="crr-som-titre">
      <div className="crj-som-h">
        <h3 id="crr-som-titre">Les pages du rapport</h3>
        <p className="crj-som-c">{resumeRapport(rapport)}</p>
      </div>
      <ol className="crj-som-l">
        {rapport.sections.map(s => {
          const contenu = <>
            <span className={`crj-som-n crr-som-n--${TON_PASTILLE(s)}`} aria-hidden="true">{pastilleDe(s)}</span>
            <span className="crj-som-t">{s.titre}</span>
            <span className={`crj-som-e${s.aCompleter ? ' crr-som-e--w' : ''}`}>{etatSection(s)}</span>
          </>
          const classe = `crj-som-i crr-som-i${s.retiree ? ' crj-som-i--off' : ''}`
          return (
            <li key={s.id}>
              {s.cible
                ? <a className={classe} href={`#${ancre(s.cible)}`}
                  aria-current={visible === s.id ? 'location' : undefined}
                  onClick={e => { e.preventDefault(); aller(s.cible) }}>{contenu}</a>
                : <span className={`${classe} crr-som-i--sans`}>{contenu}</span>}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

/**
 * Étape 5 · Le rapport (maquette v115 « Rapport ») : toutes les pages du
 * PowerPoint, numerotees comme le fichier, avec leur apercu reel et ce qui
 * leur manque ; le sommaire des sections ; terminer et telecharger.
 */
export default function EtapeRapport() {
  const pg = usePageEvaluation('Le rapport', 'rapport', 5)
  const { id, cr, b, pret, code, titre, statut, etapes, pageCr, depuis, fil, h1, entete, enregistre, ailleurs, lieu } = pg
  const { session, synthese, erreurOuverture, lectureSeule } = cr
  const { aTransmettre, refs } = pg.photos || {}

  const rapport = useMemo(() => (pret ? pagesDuRapport(b, session, synthese || {}) : null),
    [pret, b, session, synthese])

  // Les apercus : la page n du corps envoye au service, memorisee pour ne
  // pas relancer une conversion quand rien ne change sur elle.
  const memoire = useRef(null)
  if (!memoire.current) memoire.current = memoireParPage()
  const corps = useMemo(() => (pret ? corpsDuRapport({
    pages: composerPages(b, session, synthese || {}), brouillon: b, session, synthese, refsPhotos: refs,
  }) : null), [pret, b, session, synthese, refs])
  const vues = useMemo(() => {
    if (!rapport || !corps) return {}
    const jours = rapport.pages.filter(p => p.n && p.cle.startsWith('jour-'))
    return Object.fromEntries(rapport.pages.filter(p => p.n).map(p => {
      const voisines = p.cle.startsWith('jour-') ? jours.filter(j => j !== p).map(j => corps.pages[j.n - 1]) : null
      return [p.n, memoire.current(p.n, { ...corps.pages[p.n - 1], voisines })]
    }))
  }, [rapport, corps])

  // La section visible, marquee dans le sommaire.
  const [visible, setVisible] = useState(null)
  const liste = useRef(null)
  useEffect(() => {
    if (!rapport || typeof IntersectionObserver === 'undefined' || !liste.current) return undefined
    const o = new IntersectionObserver(es => {
      const vue = es.filter(e => e.isIntersecting).sort((a, c) => a.boundingClientRect.top - c.boundingClientRect.top)[0]
      if (vue) setVisible(vue.target.dataset.section)
    }, { rootMargin: BANDE_SECTION })
    liste.current.querySelectorAll('[data-section]').forEach(el => o.observe(el))
    return () => o.disconnect()
  }, [rapport])

  function aller(cle) {
    const el = document.getElementById(ancre(cle))
    el?.scrollIntoView?.({ block: 'start' })
    el?.focus({ preventScroll: true })
  }

  // Arrivee sur une page donnee (`?page=fiche-…`) : une fois, au chargement.
  const demandee = new URLSearchParams(lieu.search).get('page')
  const arrive = useRef(false)
  useEffect(() => {
    if (!rapport || arrive.current || !demandee) return
    arrive.current = true
    if (rapport.pages.some(p => p.cle === demandee)) aller(demandee)
  }, [rapport, demandee])

  // Apres « Marquer comme terminé », le bouton disparait : le focus passe a
  // « Télécharger le PowerPoint » (ou au titre s'il est indisponible).
  // Un message vaut pour l'etat ou il a ete donne (terminé, pages restantes) :
  // il s'efface des que cet etat change (section remise ou retiree).
  const [annonce, setAnnonce] = useState(null)
  const etatCourant = `${pg.termine}|${rapport?.aCompleter ?? ''}`
  const message = annonce && annonce.etat === etatCourant ? annonce.texte : ''
  const setMessage = (texte, etat = etatCourant) => setAnnonce(texte ? { texte, etat } : null)
  const boutonTelecharger = useRef(null)
  const versTelecharger = useRef(false)
  function terminer() {
    if (rapport.aCompleter) {
      setMessage(`Il reste ${rapport.aCompleter} page${rapport.aCompleter > 1 ? 's' : ''} à compléter.`)
      aller(rapport.premiere)
      return
    }
    setMessage('Compte rendu marqué comme terminé.', 'true|0')
    versTelecharger.current = true
    pg.maj({ termineLe: new Date().toISOString() })
  }
  useEffect(() => {
    if (!pg.termine || !versTelecharger.current) return
    versTelecharger.current = false
    const bouton = boutonTelecharger.current
    ;(bouton && !bouton.disabled ? bouton : h1.current)?.focus()
  }, [pg.termine])

  // Le PowerPoint se prepare en plusieurs minutes : quitter la page
  // l'abandonne (ni telechargement, ni etat mis a jour apres coup).
  const [production, setProduction] = useState('repos')
  const monte = useRef(true)
  useEffect(() => { monte.current = true; return () => { monte.current = false } }, [])
  async function produire() {
    setProduction('production')
    const nom = nomCompteRendu(b, session)
    try {
      const url = await rapportProduit(corps, nom)
      if (!monte.current) return
      telecharger(url)
      setProduction('repos')
    } catch (e) {
      console.error('Rapport non produit :', e)
      signalerErreur('rapport complet', e, { diapos: corps.pages.map(p => p.diapo) })
      if (monte.current) setProduction('echec')
    }
  }

  // Basculer remplace l'interrupteur (carte d'intercalaire <-> carte
  // « retirée ») : le focus suit le nouveau.
  const interAFocaliser = useRef(null)
  const basculer = (section, dans) => {
    interAFocaliser.current = section
    pg.maj({ parties: partiesAvec(b.parties, section, dans) })
  }
  useEffect(() => {
    if (!interAFocaliser.current || !liste.current) return
    // Une section remise qui ne rend aucune page n'a plus d'interrupteur.
    const inter = liste.current.querySelector(`[data-inter="${interAFocaliser.current}"]`)
    ;(inter || h1.current)?.focus()
    interAFocaliser.current = null
  }, [rapport])

  if (erreurOuverture) return <ErreurOuverture fil={fil} message={erreurOuverture} />
  if (ailleurs) return <Navigate to={ailleurs} replace state={lieu?.state} />

  const photosPretes = photosTransmises(aTransmettre, refs)
  const { termine } = pg
  const enProduction = production === 'production'

  return (
    <CadreModule fil={fil} className="cre crr">
      <AlertesCompteRendu cr={cr} module />
      <div className="cre-cols">
        <section className="crm-carte cre-carte" aria-labelledby="crr-titre">
          <AnnonceChargement enCours={!pret} texte="Chargement du rapport…" />
          <div className="cre-entete" ref={entete}>
            <h1 id="crr-titre" ref={h1} tabIndex={-1}>Étape 5 sur 5 · Le rapport</h1>
            {pret && <BadgeStatut statut={termine ? 'termine' : 'en_cours'} />}
            <p className="cre-enregistre">{enregistre && <><Coche /> {enregistre}</>}</p>
            <AnnonceEnregistrement saisieA={pg.saisieA} enregistreA={cr.enregistreA} />
          </div>

          {!pret || !rapport ? (
            <div className="crp-attente">{[0, 1, 2].map(i => <span key={i} className="crm-squelette" />)}</div>
          ) : (
            <div className="crr-vue" ref={liste}>
              {rapport.sections.map(s => {
                const cartes = rapport.pages.filter(p => p.section === s.id)
                return (
                  <section key={s.id} className="crr-sec" data-section={s.id} aria-labelledby={`crr-sec-${s.id}`}>
                    <h2 className="crm-vh" id={`crr-sec-${s.id}`}>{s.titre}</h2>
                    <ol className="crr-pgs">
                      {cartes.map(c => (
                        <CartePage key={c.cle} id={id} carte={c} section={s} vue={vues[c.n]}
                          lecture={lectureSeule} basculer={basculer} />
                      ))}
                    </ol>
                  </section>
                )
              })}
            </div>
          )}

          <div className="cre-pied">
            {pret && rapport && !lectureSeule && !termine && (
              <button type="button" className="crm-btn crm-btn--p" onClick={terminer}
                aria-disabled={rapport.aCompleter > 0} aria-describedby={rapport.aCompleter ? 'crr-reste' : undefined}>
                Marquer comme terminé</button>
            )}
            {pret && rapport && (
              <button type="button" className="crm-btn crm-btn--s" onClick={produire} ref={boutonTelecharger}
                disabled={!photosPretes || enProduction || !rapport.total}>
                {enProduction ? 'Préparation du PowerPoint…' : 'Télécharger le PowerPoint'}</button>
            )}
            <Link className="crm-btn crm-btn--s crr-retour" to={pageCr}>Revenir à {code}</Link>
            <p className="crr-msg" role="status" id="crr-reste">
              {message || (pret && rapport?.aCompleter && !termine && !lectureSeule
                ? `Possible quand les ${rapport.aCompleter} page${rapport.aCompleter > 1 ? 's' : ''} à compléter seront prêtes.` : '')}
              {production === 'echec' && ' Le PowerPoint n’a pas pu être préparé. Réessayez dans un instant.'}
              {pret && !photosPretes && ' Les photos sont en cours d’envoi.'}
            </p>
          </div>
        </section>

        {pret && rapport && (
          <div className="cre-cote">
            <CarteContexte id={id} code={code} titre={titre} statut={statut} etapes={etapes} courante={4} depuis={depuis}>
              <SommaireRapport rapport={rapport} visible={visible} aller={aller} />
            </CarteContexte>
          </div>
        )}
      </div>
    </CadreModule>
  )
}
