import { useEffect, useMemo, useRef, useState } from 'react'
import { adresse } from '../lib/adresse'

/**
 * Les photos du brouillon, telles que le service d'apercu les connait.
 *
 * Le navigateur tient ses photos sous des adresses `blob:` que le
 * service ne peut pas lire. Chaque photo lui est donc envoyee une fois,
 * des qu'elle apparait dans le brouillon ; il la reduit, la garde et
 * renvoie un identifiant. Les apercus n'echangent ensuite que cet
 * identifiant.
 *
 * Renvoie la table `id de la photo -> identifiant du service`. Une photo
 * en cours d'envoi n'y figure pas encore ; son arrivee change la table,
 * donc les valeurs, donc l'apercu.
 */
export function useRefsPhotos(photosParRubrique) {
  const [refs, setRefs] = useState({})
  const envoyees = useRef(new Set())

  useEffect(() => {
    const toutes = Object.values(photosParRubrique || {}).flat()
    toutes.forEach(async p => {
      if (!p?.id || envoyees.current.has(p.id)) return
      // Deja conservee par le serveur (brouillon repris, autre poste) :
      // son identifiant suffit, rien a renvoyer.
      if (p.ref) {
        envoyees.current.add(p.id)
        setRefs(avant => ({ ...avant, [p.id]: p.ref }))
        return
      }
      if (!p.apercu) return
      envoyees.current.add(p.id)
      try {
        const image = await (await fetch(p.apercu)).blob()
        const r = await fetch(adresse('/apercu/photo'), { method: 'POST', body: image })
        if (!r.ok) throw new Error(String(r.status))
        const { id } = await r.json()
        setRefs(avant => ({ ...avant, [p.id]: id }))
      } catch {
        // Service arrete ou image illisible : on retentera au prochain
        // changement plutot que de bloquer l'apercu.
        envoyees.current.delete(p.id)
      }
    })
  }, [photosParRubrique])

  return refs
}

/**
 * Vrai quand chaque photo transmissible (deja au serveur, ou lisible ici)
 * a son identifiant dans la table : un PowerPoint produit avant lui
 * garderait des cadres vides. Une photo sans source n'est pas attendue.
 */
export function photosTransmises(photosParRubrique, refs) {
  return Object.values(photosParRubrique || {}).flat()
    .filter(p => p?.id && (p.ref || p.apercu))
    .every(p => refs?.[p.id])
}

/**
 * L'adresse d'une photo conservee par le serveur.
 *
 * `?v=2` : l'adresse sans version a pu etre gardee un an par le
 * navigateur alors que le serveur la servait vide ; reparee depuis, la
 * photo restait blanche. La nouvelle adresse ignore ces copies.
 */
export const adressePhoto = ref => adresse(`/cr-donnees/photos/${ref}.jpg?v=2`)

/**
 * L'adresse a afficher pour une photo du brouillon : celle du serveur des
 * qu'elle y est ancree, sinon son adresse locale (`blob:`). Les
 * brouillons anciens gardent l'adresse sans version dans `apercu`.
 */
export const srcPhoto = p => (p?.ref ? adressePhoto(p.ref) : p?.apercu)

/**
 * `onError` d'une photo du serveur : la redemande une fois en contournant
 * le cache du navigateur. Une copie abimee gardee par le navigateur ne
 * laisse plus une case blanche.
 */
export function relancerPhoto(e) {
  const img = e.currentTarget
  if (img.dataset.relance || !img.src.includes('/cr-donnees/photos/')) return
  img.dataset.relance = '1'
  img.src = `${img.src}${img.src.includes('?') ? '&' : '?'}r=${Date.now()}`
}

/**
 * Inscrit dans le brouillon l'identifiant serveur des photos envoyees.
 *
 * Tant qu'une photo n'est designee que par une adresse `blob:`, elle
 * n'existe que dans cet onglet : le brouillon enregistre la perdrait, et
 * un autre poste ne la verrait jamais. Une fois envoyee, elle prend son
 * identifiant et l'adresse servie par le serveur.
 *
 * Renvoie le patch a appliquer au brouillon, ou `null` si rien ne change.
 */
export function ancrerPhotos(b, refs) {
  let change = false
  const ancrer = p => {
    if (!p?.id || p.ref || !refs[p.id]) return p
    change = true
    return { ...p, ref: refs[p.id], apercu: adressePhoto(refs[p.id]) }
  }
  const photos = Object.fromEntries(Object.entries(b.photos || {})
    .map(([rubrique, liste]) => [rubrique, (liste || []).map(ancrer)]))
  const formateurs = (b.formateurs || []).map(f =>
    (f?.portrait ? { ...f, portrait: ancrer(f.portrait) } : f))
  const photoGroupe = b.photoGroupe ? ancrer(b.photoGroupe) : b.photoGroupe
  const participants = (b.participants || []).map(p =>
    (p?.photo ? { ...p, photo: ancrer(p.photo) } : p))
  if (!change) return null
  return {
    photos,
    ...(b.formateurs ? { formateurs } : {}),
    ...(b.photoGroupe ? { photoGroupe } : {}),
    ...(b.participants ? { participants } : {}),
  }
}

/**
 * Les photos d'un brouillon par rubrique, portraits des formateurs, photo
 * de groupe et portraits des stagiaires compris.
 */
export const photosATransmettre = b => ({
  ...(b.photos || {}),
  portraits: (b.formateurs || []).map(f => f.portrait).filter(Boolean),
  groupe: b.photoGroupe ? [b.photoGroupe] : [],
  stagiaires: (b.participants || []).map(p => p.photo).filter(Boolean),
})

/**
 * La table `id -> identifiant du service` des photos deja conservees par
 * le serveur : sans page ouverte, seules celles-la peuvent aller au PowerPoint.
 */
export const refsConservees = photos => Object.fromEntries(Object.values(photos || {}).flat()
  .filter(p => p?.id && p.ref).map(p => [p.id, p.ref]))

/**
 * Toutes les photos d'un brouillon (rubriques, portraits des formateurs,
 * photo de groupe, portraits des stagiaires), envoyees au service des
 * qu'elles apparaissent ; chacune garde ensuite son identifiant serveur
 * dans le brouillon, enregistree avec lui et retrouvee sur un autre poste.
 * Le meme pour l'assistant et les pages d'etape.
 */
export function usePhotosDuBrouillon(brouillon, maj) {
  const aTransmettre = useMemo(() => photosATransmettre(brouillon),
  // eslint-disable-next-line react-hooks/exhaustive-deps
    [brouillon.photos, brouillon.formateurs, brouillon.photoGroupe, brouillon.participants])
  const refs = useRefsPhotos(aTransmettre)
  useEffect(() => {
    if (!ancrerPhotos(brouillon, refs)) return
    maj(b => ancrerPhotos(b, refs) || {})
  // `maj` change a chaque rendu ; seul l'etat des photos compte ici.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refs, brouillon])
  return { aTransmettre, refs }
}
