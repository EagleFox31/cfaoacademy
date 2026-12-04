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
