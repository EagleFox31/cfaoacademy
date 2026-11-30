/**
 * Le compte rendu demande est-il deja a l'ecran ?
 *
 * `recupererDuServeur` ne renvoie rien quand la copie de ce navigateur est
 * aussi recente que celle du serveur : l'ecran la montre deja. Ce n'est pas
 * une absence de compte rendu, sauf si cette copie vient d'etre ecartee
 * (supprimee ailleurs).
 */
export function dejaAffiche(affiche, sessionDemandee, ecartee) {
  return !ecartee && !!affiche?.modifieLe
    && String(affiche.sessionId) === String(sessionDemandee)
}
