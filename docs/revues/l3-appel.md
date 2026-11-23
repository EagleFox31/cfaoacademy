# Revue de code — appel quotidien (L3, CR-35)

Revue du lot L3 avant commit (API `comptes_rendus/appel.py`, écran `web/src/pages/AppelQuotidien.jsx`).
Statuts : `corrigé`, `différé` (raison et emplacement), `rejeté` (raison).

| N° | Emplacement | Classe d'erreur | Correction | Statut |
|----|-------------|-----------------|------------|--------|
| A1 | `web/src/pages/AppelQuotidien.jsx` (effets de chargement) | État d'erreur jamais remis à zéro | `erreurPage` est remis à zéro au début de chaque chargement (session, jour) : après une erreur passagère, changer de jour réaffiche l'appel. | corrigé |
| A2 | `api/comptes_rendus/appel.py` (`peut_faire`), `AppelQuotidien.jsx`, `Accueil.jsx` | Droit refusé par le serveur mais proposé à l'écran | Les lectures renvoient `peutFaire` (demande Cerbos `faire_appel`). Sans ce droit (lecteur, superadmin), l'écran est en lecture seule : pas de boutons, pas de barre, pas de reprise de saisie locale. Sur l'accueil, la carte dit « Voir l'appel » aux comptes sans rôle de formateur ni d'administrateur du référentiel. | corrigé |
| A3 | `api/comptes_rendus/appel.py` (`aujourdhui`), `config/settings/base.py` | Date du jour prise dans le fuseau du serveur (UTC) | Réglage `CR_FUSEAU_APPEL`, par défaut `Africa/Douala` (**à valider**) ; la date du « jour à venir » est prise dans ce fuseau. | corrigé |
| A4 | `api/comptes_rendus/appel.py` (`appel_json`, validation) | Donnée du référentiel ignorée (stagiaire marqué absent) | Un inscrit marqué absent de la session arrive « Absent » dans l'appel (modifiable) et ne compte plus parmi les restants (écran et liste des jours) ; à la validation, son statut « Absent » est écrit s'il n'a rien d'autre. Défaut **à valider**. | corrigé |
| A5 | `api/comptes_rendus/appel.py` (`jours_d_appel`) | Cas limite divergent de `jours_retenus` | Une session faite seulement de week-end garde ses jours de calendrier, comme le compte rendu : au moins un jour d'appel. | corrigé |
| A6 | `web/src/pages/AppelQuotidien.jsx` (`valider`) | Message d'échec trompeur | Si l'enregistrement passe mais la validation échoue, le message dit que les choix sont enregistrés et que l'appel n'est pas validé. | corrigé |
| A7 | `api/comptes_rendus/appel.py` (`AppelsListe`) | Compteur incohérent avec la liste affichée | Pour un jour validé, `inscrits` compte la liste de ce jour-là, pas le référentiel actuel. | corrigé |
| A8 | `api/comptes_rendus/tests/conftest.py` (règle `lire_appel`) | Continuation de ligne perdue | Retour à la ligne rétabli. | corrigé |

Preuves : pytest 507, vitest 235, build /cr/ OK, Playwright téléphone 390 px sur l'essai : 21/21.
