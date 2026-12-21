import useLocale from '../hooks/useLocale.js'

/**
 * Données d'une carte du portail, écrites comme dans les cartes du portail DPS :
 * une rangée de cases, libellé en haut, valeur dessous
 * (`portal-team-member-subcards`). À passer dans la prop `meta` d'une PvCard.
 */
export default function PortalCardKpis({ items }) {
  const { locale } = useLocale('common')
  const nombre = n => (typeof n === 'number' ? n.toLocaleString(locale) : n)

  return (
    <div className="portal-team-member-subcards portal-team-member-subcards--chiffres">
      <div className="portal-team-member-subcards-row">
        {items.filter(Boolean).map(({ value, total, unit, label, barre }, _, liste) => {
          // `barre` : le total en petit et gris, puis une barre fine de la part atteinte.
          const part = barre && total > 0 && typeof value === 'number' ? Math.floor(value * 100 / total + 0.5) : null
          return (
            <div key={label} className="portal-team-member-subcard">
              <span className="portal-team-member-subcard-lbl">{label}</span>
              <span className="portal-team-member-subcard-val">
                {nombre(value)}
                {unit ? ` ${unit}` : ''}
                {total != null && (part != null
                  ? <span className="portal-kpi-total"> / {nombre(total)}</span>
                  : ` / ${nombre(total)}`)}
              </span>
              {part != null && (
                <span className="portal-kpi-barre">
                  <span className="portal-kpi-barre-piste" role="progressbar" aria-label={label}
                    aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(part, 100)}>
                    <span style={{ width: `${Math.min(part, 100)}%` }} />
                  </span>
                  <span className="portal-kpi-barre-part">{part.toLocaleString(locale)} %</span>
                </span>
              )}
              {part == null && liste.some(i => i.barre && i.total > 0) && (
                <span className="portal-kpi-barre portal-kpi-barre--vide" aria-hidden="true">
                  <span className="portal-kpi-barre-part">0 %</span>
                </span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
