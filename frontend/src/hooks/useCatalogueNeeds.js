import { useEffect, useState } from 'react'
import { needsApi } from '../lib/needsApi.js'

/** Campagnes de la plus récente à la plus ancienne (réponse paginée ou liste). */
function campagnesRecentes(payload) {
  const liste = Array.isArray(payload) ? payload : payload?.results ?? []
  return [...liste].sort((a, b) => (b.year ?? 0) - (a.year ?? 0))
}

/**
 * Catalogue de formation de cfao-needs : celui de la campagne la plus récente
 * qui en a un. États : chargement, pret (annee + lignes), vide, erreur.
 * Rien n'est inventé : sans réponse, l'écran le dit.
 */
export default function useCatalogueNeeds(actif = true) {
  const [etat, setEtat] = useState({ statut: 'chargement', annee: null, lignes: [] })

  useEffect(() => {
    if (!actif) return undefined
    let vivant = true
    ;(async () => {
      try {
        const campagnes = campagnesRecentes(await needsApi.campaigns())
        for (const c of campagnes) {
          const lignes = await needsApi.catalog(c.id)
          if (!vivant) return
          if (Array.isArray(lignes) && lignes.length) {
            setEtat({ statut: 'pret', annee: c.year, lignes })
            return
          }
        }
        if (vivant) setEtat({ statut: 'vide', annee: campagnes[0]?.year ?? null, lignes: [] })
      } catch {
        if (vivant) setEtat({ statut: 'erreur', annee: null, lignes: [] })
      }
    })()
    return () => { vivant = false }
  }, [actif])

  return etat
}
