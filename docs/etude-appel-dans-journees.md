# Étude : l'appel intégré à l'étape « Journées » du compte rendu

Date : 02/12/2026. Demande de l'utilisateur (test du workflow) : l'appel fait partie du processus et doit se faire
directement à l'étape des journées, pas depuis une carte d'accueil.

## Besoin et contraintes
- Pour chaque journée du compte rendu (page `jour-N`), le formateur fait ou corrige l'appel de ce jour, sans quitter l'éditeur.
- Une session terminée garde l'accès à son appel (un appel oublié se rattrape au moment de rédiger).
- Droits inchangés : Cerbos `lire_appel` / `faire_appel`, le serveur reste seul juge (jour à venir non validable,
  appel validé corrigé seulement avec un motif).
- Pas d'appel pour un compte rendu hors référentiel ou manuel (pas de session numérique).

## Existant
- Page autonome `web/src/pages/AppelQuotidien.jsx` (485 l.) : route `/portail/appel/:session/:jour?`, puces de jours,
  4 statuts par stagiaire, Enregistrer / Valider, correction avec motif, justificatifs photo, historique, saisie gardée
  hors ligne. Logique pure dans `web/src/utils/appelQuotidien.js` (testée).
- Accès actuel : uniquement la carte « Faire l'appel » de l'accueil (`Accueil.jsx`, carte « Faire l'appel »), qui ne liste que les
  sessions en cours ou à venir (`utils/planningFormateur.js`) : une session finie n'a plus d'accès.
- API `api/comptes_rendus/appel.py` : accepte déjà les jours passés (`_jour` : tout jour de `jours_d_appel`) ;
  `jours_d_appel` = jours ouvrés limités à `jours_retenus`, soit le même découpage que les pages `jour-N` du CR.
- Éditeur de journée `web/src/components/compte-rendu/EditeurJournee.jsx` : deux volets dépliables (`journee`,
  `images`), appelé depuis `PhaseVerification.jsx` (`numeroJour`).
- Le CR affiche l'assiduité « D'après l'appel » (`PhaseSession.jsx`, `CrParticipants.jsx`).

## Options
| Option | Pour | Contre |
|---|---|---|
| A. Lien « Faire l'appel » dans la journée vers la page existante | Minimal | Sort de l'éditeur, retour manuel : pas « intégré » |
| B. Extraire le corps de `AppelQuotidien` en composant `AppelDuJour({session, jour})`, monté comme 3e volet « Appel du jour » de `EditeurJournee` ; la page garde le même composant | Intégré, une seule implémentation, droits et règles inchangés | Refactor d'un fichier de 485 l. |
| C. Réécrire un appel simplifié dans la journée | — | Double logique, perte justificatifs/corrections |

## Choix : B
- `AppelDuJour` reçoit `session` et `jour` (date ISO), sans puces de jours ni en-tête de page ; la page autonome
  l'enveloppe (puces + en-tête) et reste accessible (lien direct, accueil).
- Date du jour N : `lireJours(session)[N-1].jour` (même découpage que le serveur) ; si N dépasse les jours d'appel,
  le volet dit « pas d'appel pour ce jour ».
- Volet affiché seulement si le CR est lié au référentiel (`estSessionReferentiel(brouillon.sessionId)`), sinon absent.
- Après Enregistrer/Valider, l'assiduité du CR se recharge (même rechargement que `chargerSession` dans
  `TrainerReportNew.jsx`, fonction `apresAppel`).
- Le volet n'existe qu'en édition : un compte rendu ouvert en lecture seule (lecteur, verrou d'un autre) s'affiche
  en aperçu, sans volet ; l'appel se consulte alors sur la page Appel. Les droits de l'appel restent ceux du serveur
  (`peut=false` : volet sans boutons).

## Impacts et risques
- Le renvoi automatique d'une saisie gardée et l'avertissement « non envoyé » n'agissent que volet ouvert : une
  saisie laissée dans un volet replié attend la prochaine ouverture (de la journée ou de la page Appel).
- Pas de migration ni de changement d'API ou de policy. Front seulement + tests vitest.
- Risque : état du volet (saisie hors ligne par session/jour) partagé avec la page : même clé de stockage, voulu.
- Risque : verrou du CR (lecture seule d'un CR d'un autre) n'implique pas lecture seule de l'appel : l'appel suit
  ses propres droits Cerbos.

## Point tranché
Accès depuis l'accueil conservé pour les sessions en cours (usage téléphone le matin) ; l'étape « Journées » devient
l'accès principal.
