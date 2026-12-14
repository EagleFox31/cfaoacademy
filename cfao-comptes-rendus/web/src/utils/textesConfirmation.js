/**
 * Les textes des confirmations du module (fenetre `Confirmer`) : la question
 * (`titre`), sa consequence (`texte`), le verbe du bouton (`action`).
 */

export const confirmationImport = () => ({
  titre: 'Appliquer l’import ?',
  texte: 'Les sessions, formations et stagiaires du rapport seront enregistrés ; '
    + 'une correction faite à la main sur ces sessions sera remplacée par le référentiel.',
  action: 'Appliquer l’import',
})

export const confirmationDeverrouiller = (numero, qui) => ({
  titre: `Déverrouiller le compte rendu ${numero || ''}`.trim() + ' ?',
  texte: `${qui || 'Le formateur'} perdra la main ; ses modifications déjà enregistrées sont conservées.`,
  action: 'Déverrouiller',
})

export const confirmationRattacher = (compteRendu, session) => ({
  titre: `Rattacher ce compte rendu à la session ${session} ?`,
  texte: `« ${compteRendu || 'Compte rendu sans intitulé'} » prendra la formation, les dates et les stagiaires de la session ; `
    + 'les notes et les textes du formateur sont conservés. Le rattachement est noté dans son historique.',
  action: 'Rattacher',
})

export const confirmationSupprimerErreurs = n => ({
  titre: `Supprimer ${n} erreur${n > 1 ? 's' : ''} du journal ?`,
  texte: 'Cette suppression est définitive.',
  action: 'Supprimer',
})

export const confirmationEtatCompte = (identifiant, nom, actif) => (actif
  ? {
    titre: `Désactiver le compte ${identifiant} ?`,
    texte: `${nom} ne pourra plus se connecter ; ses comptes rendus sont conservés.`,
    action: 'Désactiver',
  }
  : {
    titre: `Réactiver le compte ${identifiant} ?`,
    texte: `${nom} pourra de nouveau se connecter.`,
    action: 'Réactiver',
  })

export const confirmationMotDePasse = identifiant => ({
  titre: `Donner un nouveau mot de passe à ${identifiant} ?`,
  texte: 'L’ancien ne fonctionnera plus.',
  action: 'Nouveau mot de passe',
})

/** `qui` : « animateurs » ou « stagiaires ». */
export const confirmationRetirer = (nom, qui) => ({
  titre: `Retirer ${nom} de la session ?`,
  texte: `Son nom ne figurera plus parmi les ${qui} de cette session.`,
  action: 'Retirer',
})

export const confirmationDeconnexion = ({ comptesRendus = [], appels = 0 } = {}) => {
  const quoi = [
    comptesRendus.length && `${comptesRendus.length} compte${comptesRendus.length > 1 ? 's' : ''} rendu${comptesRendus.length > 1 ? 's' : ''}`,
    appels && `${appels} appel${appels > 1 ? 's' : ''}`,
  ].filter(Boolean).join(' et ')
  return {
    titre: 'Se déconnecter sans enregistrer ?',
    texte: `Des saisies non enregistrées (${quoi}) n'ont pas pu être envoyées : elles seront perdues.`,
    action: 'Se déconnecter',
  }
}

// Le service n'a pas confirme la fermeture de la session : l'appareil est
// oublie, mais la session peut rester ouverte cote serveur jusqu'a expiration.
export const AVIS_DECONNEXION = "Vous êtes déconnecté de cet appareil, mais le service n'a pas pu le confirmer. Sur un poste partagé, fermez le navigateur."

export const confirmationFermerEdition = n => ({
  titre: 'Fermer sans enregistrer ?',
  texte: `Les modifications de la page ${n} seront perdues ; la page du rapport reste inchangée.`,
  action: 'Fermer sans enregistrer',
})
