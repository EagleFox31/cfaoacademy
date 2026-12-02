# Étude — reprise des anciens comptes rendus (point 8, D10)

## Besoin
Les comptes rendus écrits avant le référentiel ne sont liés à aucune session. D10 : essai à blanc et rapport d'abord,
puis reprise. Un compte rendu repris est rattaché à la session de même code et mêmes dates, sinon marqué
« hors référentiel ». Il garde son auteur, son statut et son contenu.

## Existant
- Les anciens brouillons sont déjà dans la base du service (`importer_flask`, `reprise.sh`).
- Le rattachement d'un compte rendu partagé = `Brouillon.session` + `sessionId` dans le contenu (migration 0005).
  L'étude du référentiel (§ 9) prévoyait un modèle `CompteRendu`, abandonné au cadrage du lot L2 (§ 15) : la reprise s'appuie sur ce lien.
- `referentiel.reimposer` reconnaît les stagiaires par identifiant ou par nom ; il lève une erreur pour un non-inscrit.

## Options
| Option | Pour | Contre |
|---|---|---|
| Rattacher par code et dates seulement | Simple | Un stagiaire non inscrit bloquerait ensuite chaque enregistrement du formateur |
| **Code, dates, session libre, stagiaires reconnus ; sinon hors référentiel avec motif** | Rien n'est rattaché au hasard ; le formateur continue sans erreur | Plus de cas hors référentiel à traiter à la main |
| Écran administrateur de rattachement manuel | Traite les cas restants | Hors délai du 2/12 |

## Choix
Commande `reprendre_comptes_rendus` (module `comptes_rendus/reprise.py`) :
- sans option : essai à blanc, rapport à l'écran (`--rapport FICHIER` pour le JSON) ;
- `--appliquer` : rattache (`session`, `sessionId`) ou pose `horsReferentiel` + motif ; auteur, statut, textes et
  notes inchangés ; la révision avance pour que la copie périmée d'un poste cède la place (409, comme tout conflit) ;
- `--annuler RAPPORT` : défait un rapport appliqué.

Motifs « hors référentiel » : code ou dates manquants ; aucune session ; plusieurs sessions possibles ; session déjà
pourvue ; plusieurs anciens comptes rendus pour la même session (aucun choix automatique) ; stagiaire non inscrit.
Les comptes rendus hors catalogue et déjà liés ne sont pas examinés. La carte affiche « Hors référentiel » et le motif.

## Impacts
- Données : aucune migration ; seuls `sessionId`, `horsReferentiel(Motif)` et `revision` changent ; réversible.
- Sécurité : commande d'exploitation, sans nouveau point d'entrée.
- Déploiement : sauvegarde, essai sur copie, lecture du rapport, application sur go explicite.

## Reste
Rattachement manuel à l'écran des cas hors référentiel : après le 2/12.
