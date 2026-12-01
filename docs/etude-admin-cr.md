# Étude : écrans d'administration du module des comptes rendus (D3, D4)

Point 3 de `docs/CHECKLIST_2-12.md`. Présenté et accepté le 01/12/2026.

## Besoin

L'administrateur tient la base sans l'équipe technique : import du référentiel, correction des
sessions, déverrouillage et historique d'un compte rendu, journal des erreurs (D3, `admin_referentiel`
et `superadmin`) ; gestion des comptes (D4, `superadmin` seul). Contrôle par le serveur (Cerbos),
tests de refus pour chaque règle.

## Existant

| Besoin | Serveur | Écran |
|---|---|---|
| Import du référentiel | `POST cr-donnees/referentiel/import` (essai à blanc ; `appliquer=1`) — `api/comptes_rendus/referentiel.py:426` | aucun |
| État du référentiel | `GET cr-donnees/referentiel/etat` | utilisé par `web/src/data/sessionsReferentiel.js` |
| Déverrouillage | `DELETE cr-donnees/brouillons/<id>/verrou` (action `deverrouiller`, tracé) — `api/comptes_rendus/views.py:421` | aucun |
| Historique | `GET cr-donnees/brouillons/<id>/historique` (exige `read`) — `views.py:478` | panneau dans la rédaction |
| Journal des erreurs | `GET/POST cr-donnees/erreurs` — `views.py:707` | `web/src/pages/JournalErreurs.jsx` (superadmin) |
| Correction d'une session | `GET` seul — `referentiel.py:387` | aucun |
| Comptes | profils dans `PROFILS_LOCAUX` (JSON), mots de passe dans `COMPTES_LOCAUX` (SQLite, table `comptes`, colonne `profil` inutilisée) ; commande `mot_de_passe` | aucun |

Règles d'accès (`cerbos/policies/resource_policies/comptes_rendus/`) : `referentiel` importer/modifier
pour `admin_referentiel` seul ; `compte_rendu_journal` lecture `superadmin` seul ; `compte_rendu`
`deverrouiller` pour `admin_referentiel`, sans lecture.

## Choix retenus

- Menu « Administration » dans la barre du portail, visible pour `admin_referentiel` et `superadmin` ;
  le serveur reste seul juge.
- **A** — `admin_referentiel` voit la liste des comptes rendus partagés (session, auteur, verrou) et
  leur historique, **sans le contenu** : nouvelle action dédiée, pas de `read` sur `compte_rendu`.
- **B** — Au réimport, le référentiel l'emporte sur une correction à la main ; l'écran de correction
  l'annonce.
- **C** — Livraison par tranches : 1, 2, 3, 5 d'abord, 4 en dernier si le temps manque.
- Comptes : profils écrits dans la colonne `profil` de `COMPTES_LOCAUX` ; `PROFILS_LOCAUX` reste lu
  en repli pour les comptes existants (la base prime). Mot de passe tiré au hasard, affiché une fois,
  jamais envoyé. Aucun compte supprimé : désactivation seule.
- Bouton « Commencer » retiré pour `admin_referentiel` (il n'est pas auteur).

## Tranches

1. Menu Administration + écran d'import du référentiel ; « Commencer » masqué à `admin_referentiel`.
2. Journal des erreurs ouvert en lecture à `admin_referentiel` (Cerbos + tests de refus).
3. Comptes rendus verrouillés : liste, déverrouillage, historique (choix A).
4. Sessions : recherche, correction libellé / dates / formateurs / stagiaires, code figé, trace (choix B).
5. Comptes (`superadmin`) : création, rôles, désactivation, nouveau mot de passe.

## Risques

- Profils en deux endroits pendant la transition : règle unique « la base prime », testée.
- Ouverture de droits : chaque action nouvelle a son test de refus (formateur, lecteur, sans rôle).
- Correction d'une session venue du fichier : si la date de début change puis que l'ancien fichier
  est réimporté, la session revient en double (clé numéro + début). L'écran demande de corriger
  aussi le fichier source.

## Tranche 4 — règles de correction des sessions

- Réservée à `admin_referentiel` (Cerbos `referentiel:modifier`) ; le superadmin ne la voit pas.
- Numéro figé. Modifiables : formation rattachée, libellé (seulement sans formation), lieu, pays,
  dates (fin ≥ début, 5 jours au plus, pas de doublon numéro + début).
- Dates gelées dès qu'un compte rendu ou un appel existe sur la session.
- Session venue du planning : il fait foi ; seuls les stagiaires se corrigent ici.
- Formateurs : ajout, rattachement à un compte, case « externe », retrait.
- Stagiaires : ajout ; retrait seulement s'ils ne sont cités par aucun compte rendu ni appel,
  sinon on les marque absents.
- Chaque changement effectif est tracé (`CorrectionSession`, en ajout seul, gardé même si la
  session disparaît) et affiché en bas de la fiche.
- Concurrence : chaque écriture verrouille d'abord la ligne de la session (`verrouiller_session`),
  comme l'appel ; deux ajouts simultanés finissent en 409 `doublon`, pas en erreur.
- L'écran avertit : réimport après correction du début (seconde session), CR déjà créés qui gardent
  leur copie, accès au CR partagé qui suit les formateurs rattachés. Revue : `docs/revues/t4-sessions.md`.
