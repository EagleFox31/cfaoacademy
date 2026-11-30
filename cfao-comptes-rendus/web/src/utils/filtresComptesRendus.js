/**
 * Les filtres des listes de comptes rendus (en cours, termines) :
 * recherche par code ou intitule, mois de la session et formateur.
 * Le filtrage est fait ici : la liste est deja dans le navigateur.
 */

import { formateursDe, formateursDeSession } from './filtresSessions'

export const FILTRES_CR_VIDES = { q: '', mois: '', formateur: '' }

const normal = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().trim()

/** Une session sans compte rendu, sous la forme d'un compte rendu pour les filtres. */
export const sessionCommeCompteRendu = s => ({
  code: s.codeSession || s.codeFormation, session: s.moduleFormation,
  debut: s.debut, fin: s.fin, formateurs: formateursDeSession(s),
})

/** Les formateurs distincts des comptes rendus, par ordre alphabetique. */
export const formateursDesComptesRendus = formateursDe

/** Vrai si la session du compte rendu touche le mois `AAAA-MM`. */
function dansLeMois(b, mois) {
  const debut = String(b.debut || '').slice(0, 7)
  const fin = String(b.fin || b.debut || '').slice(0, 7)
  if (!debut) return false
  return debut <= mois && mois <= (fin || debut)
}

/** Les comptes rendus qui repondent a tous les filtres renseignes. */
export function filtrerComptesRendus(liste, filtres) {
  const f = { ...FILTRES_CR_VIDES, ...filtres }
  const q = normal(f.q)
  return (liste || []).filter(b =>
    (!q || normal(`${b.code || ''} ${b.session || ''}`).includes(q))
    && (!f.mois || dansLeMois(b, f.mois))
    && (!f.formateur || formateursDeSession(b).includes(f.formateur)))
}
