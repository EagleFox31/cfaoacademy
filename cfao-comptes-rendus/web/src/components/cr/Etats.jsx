/** Ce qu'une liste vide explique : quoi, et quand quelque chose apparaitra. */
export function EtatVide({ titre, texte, role, children }) {
  return (
    <div className="crm-vide" role={role}>
      <p className="crm-vide-titre">{titre}</p>
      {texte && <p>{texte}</p>}
      {children}
    </div>
  )
}

/** Un chargement echoue : jamais « aucun element », toujours « Reessayer ». */
export function EtatErreur({ message, onReessayer }) {
  return (
    <div className="crm-vide">
      <div className="crm-erreur" role="alert">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
          strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" /></svg>
        <div className="crm-erreur-corps">
          <p>{message}</p>
          {onReessayer && (
            <button type="button" className="crm-btn crm-btn--s crm-btn--sm" onClick={onReessayer}>Réessayer</button>
          )}
        </div>
      </div>
    </div>
  )
}
