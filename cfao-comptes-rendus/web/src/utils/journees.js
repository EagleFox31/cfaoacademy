const rempli = v => String(v ?? '').trim() !== ''
const lignes = v => (v || []).some(rempli)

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
    { cle: 'photos', libelle: 'les photos', fait: (b?.photos?.[`jour-${n}`] || []).length > 0 },
  ]
}

const TEXTES = ['thematiques', 'forts', 'ameliorations']

/**
 * L'etat d'une journee pour sa page et la page du compte rendu (decision du
 * 07/12) : terminee quand chaque stagiaire a un statut enregistre et que les
 * trois textes sont rediges. Les photos n'y comptent pas (le rapport les
 * exige toujours : `blocsDuJour`).
 * `appel` : l'entree de `lireJours` pour ce jour (`{ inscrits, renseignes }`),
 * ou null quand le jour n'a pas d'appel (saisie libre, jours non lus) : seul
 * le texte compte alors.
 * Renvoie `{ statut, faits, total, appel, textes }` ; statut `fait` /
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
  const blocs = [...(etatAppel ? [etatAppel.statut === 'fait'] : []), ...TEXTES.map(c => lignes(j[c]))]
  const faits = blocs.filter(Boolean).length
  const entame = faits > 0 || etatAppel?.statut === 'en-cours'
  return {
    statut: faits === blocs.length ? 'fait' : entame ? 'en-cours' : 'a-faire',
    faits,
    total: blocs.length,
    appel: etatAppel,
    textes,
  }
}
