/**
 * Les regles de la page d'un jour (`/compte-rendu/:id/jour/:n`). Les textes
 * gardent leur format : une liste de lignes par rubrique
 * (`b.jours[n].{thematiques,forts,ameliorations}`), une ligne par puce.
 */

/** Le badge d'une journee (`statutJour`) : couleur et libelle. */
export const BADGE_JOUR = { fait: 'termine', 'en-cours': 'en_cours', 'a-faire': 'a_rediger' }
export const LIBELLE_JOUR = { fait: 'Terminé', 'en-cours': 'En cours', 'a-faire': 'Pas commencé' }

/** Le libelle d'une journee : « Photos à ajouter » quand elles seules manquent (recette R4). */
export const libelleEtatJour = j => (j?.statut === 'en-cours' && j?.manque === 'photos' ? 'Photos à ajouter' : LIBELLE_JOUR[j?.statut])

const RUBRIQUES_TEXTE = ['thematiques', 'forts', 'ameliorations']

/** Le texte d'une zone : ses lignes jointes. */
export const texteDesLignes = lignes => (Array.isArray(lignes) ? lignes.join('\n') : '')

/**
 * Les lignes d'une zone, telles que saisies : les lignes vides restent
 * (retirees, la touche Entree en fin de texte serait aussitot annulee) ;
 * elles ne comptent pas au rapport.
 */
export const lignesDuTexte = texte => String(texte ?? '').split(/\r?\n/)

/** Le nombre de lignes portees au rapport (les vides ignorees). */
export const lignesRetenues = lignes => (Array.isArray(lignes) ? lignes : []).filter(l => String(l ?? '').trim()).length

/** Vrai quand aucune des trois rubriques n'a de ligne remplie. */
export const textesVides = journee => RUBRIQUES_TEXTE.every(c => !lignesRetenues(journee?.[c]))
