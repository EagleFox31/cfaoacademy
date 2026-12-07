/**
 * Ou rendre le focus quand le dernier controle atteint au clavier a disparu
 * ou a ete desactive (le navigateur le pose alors sur <body>).
 *  - memorise : un controle a ete atteint au clavier (un clic efface le souvenir) ;
 *  - focusLibre : le focus est sur <body> (sinon il est deja quelque part : on ne touche a rien) ;
 *  - connecte, visible, desactive : etat du controle memorise ;
 *  - bloc : le titre (h2) de son bloc est encore a l'ecran.
 * Renvoie 'controle' (il est revenu), 'bloc', 'titre' (le h1 de la page) ou null (rien a faire).
 */
export function repliDuFocus({ memorise, focusLibre, connecte, visible, desactive, bloc }) {
  if (!memorise || !focusLibre) return null
  if (connecte && visible) return desactive ? null : 'controle'
  return bloc ? 'bloc' : 'titre'
}
