import { useEffect, useMemo } from 'react'
import { resolvePortalBackground } from '../utils/portalBackground.js'

/**
 * Photo de fond du portail sur `body` (variables lues par `body.portal-bg-active`
 * dans portal.css, voile compris), retirée au démontage. Même code que
 * frontend/src/hooks/usePortalBackground.js : chaque page sous la barre l'applique,
 * sinon la barre translucide paraît blanche sur un fond blanc.
 */
export default function usePortalBackground(user, { requireUser = false } = {}) {
  const background = useMemo(() => resolvePortalBackground(user), [user])

  useEffect(() => {
    if (requireUser && !user) return undefined
    const body = document.body
    body.classList.add('portal-bg-active')
    body.style.setProperty('--portal-page-bg', `url('${background.src}')`)
    body.style.setProperty('--portal-page-bg-position', background.position)
    return () => {
      body.classList.remove('portal-bg-active')
      body.style.removeProperty('--portal-page-bg')
      body.style.removeProperty('--portal-page-bg-position')
    }
  }, [background, requireUser, user])

  return background
}
