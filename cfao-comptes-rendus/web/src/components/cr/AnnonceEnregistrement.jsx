/**
 * L'annonce, au lecteur d'ecran, que la saisie s'enregistre seule : une
 * fois, au premier enregistrement qui suit une saisie de la page (`saisieA`).
 * Le texte ne change plus ensuite, il n'est donc plus annonce. Les echecs
 * passent par les alertes du compte rendu.
 */
export default function AnnonceEnregistrement({ saisieA, enregistreA }) {
  const annoncer = Boolean(saisieA && enregistreA && enregistreA >= saisieA)
  return (
    <span className="crm-vh" role="status">
      {annoncer ? 'Vos modifications sont enregistrées automatiquement.' : ''}
    </span>
  )
}
