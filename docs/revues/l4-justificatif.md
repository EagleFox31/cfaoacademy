# Revue de code — correction d'appel et justificatifs (L4)

Revue du lot L4 (ae8a075) avant mise à l'essai : API `comptes_rendus/appel.py`, modèles, migration 0007,
écran `web/src/pages/AppelQuotidien.jsx`.
Statuts : `corrigé`, `différé` (raison et emplacement), `rejeté` (raison).

| N° | Emplacement | Classe d'erreur | Correction | Statut |
|----|-------------|-----------------|------------|--------|
| J1 | `api/comptes_rendus/appel.py:210` (`AppelDetail.put`), `AppelQuotidien.jsx:331` | Donnée qui survit à la règle qui l'autorisait | Enregistrer un statut qui n'est plus un retard ni une absence retire le justificatif et le trace dans l'historique (`action: retire`, `statut`). La correction d'un appel validé fait de même pour tout statut non justifiable (plus seulement « présent »). À l'écran, « Joindre » est masqué tant qu'un changement de statut n'est pas enregistré. | corrigé |
| J2 | `api/comptes_rendus/appel.py:376` (`AppelJustificatif.put`) | État impossible à atteindre (stagiaire marqué absent sans ligne d'appel) | Pour un inscrit marqué absent de la session, le dépôt crée l'appel s'il manque et sa ligne « Absent » (appel non validé) ; la révision ne bouge pas. | corrigé |
| J3 | `AppelQuotidien.jsx:57` (`surCeJour`) et tous les gestionnaires d'envoi | Réponse tardive appliquée au mauvais jour | Chaque envoi (enregistrer, valider, corriger, joindre, retirer) note le jour affiché ; une réponse arrivée après un changement de jour ne touche plus l'écran (appel, message, saisie, mode correction). La saisie locale envoyée est oubliée pour son propre jour. | corrigé |
| J4 | `api/comptes_rendus/appel.py:408`, `web/src/utils/appelQuotidien.js` (`MESSAGES`) | Erreur générique réinterprétée par l'écran | Le serveur renvoie 409 `sans_statut` quand la ligne manque ; l'écran traduit ce code dans le dictionnaire commun, un 404 garde son sens (introuvable). | corrigé |
| J5 | `api/comptes_rendus/appel.py:376` | Travail lourd sous verrou / fichier orphelin | L'image est décodée et écrite avant de prendre le verrou de l'appel ; un dépôt refusé efface l'image qu'il vient d'écrire. | corrigé |
| J6 | `api/comptes_rendus/appel.py:335` (`_retirer_justificatif`, `_liberer`) | Donnée médicale laissée sur le disque | Retirer, remplacer ou rendre non justifiable un justificatif efface son image après validation de la transaction, sauf si une autre ligne d'appel ou une photo de compte rendu (`Photo`) la désigne (stockage par empreinte). Remplace la décision « aucune purge » (étude § 17). | corrigé |
| J7 | `api/comptes_rendus/models.py:307`, migration 0007 | Trace « ajout seul » effacée par cascade | `HistoriqueAppel.appel` passe à `SET_NULL` ; la session et le jour sont recopiés dans la trace, qui survit à la suppression de l'appel. | corrigé |
| J8 | `api/comptes_rendus/appel.py:295` | Borne côté écran seulement | Motif limité à 500 caractères côté serveur (400 `motif`), comme le champ de saisie. | corrigé |

Preuves : pytest 562, vitest 247, build /cr/ OK, `makemigrations --check` sans changement.

## Contre-revue (passe 2, 23/11/2026) — conforme avec réserves, toutes levées le 23/11

J1, J2, J3, J5, J7, J8 clos. **J4 et J6 rouverts.** Correction à faire en une seule passe (plafond atteint :
s'il reste un bloquant ensuite, agent architecte).

| N° | Emplacement | Classe d'erreur | Correction prévue | Statut |
|----|-------------|-----------------|-------------------|--------|
| J4b | `appel.py:385/388/392/436`, `referentiel.py:60` `_erreur`, `appelQuotidien.js:42` | Erreur générique réinterprétée par l'écran | Codes `introuvable` (inscrit ou justificatif absent ; le retrait en 404 renvoie aussi l'appel) et `image` (attendue / illisible) + messages dans `MESSAGES` | corrigé : `_erreur(…, motif)` ; tests `les_refus_du_justificatif_portent_un_code` + vitest |
| J6b | `models.py` (`Presence.appel` CASCADE) | Donnée médicale laissée sur le disque | Signal `post_delete` sur `Presence` → `on_commit(_liberer)` ; test de suppression de session | corrigé : `post_delete` (`apps.ready`) ; test `supprimer_la_session_efface_l_image…` |
| N1 | `appel.py:344` `_liberer`, `views.py:436` | Course vérification/effacement sur stockage par empreinte | Après validation d'un dépôt (appel) ou d'un envoi (photo CR) : si `photos._chemin(ident)` manque, réécrire depuis les octets gardés | corrigé : `_garantir` (appel) et réécriture dans `PhotoEnvoi` ; test `un_effacement_concurrent…` |
| N2 | `appel.py:341/413/418` | Erreur fichier après validation → 500 | `unlink` sous `try/except OSError` (journal) | corrigé ; test `un_echec_d_effacement…` |
| N3 | `appel.py:376-430` | Fichier orphelin sur exception imprévue | `try/except` autour du bloc atomic : `_liberer(ident)` puis relancer | corrigé (`put` → `_joindre` sous `try`) ; test `une_exception_imprevue…` |
| N4 | `AppelQuotidien.jsx:172/183, 189/200` | Réponse tardive appliquée au mauvais jour | `justifEnCours` remis à null seulement si `ici()` ; remis à null au changement de jour | corrigé |
| N5 | `AppelQuotidien.jsx:57` `surCeJour` | Clé de jour réutilisée après aller-retour | Compteur de génération incrémenté à chaque chargement de jour | corrigé (`generation`) |
| N6 | `appel.py:57` `_statut`, `:218` | Statut stocké ≠ statut affiché | Juger le statut effectif (`""` + inscrit absent = absent) pour retirer / accepter un justificatif | corrigé : `_effectif` (enregistrer, corriger, déposer) ; test `une_ligne_vide_d_un_absent…` |
| N7 | `tests/test_appel_correction.py:269` | Nom de test faux | Renommer (`…_sans_statut_est_refuse`) | corrigé (`test_un_depot_sans_statut_est_refuse`) |
| N8 | migration 0007 modifiée sur place | Migration réécrite | Acceptable (ae8a075 jamais poussé ; essai migré avec la version finale) ; vérifier qu'aucune autre base n'a l'ancienne 0007 | vérifié : 0007 jamais poussée ni en prod ; seul l'essai l'a, migré avec la version finale |

Hors diff, accepté : photos anciennes de brouillon sans ligne `Photo` ne peuvent coïncider avec un justificatif
que si les octets JPEG sont identiques (empreinte) — risque négligeable, noté.

Preuves après passe 2 : pytest 568, vitest 247, build /cr/, essai redéployé, Playwright 390 px `appel_l4_mobile.py` 21/21.
