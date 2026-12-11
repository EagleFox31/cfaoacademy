# Étude : recette R4 — bloc « Présence » et photos obligatoires

Source : recette de l'utilisateur du 07/12/2026 (DECISIONS, ligne du 07/12, points 1 à 6).

## Besoin
1. Sans photo, une journée ne passe pas « Terminé » ; rien n'est bloqué.
2. « L'appel » devient « Présence » ; « Modifier l'appel » devient « Modifier ».
3. Les justificatifs ne se joignent qu'une fois la présence enregistrée (validée) ; le bloc enregistré se
   replie seul, avec « Voir » (consultation, où l'on joint les justificatifs) à gauche de « Modifier ».
4. En consultation, une ligne par stagiaire (statut + justificatif) ; « Corriger l'appel » est remplacé par
   « Enregistrer », désactivé tant que rien n'a changé.
5. Un clic hors du bloc enregistre et replie.
6. Note des photos réécrite en une phrase claire.

## Existant
- `utils/journees.js` `statutJour` : appel + trois textes ; les photos n'y comptent pas (choix antérieur).
  `blocsDuJour` (vérification du rapport) les exige déjà.
- `components/cr/BlocAppel.jsx` + `hooks/useAppelDuJour.js` : avant validation, chaque choix part seul
  (envoi automatique, reprise réseau) ; « Valider l'appel » fige l'appel ; une correction passe par
  « Corriger l'appel » + motif ; un justificatif part dès qu'on le choisit.
- API `appel.py` : la correction d'un appel validé **exige un motif** (≥ 3 caractères, trace en ajout seul).

## Options pour « Enregistrer désactivé tant que rien n'a changé »
| Option | Pour | Contre |
|---|---|---|
| A. Tout passe par « Enregistrer » (statuts et justificatifs mis en attente, motif supprimé) | Un seul geste | Casse la trace d'audit exigée par l'API ; change le serveur |
| B. Justificatifs mis en attente à l'écran jusqu'à « Enregistrer » ; motif gardé pour un statut modifié après validation | Respecte l'API et l'audit ; répond au besoin | Fichiers gardés en mémoire jusqu'à l'envoi |
| C. Garder l'envoi immédiat des justificatifs | Rien à changer | Ne répond pas au point 4 |

**Choix : B.** Front seul, sans migration ni changement d'API.

## Conception retenue
- **Photos** : `statutJour` compte un bloc « photos » ; quand seul ce bloc manque, la journée reste
  « En cours » (échelle unique) avec le libellé « Photos à ajouter » (`libelleEtatJour`), sur la page du jour, le
  sommaire et la page du compte rendu. Note : « Vous pourrez les ajouter plus tard · exigées pour le rapport ·
  N au plus ».
- **Avant enregistrement** : inchangé (choix envoyés seuls) ; bouton « Enregistrer la présence » (confirmation).
- **Après enregistrement** : bloc replié, boutons « Voir » puis « Modifier » (si le compte peut corriger).
  - *Voir* : une ligne par stagiaire — avatar, nom/pays, statut, action justificatif (« Justifier » ou nom du
    fichier choisi / lien vers celui enregistré, « Retirer »). Les ajouts/retraits attendent « Enregistrer » ;
    « Annuler » (affiché dès qu'un justificatif est en attente) les oublie et replie le bloc. En vue Voir,
    « Modifier » remplace « Voir » ; un compte en lecture seule a « Replier ».
    L'assistant garde l'envoi immédiat des justificatifs (option `differe` du hook réservée au bloc).
  - *Modifier* : segments + motif (obligatoire, règle serveur) + « Enregistrer » ; « Annuler ».
  - « Enregistrer » désactivé sans changement. Après succès : bloc replié.
- **Clic ou focus hors du bloc** (`pointerdown` / `focusin` sur le document, hors du bloc, hors dialogue et
  barre de défilement, pas pendant un envoi ; décision `issueFermeture`) : enregistre si quelque chose a changé
  et que c'est enregistrable (motif présent pour un statut), puis replie ; sinon message et le bloc reste
  ouvert. Quand les justificatifs partent ou que le motif manque, le clic lui-même est retenu (un lien ne
  quitte pas la page) ; fermer l'onglet avec des changements non enregistrés demande confirmation au
  navigateur. Limite connue : un second clic sur un lien (ou Tab puis Entrée) quitte la page interne sans
  confirmation et la modification sans motif est perdue ; un blocage de navigation côté routeur n'est pas prévu.
- **Justificatif** : annuler un fichier choisi par-dessus un retrait demandé revient au retrait ; un retrait en
  attente ne s'annule pas ligne par ligne (seul l'« Annuler » du pied l'oublie).

## Impacts et risques
- Données / API / sécurité : aucun changement (mêmes appels, Cerbos inchangé).
- Un retrait de justificatif mis en attente passe toujours par une confirmation au moment de « Retirer ».
- Risque : clic hors du bloc pendant un dialogue — exclu par le code ; pendant le sélecteur de fichier — sans
  effet (fenêtre native, aucun événement dans la page).
