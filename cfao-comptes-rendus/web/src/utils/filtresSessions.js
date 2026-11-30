/**
 * Les filtres de la liste des sessions : ce qu'ils proposent et quand
 * le filtre « formateur » s'affiche. La recherche elle-meme est faite
 * par le service.
 */

import { ROLES_FORMATEUR, rolesDe } from './roles'

/**
 * Un formateur « pur » n'a aucun role au-dela de formateur : il ne voit
 * que ses sessions. Le KI garde son role d'apprenant (`learner`).
 */
export function formateurPur(user) {
  return rolesDe(user).every(r => ROLES_FORMATEUR.includes(r) || r === 'learner')
}

const nomDe = f => String((f && typeof f === 'object' ? f.nom : f) || '').trim()

/**
 * Les noms des formateurs d'une session ou d'un compte rendu. Le planning
 * donne des objets `{ nom }`, le service des comptes rendus des noms :
 * les deux sont admis.
 */
export function formateursDeSession(s) {
  if (Array.isArray(s?.formateurs) && s.formateurs.length) {
    return s.formateurs.map(nomDe).filter(Boolean)
  }
  const seul = nomDe(s?.formateur)
  return seul ? [seul] : []
}

/** Les valeurs distinctes et renseignees, par ordre alphabetique. */
export const sansDoublon = valeurs => [...new Set(valeurs.filter(Boolean))]
  .sort((a, b) => a.localeCompare(b, 'fr'))

/** Les formateurs distincts d'une liste de sessions, par ordre alphabetique. */
export function formateursDe(sessions) {
  return sansDoublon((sessions || []).flatMap(formateursDeSession))
}

/**
 * Le filtre formateur ne sert que s'il y a un choix : toujours pour qui
 * n'est pas formateur pur, et pour un formateur seulement si sa liste
 * en compte plusieurs (sessions animees a plusieurs). `formateurs` est
 * la liste des noms deja rencontres.
 */
export function filtreFormateurVisible(user, formateurs) {
  return !formateurPur(user) || (formateurs || []).length > 1
}

export const OPTIONS_VIDES = { pays: [], marques: [], formateurs: [] }

/**
 * Ce que les filtres proposent : les pays, marques et formateurs deja
 * rencontres. Une liste filtree ne doit pas faire disparaitre les choix
 * qui permettraient de revenir en arriere.
 */
export function fusionnerOptions(options, sessions) {
  const o = options || OPTIONS_VIDES
  return {
    pays: sansDoublon([...o.pays, ...valeursDe(sessions, 'paysHote')]),
    marques: sansDoublon([...o.marques, ...valeursDe(sessions, 'marque')]),
    formateurs: sansDoublon([...o.formateurs, ...formateursDe(sessions)]),
  }
}

/** Les valeurs distinctes d'un champ des sessions (`paysHote`, `marque`). */
export function valeursDe(sessions, champ) {
  return sansDoublon((sessions || []).map(s => String(s?.[champ] || '').trim()))
}

/** Vrai si au moins un filtre est renseigne. */
export const filtresActifs = f => Object.values(f || {}).some(v => String(v ?? '').trim() !== '')
