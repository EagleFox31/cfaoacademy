/**
 * La date du jour au format des sessions. Le statut des comptes rendus
 * (« À rédiger » des le premier jour, D17) se lit dans
 * `listeComptesRendus.statutCompteRendu`, seule source du module.
 */

/** La date du jour, au format des sessions (AAAA-MM-JJ, heure locale). */
export function aujourdhui() {
  const d = new Date()
  const n = v => String(v).padStart(2, '0')
  return `${d.getFullYear()}-${n(d.getMonth() + 1)}-${n(d.getDate())}`
}
