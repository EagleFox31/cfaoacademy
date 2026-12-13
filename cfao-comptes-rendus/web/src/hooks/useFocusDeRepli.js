import { useEffect } from 'react'
import { repliDuFocus } from '../utils/focusDeRepli'

const affiche = el => Boolean(el?.isConnected && el.getClientRects().length > 0)

/**
 * Garde le focus clavier dans la page quand le controle qui l'avait disparait
 * (bouton remplace apres son geste, bandeau ferme) ou est desactive le temps
 * d'un envoi : il revient au controle s'il reapparait actif, sinon au titre
 * (h2) de son bloc, sinon au h1 de la page (`titre`, ref). Le controle se
 * fait apres chaque changement du document : un bloc peut se redessiner seul.
 */
export default function useFocusDeRepli(titre) {
  useEffect(() => {
    let souvenir = null
    let minuteur = 0
    // Modalite du dernier geste : seul un focus pris au clavier est garde
    // (le clic pose le focus apres `pointerdown` : il ne doit pas etre memorise).
    let auPointeur = false
    const surFocus = e => {
      const el = e.target
      if (!(el instanceof HTMLElement) || el === document.body) return
      souvenir = auPointeur ? null : { el, bloc: el.closest('section')?.querySelector('h2') || null }
    }
    const surPointeur = () => { auPointeur = true; souvenir = null }
    const surTouche = () => { auPointeur = false }
    const controler = () => {
      minuteur = 0
      if (!souvenir) return
      const { el, bloc } = souvenir
      const actif = document.activeElement
      const choix = repliDuFocus({
        memorise: true,
        focusLibre: !actif || actif === document.body,
        connecte: el.isConnected,
        visible: affiche(el),
        // `:disabled` voit aussi un <fieldset disabled> parent.
        desactive: el.matches(':disabled'),
        bloc: affiche(bloc),
      })
      if (choix === 'controle') el.focus()
      if (choix === 'controle' && document.activeElement === el) return
      if (choix && bloc && affiche(bloc) && choix !== 'titre') {
        if (!bloc.hasAttribute('tabindex')) bloc.setAttribute('tabindex', '-1')
        bloc.focus()
      } else if (choix) titre.current?.focus()
    }
    const observateur = new MutationObserver(() => {
      if (!minuteur) minuteur = setTimeout(controler, 0)
    })
    document.addEventListener('focusin', surFocus)
    document.addEventListener('pointerdown', surPointeur, true)
    document.addEventListener('keydown', surTouche, true)
    observateur.observe(document.body, {
      childList: true, subtree: true, attributes: true, attributeFilter: ['disabled', 'hidden'],
    })
    return () => {
      document.removeEventListener('focusin', surFocus)
      document.removeEventListener('pointerdown', surPointeur, true)
      document.removeEventListener('keydown', surTouche, true)
      observateur.disconnect()
      clearTimeout(minuteur)
    }
  }, [titre])
}
