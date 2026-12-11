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

const sessionPassee = (s, jour = aujourdhui()) => Boolean(s.fin) && s.fin < jour

/** Session qui se deroule aujourd'hui (ses dates font foi), ou que le planning dit en cours. */
export const sessionEnCours = (s, jour = aujourdhui()) => s.statut === 'en_cours'
  || (Boolean(s.debut) && Boolean(s.fin) && s.debut <= jour && jour <= s.fin)

/** Sessions en cours ou a venir, pas encore terminees (cartes de l'accueil). */
export function sessionsAVenir(sessions, jour = aujourdhui()) {
  return sessions.filter(s => (s.statut === 'en_cours' || s.statut === 'a_venir')
    && !sessionPassee(s, jour))
}
