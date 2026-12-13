const rempli = v => String(v ?? '').trim() !== ''
const lignes = v => (v || []).some(rempli)
/** Au moins une photo pour la journee `n` (bloc « photos » de sa page). */
const aDesPhotos = (b, n) => (b?.photos?.[`jour-${n}`] || []).length > 0

/**
 * Les blocs d'une journee, dans l'ordre de sa page : seule source de ce qui
 * la rend terminee (page du compte rendu, verification du rapport).
 */
export function blocsDuJour(b, n) {
  const j = b?.jours?.[n] || {}
  return [
    { cle: 'thematiques', libelle: 'les thématiques', fait: lignes(j.thematiques) },
    { cle: 'forts', libelle: 'les points forts', fait: lignes(j.forts) },
    { cle: 'ameliorations', libelle: 'les points d’amélioration', fait: lignes(j.ameliorations) },
    { cle: 'photos', libelle: 'les photos', fait: aDesPhotos(b, n) },
  ]
}

const TEXTES = ['thematiques', 'forts', 'ameliorations']

/**
 * L'etat d'une journee pour sa page et la page du compte rendu (decision du
 * 07/12, recette R4) : terminee quand chaque stagiaire a un statut enregistre,
 * que les trois textes sont rediges et qu'il y a au moins une photo. Rien
 * n'est bloque : sans photo, le jour reste « en cours » (`manque: 'photos'`
 * quand elles seules manquent, libelle « Photos a ajouter »).
 * `appel` : l'entree de `lireJours` pour ce jour (`{ inscrits, renseignes }`),
 * ou null quand le jour n'a pas d'appel (saisie libre, jours non lus) : seul
 * le texte compte alors.
 * Renvoie `{ statut, faits, total, manque, appel, textes }` ; statut `fait` /
 * `en-cours` / `a-faire` ; `appel` null ou `{ statut, libelle, renseignes, inscrits }`.
 */
export function statutJour(b, appel, n) {
  const j = b?.jours?.[n] || {}
  const rediges = TEXTES.filter(c => lignes(j[c])).length
  const textes = {
    statut: rediges === TEXTES.length ? 'fait' : rediges ? 'en-cours' : 'a-faire',
    libelle: rediges === TEXTES.length ? 'Rédigé' : 'À rédiger',
  }
  let etatAppel = null
  // Un appel sans inscrit compte fait (rien a renseigner), comme le badge du bloc (`resumeBlocAppel`).
  if (appel) {
    const inscrits = Math.max(0, Number(appel.inscrits) || 0)
    const renseignes = Math.min(inscrits, Math.max(0, Number(appel.renseignes) || 0))
    const statut = renseignes === inscrits ? 'fait' : renseignes ? 'en-cours' : 'a-faire'
    etatAppel = {
      statut,
      libelle: statut === 'fait' ? 'Terminé' : statut === 'a-faire' ? 'Pas commencé' : `${renseignes} sur ${inscrits}`,
      renseignes,
      inscrits,
    }
  }
  const photos = aDesPhotos(b, n)
  const blocs = [...(etatAppel ? [etatAppel.statut === 'fait'] : []), ...TEXTES.map(c => lignes(j[c])), photos]
  const faits = blocs.filter(Boolean).length
  const entame = faits > 0 || etatAppel?.statut === 'en-cours'
  return {
    statut: faits === blocs.length ? 'fait' : entame ? 'en-cours' : 'a-faire',
    faits,
    total: blocs.length,
    manque: !photos && faits === blocs.length - 1 ? 'photos' : null,
    appel: etatAppel,
    textes,
  }
}
