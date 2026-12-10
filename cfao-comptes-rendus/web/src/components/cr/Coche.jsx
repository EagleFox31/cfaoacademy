/** Le trace de la coche, seule source (aussi `Icone nom="coche"`). */
export const TRACE_COCHE = 'M5 12.5l4.5 4.5L19 7.5'

/** La coche « enregistré » ou « fait » des pages du module. */
export default function Coche({ taille = 16 }) {
  return (
    <svg width={taille} height={taille} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={TRACE_COCHE} /></svg>
  )
}
