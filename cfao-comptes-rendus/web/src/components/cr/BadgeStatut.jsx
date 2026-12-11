const BADGES = {
  a_rediger: ['neutre', 'À rédiger'],
  en_cours: ['cours', 'En cours'],
  termine: ['ok', 'Terminé'],
}

/** Le statut d'un compte rendu (D17), meme couleur sur toutes les pages : « En cours » orange. */
export default function BadgeStatut({ statut, children }) {
  const [ton, libelle] = BADGES[statut] || BADGES.a_rediger
  return <span className={`crm-badge crm-badge--${ton}`}>{children || libelle}</span>
}
