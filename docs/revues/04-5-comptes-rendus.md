# Revue de code — service des comptes rendus (04-5)

Revue avant la mise en service du mode `local` pour les formateurs. Périmètre : `cfao-comptes-rendus/api`
(authentification, brouillons, rendus, tâches de fond) et la synchronisation des brouillons de l'interface du module
(`cfao-comptes-rendus/web/src/utils/brouillonsCompteRendu.js`).

Statuts : `corrigé`, `différé` (raison et emplacement), `rejeté` (raison).

| N° | Emplacement | Classe d'erreur | Correction | Statut |
|----|-------------|-----------------|------------|--------|
| F1 | `comptes_rendus/stockage.py:41`, `cfao-comptes-rendus/web/src/utils/brouillonsCompteRendu.js:337` | Règle arbitrée par l'horloge d'un poste | Une suppression retient la révision supprimée (`Suppression.revision`, migration 0002). Une copie déjà numérotée ne fait plus revenir le brouillon, quelle que soit sa date ; une copie jamais enregistrée (révision 0) est gardée. Sans révision connue (suppression ancienne), la date départage encore. Même règle côté module (`revisionsSupprimees`). | corrigé |
| F2 | `comptes_rendus/views.py:91` | Ressource lue par identifiant sans contrôle du propriétaire | `_photos_a_soi` retire des valeurs d'aperçu, de document et de rapport (pages et voisines) toute photo qui n'appartient pas au compte connecté. Contrôle sur la copie des données : 108 photos citées, toutes à leur auteur. | corrigé |
| F3 | `core/auth/oidc.py:27`, `config/settings/base.py` | Contrôle de sécurité facultatif | L'audience OIDC est toujours vérifiée ; le mode `integrated` refuse de démarrer sans `OIDC_AUDIENCE`. | corrigé |
| F4 | `config/settings/base.py:116`, `requirements.txt:1` | Verrou sans effet sur le moteur utilisé | `select_for_update` ne fait rien sous SQLite : transactions `IMMEDIATE` (verrou d'écriture dès le début), avec une attente de 20 s. Rouvert en passe 2 : l'option `transaction_mode` exige Django 5.1, `requirements.txt` est passé à `Django>=5.1,<5.2`. | corrigé |
| F5 | `rendu/service.py:606`, `rendu/service.py:643` | Cache dont la clé ignore une entrée ; cache jamais purgé | La clé d'un aperçu inclut la taille et la date des photos citées ; les aperçus inutilisés depuis 7 jours sont effacés (au plus une fois par heure), un aperçu servi est rafraîchi. Rouvert en passe 2 : le ménage couvre aussi les images de classeurs (`classeurs/*.png`). | corrigé |
| F6 | `docs/MODULE_RAPPORTS_FORMATEUR.md` (Identité des formateurs) | Mode `integrated` incomplet côté module | L'interface du module ne suit pas le renvoi de connexion et la passerelle n'envoie pas de jeton Bearer tant que le BFF oauth2-proxy n'est pas activé. | différé : hors du déploiement `local` ; dépend de l'activation du BFF de la plateforme (documenté dans le module et la passation) |
| F7 | `comptes_rendus/taches.py:23` | Ressource non bornée | Rapports en tâche de fond limités à deux à la fois (`ThreadPoolExecutor`), connexion à la base refermée après chacun. | corrigé |
| F8 | `core/auth/comptes.py:68` | Compteur lu puis réécrit hors verrou ; table qui grossit sans fin | L'essai est compté avant le calcul de l'empreinte (des envois simultanés ne dépassent plus la limite), remis à zéro par un succès ; les identifiants sans essai depuis une minute sont oubliés. Connexions SQLite refermées. | corrigé |
| F9 | `comptes_rendus/views.py:57`, `comptes_rendus/taches.py` | Détail interne renvoyé au navigateur | Les échecs de rendu et de production renvoient un message générique ; la cause reste dans le journal du service. Rouvert en passe 2 : la rédaction (`views.py:436`) et le refus d'un jeton OIDC (`core/auth/oidc.py:50`) renvoient aussi un message fixe. | corrigé |
| F10 | `comptes_rendus/stockage.py:95` | Numérotation qui recule | Un brouillon recréé après une suppression repart après la révision supprimée. | corrigé |

## Contre-revue (passe 2)

Vérification des écarts ci-dessus et du diff de correction. F4, F5 et F9 rouverts puis corrigés (voir leur ligne).

| N° | Emplacement | Classe d'erreur | Correction | Statut |
|----|-------------|-----------------|------------|--------|
| N1 | `management/commands/importer_flask.py:120` | Règle de suppression non appliquée par un chemin d'écriture | Un réimport ne fait plus revenir un brouillon supprimé dans le nouveau service après sa dernière modification. | corrigé |
| N2 | `cfao-comptes-rendus/web/src/utils/brouillonsCompteRendu.js:156` | Règle de suppression non appliquée par un chemin d'écriture | Une saisie en cours sur un brouillon supprimé ailleurs repart en révision 0 (nouveau brouillon) au lieu d'être perdue. | corrigé |
| N3 | `cfao-comptes-rendus/web/src/utils/brouillonsCompteRendu.js:348` | Nettoyage partiel de l'état local | Un brouillon effacé par la synchronisation est oublié comme par `oublier` (envois en attente, révisions, vus). | corrigé |
| N4 | `keycloak/config/cfao-realm.yaml` | Mode `integrated` incomplet | Aucun mappeur d'audience `cfao-comptes-rendus` dans le realm. | différé avec F6 : mode `integrated` non utilisé par ce déploiement |
| N5 | ce registre | Renvoi de ligne | Les emplacements cités ont été revérifiés sur le code final. | corrigé |
| N6 | `.env.example:19`, `cfao-comptes-rendus/.env.example:22`, `docker-compose.yml` | Documentation contraire au code | L'audience est indiquée obligatoire en mode intégré ; défaut compose `cfao-portal`. | corrigé |
| N7 | `comptes_rendus/taches.py:23` | Tâches perdues à l'arrêt | Les fils du pool ne sont pas des démons : un arrêt normal attend la file. Un arrêt forcé perd les tâches en cours, qui finissent en « production interrompue » au bout d'une heure ; le formateur relance. | rejeté : comportement voulu, sans perte de données |
| N8 | `comptes_rendus/tests/test_rapports_fond.py` | Contrôle sans test sur certaines routes | Filtre des photos testé sur `/apercu/rapport` et `/apercu/document`. | corrigé |
| N9 | `cfao-core`, `cfao-operations` | Contrôle de sécurité facultatif | Audience OIDC facultative dans les autres services de la plateforme. | différé avec F6 : hors du service des comptes rendus |
| N10 | `rendu/service.py:690` | Fichier lu après un contrôle d'existence | Un aperçu effacé par le ménage entre le contrôle et l'usage est simplement reproduit. | corrigé |

Risque de transition assumé : une copie locale d'avant la bascule (révision 0) d'un brouillon supprimé après la bascule peut le faire revenir. C'est une réapparition, jamais une perte.

Tests ajoutés pour chaque écart corrigé (pytest du service, vitest du module).

## Audit du groupe 1 (30/11/2026)

Périmètre : g1–g8 (barème et bascule Points/%, fin bornée à 5 jours ouvrés, filtres des listes, % d'avancement pondéré,
lecteur des comptes rendus, nettoyage). Chemins relatifs à `cfao-comptes-rendus/` sauf mention.

| N° | Emplacement | Classe d'erreur | Correction | Statut |
|----|-------------|-----------------|------------|--------|
| B1 | `web/src/pages/TrainerReportsEnCours.jsx`, `web/src/utils/filtresSessions.js:18` | Donnée de forme différente selon la source (objets `{nom}` du référentiel, texte en démo) | Toutes les listes passent par `formateursDeSession`, qui lit `formateurs[].nom` ou `formateur` ; test sur les deux formes (`filtresSessions.test.js`). | corrigé |
| B2 | `api/comptes_rendus/referentiel.py` (statut), `web/src/components/compte-rendu/PhaseVerification.jsx` | Deux règles pour un même état (écran et serveur) | « Terminé » suit `termineLe`, posé par l'écran ; le % du serveur reste indicatif. Décision dans `docs/DECISIONS.md` (30/11). Test : un compte rendu terminé l'emporte sur un brouillon plus rempli. | corrigé |
| I1 | `api/comptes_rendus/referentiel.py` (`_baremes`) | Entrée non validée (booléen, infini, texte « 1e1 ») | Seules les clés des barèmes connus sont lues ; une valeur douteuse cède au barème par défaut. Test `test_un_bareme_douteux_cede_au_bareme_par_defaut`. | corrigé |
| I2 | `cerbos/policies/…/compte_rendu_photo.yaml`, `compte_rendu_rendu.yaml`, `api/comptes_rendus/views.py` | Règle d'accès sans test négatif | Policies et tests Cerbos du lecteur (photo, rendu, verrou, partage) ; tests API : photo, rédaction, PUT hors catalogue, verrou → 403 ; la suppression par un lecteur exige désormais 403. Règles reprises dans le PDP de test (`conftest.py`). | corrigé |
| I3 | `api/comptes_rendus/views.py` (`_d_un_autre`, liste), `web/src/utils/brouillonsCompteRendu.js`, `web/src/pages/TrainerReportNew.jsx` | Écriture permise par un rôle de lecture cumulé à un rôle de formateur | Le serveur refuse le PUT et le DELETE d'un id tenu par un autre propriétaire (hors équipe technique) et renvoie `consultation` ; l'écran ouvre ces comptes rendus en lecture seule, ne les envoie pas et masque la corbeille. Tests API et vitest. Un formateur pur reçoit aussi 403 au lieu de 400 sur l'id d'un autre (`test_referentiel_brouillon.py`). | corrigé |
| I4 | `web/src/pages/TrainerReportsEnCours.jsx`, `web/src/pages/TrainerReportNew.jsx` | Action proposée à un rôle qui ne peut pas la faire | Le lecteur ne voit plus les cartes « À rédiger » ; ouvrir une session sans compte rendu lui affiche un message au lieu d'un compte rendu vierge. L'accueil masquait déjà cette priorité. | corrigé |
| I5 | `docs/etude-referentiel-formations.md` (§ 7, § 12, tableaux), `docs/DECISIONS.md` | Document qui contredit le code | Étude mise à jour (pondération appliquée, « information de session absente » non comptée, statut selon `termineLe`) ; quatre décisions du 30/11 écrites. | corrigé |
| M1 | `docs/recette/cahier-recette-04-5.md` (R7.1) | Résultat attendu inexact | « reviennent à l'identique » → « reviennent au dixième près ». | corrigé |
| M2 | `web/src/utils/importEvaluation.js` (`note`, `brut`) | Arrondi différent de la saisie | Notes importées (brutes et TP) au dixième, virgule décimale, comme à la saisie. Test dans `exportResultats.test.js`. | corrigé |
| M3 | `api/comptes_rendus/views.py` (`_noms_formateurs`) | Fichier relu à chaque élément d'une liste | Profils locaux lus une fois par requête. | corrigé |
| M4 | `api/comptes_rendus/views.py` (`_noms_formateurs`) | Nom vide hors profils locaux | Repli sur le formateur saisi dans le compte rendu. Le nom porté par le jeton n'est connu que pour l'utilisateur connecté, pas pour l'auteur d'un autre compte rendu ; l'id n'est pas affiché. Test API. | corrigé |
| M5 | `api/comptes_rendus/views.py` (liste) | Copie non rattachée qui perd les données de l'original | La copie de l'équipe technique (sans session) porte les formateurs de la session de l'original du même id. Test API. | corrigé |
| M6 | `web/src/components/compte-rendu/PhaseSession.jsx` (`finBornee`) | Message recalculé au lieu de la valeur imposée | Le message affiche la fin enregistrée (`brouillon.fin`). | corrigé |
| M7 | 30 fichiers modifiés | Fins de ligne | `core.autocrlf=true` : Git stocke en LF à l'indexation ; le diff ne réécrit aucun fichier entier (vérifié par `git diff --stat`). | rejeté : avertissement sans effet sur le dépôt |
| M8 | `frontend/public/catalogues/training-catalog.json` | Fichier hors périmètre dans le lot | Exclu des commits du groupe 1. | corrigé (hors lot) |

### Contre-revue (passe 2, dernière) du 30/11/2026

Les 15 écarts du registre ci-dessus ont été vérifiés. La contre-revue a relevé les écarts restants ou nouveaux suivants.

| N° | Emplacement | Classe d'erreur | Correction | Statut |
|----|-------------|-----------------|------------|--------|
| C1 | `web/src/utils/brouillonsCompteRendu.js` (liste, `enregistrer`) | Deux règles pour un même état (B2) | Dans le module, « Terminé » suit `termineLe`. `termineLe` est retiré dès qu'une page redevient à remplir : le serveur suit donc la même règle. Décision complétée dans `docs/DECISIONS.md`. Tests dans `brouillonsTermine.test.js` (pages remplies sans PowerPoint, PowerPoint produit, page vidée ensuite). | corrigé |
| C2 | `api/comptes_rendus/views.py` (`_ordre_de_lecture`, liste, `get`) | Copie non rattachée (M5) | Le lecteur lit l'original (ordre `pk`). Seul le superadmin lit sa copie la plus récente. Test API pour `lect` et pour `fl`. | corrigé |
| C3 | `web/src/utils/roles.js` (`ECRIVAINS`) | Action proposée à un rôle qui ne peut pas la faire (I4) | `admin_referentiel` est retiré des rôles qui écrivent. Test : lecteur + admin_referentiel ne fait que lire. | corrigé |
| C4 | `api/comptes_rendus/views.py` (`_noms_formateurs`) | Donnée de forme différente selon la source (B1) | Le nom d'un formateur connu vient de son profil, avec ou sans session. `nom_fichier` ne sert qu'en dernier recours, et les doublons sont retirés. Test `test_un_formateur_porte_le_meme_nom_avec_ou_sans_session`. | corrigé |
| C5 | `PLATFORM_ROLES.md`, `docs/DECISIONS.md` | Document qui omet le code (I5) | Ligne `lecteur_cr` ajoutée, avec son cumul avec un rôle formateur. Décision « formateur + lecteur : consultation seule des comptes rendus des autres » ajoutée. | corrigé |
| C6 | `web/src/pages/Accueil.jsx`, `TrainerReportsEnCours.jsx`, `components/compte-rendu/CarteCompteRendu.jsx` | Action proposée à un rôle qui ne peut pas la faire (I4) | Libellés en lecture seule (« Consulter ») pour le lecteur et pour une carte en consultation. | corrigé |
| C7 | `web/src/utils/importEvaluation.js` (`differe`) | Comparaison sur le texte au lieu de la valeur (M2) | Remplacements comptés sur `lireNote` : « 14.5 » = « 14,5 », « 12,0 » = « 12 ». Test dans `exportResultats.test.js`. | corrigé |
| C8 | `api/comptes_rendus/views.py` (`_partages`) | Lecture répétée par élément (M3) | `select_related("session")` + `prefetch_related("session__animations")`. | corrigé |
| C9 | `api/comptes_rendus/views.py` (`_d_un_autre`) | Mise en forme | Espaces parasites retirés. | corrigé |
| C10 | `core/auth/identity.py` et 4 appelants | Import d'une fonction privée | `_profils_locaux` renommé `profils_locaux` (public) ; aucune occurrence de l'ancien nom ne reste. | corrigé |
| C11 | `web/src/utils/roles.js`, `lib/auth.jsx`, `brouillonsCompteRendu.js`, `formateurParDefaut.js` | Valeur en dur répétée | Clé exportée une fois (`CLE_PROFIL`). Les modules lisent `profilRetenu()`. | corrigé |
| C12 | `web/src/utils/filtresComptesRendus.js`, `filtresSessions.js` | Deux lecteurs pour une même forme (B1) | Un seul lecteur, `formateursDeSession` : il accepte des noms ou des objets `{nom}`, avec repli sur `formateur`. `sansDoublon` n'existe plus qu'une fois. | corrigé |
| C13 | `docs/recette/cahier-recette-04-5.md`, `api/…/test_compte_rendu_partage_api.py` | Parcours sans cas de recette ni test | R7.7 (formateur + lecteur). Test API : le co-formateur lecteur écrit le compte rendu partagé. | corrigé |

Vérification après correction : vitest 308, pytest 618, Cerbos 483, build OK.
Plafond de deux passes atteint : aucun bloquant ne reste ouvert.

## Audit de fin de livraison 2/12 — point D13 (02/12/2026)

Audit exhaustif après la recette R1–R9 (cahier `docs/recette/cahier-recette-04-5.md`). Écarts numérotés A1–A13 pour ne pas les confondre avec les décisions D1–D15 de `docs/DECISIONS.md`.

| N° | Fichier | Classe | Correction | Statut |
|----|---------|--------|------------|--------|
| A1 | `api/comptes_rendus/sessions_admin.py` (`_auteur_protege`) | Action autorisée qui casse une donnée liée | L'animateur auteur du compte rendu de la session ne peut pas être retiré : 409 « auteur ». Le message s'affiche dans `SessionsAdmin.jsx` (`messageEchec`). Test dans `test_sessions_admin.py`. | corrigé |
| A2 | `api/comptes_rendus/reprise.py` (`examiner`) | Rattachement qui retire la lecture à l'auteur | Un auteur qui n'anime pas la session reste hors référentiel, avec son motif. Test `test_un_auteur_qui_n_anime_pas_la_session_garde_son_compte_rendu`. | corrigé |
| A3 | `api/comptes_rendus/reprise.py` (`appliquer`, `annuler`) | Écriture sur un état lu plus tôt | `appliquer` reverrouille brouillon et session (`select_for_update`) et revérifie qu'elle n'est pas pourvue. `annuler` rend aussi `numeroSession` et l'écrivain d'avant. Deux tests. | corrigé |
| A4 | `docs/DECISIONS.md` (amendement D15 de D3 et D4) | Règle sans document | D3 : correction des sessions réservée à `admin_referentiel`, l'auteur ne peut pas être retiré. D4 : rôles attribuables (dont `admin_referentiel`, `superadmin`) ; un nouveau mot de passe ferme les sessions ouvertes. | corrigé |
| A5 | `core/auth/locale.py`, `comptes.py`, `identity.py`, `comptes_rendus/views.py` | Session qui survit à un changement de mot de passe | Le cookie signe `id|marque`, la marque dérivant de l'empreinte du mot de passe (mode local). Un ancien cookie est refusé : une déconnexion unique au déploiement. Test `test_un_nouveau_mot_de_passe_ferme_les_sessions_ouvertes`. | corrigé |
| A6 | `api/comptes_rendus/views.py` (`_fiches`) | Entrée sans borne | `LOTS_MAX = 60` fiches par envoi, au-delà 400. Test `test_refuse_plus_de_lots_que_le_plafond`. | corrigé |
| A7 | `appel.py`, `comptes_admin.py`, `referentiel.py`, `views.py`, `core/exceptions.py`, `core/middleware.py`, `core/auth/comptes.py`, `core/auth/identity.py` | Message affiché sans accents | Accents rétablis dans tous les messages destinés à l'utilisateur ; assertions de tests alignées (`test_rapports_fond.py`, `test_referentiel_brouillon.py`). | corrigé |
| A8 | `rendu/service.py`, `PanneauHistorique.jsx`, `SaisieCertification.jsx`, `SessionsAdmin.jsx` | Corrections relevées en recette | Corrigés avec leurs tests (`test_service.py`, `lieuAvecPays.test.js`). | corrigé |
| A9 | `web/src/components/compte-rendu/PhaseVerification.jsx` | Commentaire détaché de sa fonction ; nom de fichier mal formé | JSDoc replacés au-dessus de `nombreDePhotos` et `etatPage`, bloc orphelin retiré. `nomDeFiche` réduit les espaces internes. Test dans `fichesEnLot.test.js`. | corrigé |
| A10 | `test_planning_copie.py`, `fichesEnLot.test.js`, `test_service.py`, `Nav.rendu.test.js` | Nom de personne réelle possible dans un test | Remplacés par des noms fictifs (Fictive, Inconnu, Marie F., Jean I.). | corrigé |
| A11 | `api/conftest.py` (Kone, Zola) et tests `web/src/utils` (« Awa K. », « Awa Bello ») | Même classe que A10 | Différé : noms génériques antérieurs à 04-5, cités dans de nombreuses docstrings et attentes ; un renommage en masse risque de casser des tests sans gain fonctionnel. Consigné dans ce registre et dans la section « Différés » de `PASSATION.md`. | différé |
| A12 | `api/comptes_rendus/referentiel.py` (`ReferentielImport`) | Écart entre essai à blanc et application | Le fichier est relu à l'application : un fichier changé entre les deux n'est pas détecté par empreinte. Différé : import réservé à l'administrateur, qui choisit le fichier dans la même fenêtre ; l'application refait toutes les validations. Consigné dans ce registre et dans la section « Différés » de `PASSATION.md`. | différé |
| A13 | `PanneauHistorique.jsx` | Historique avant/après | Différé : anomalie mineure reportée à la recette (`docs/recette/cahier-recette-04-5.md`, R2.5 et bilan) ; consigné dans `PASSATION.md`. | différé |

Vérification après correction : pytest 795, vitest 377, build web OK.

### Contre-revue (passe 2, 02/12/2026)

Verdict : clos avec réserves, aucun bloquant. Écarts relevés, tous corrigés :

| N° | Fichier | Correction | Test |
|----|---------|------------|------|
| C1 | `reprise.py` (`annuler`) | L'écrivain d'avant ne revient que si personne n'a écrit depuis la reprise. | `test_apres_une_ecriture_tierce_l_annulation_garde_l_ecrivain_de_la_reprise` |
| C2 | `planning.py` (`_animations`) | La copie du planning ne retire ni ne réaffecte l'animation de l'auteur du compte rendu (avertissement au journal). | `test_l_auteur_du_compte_rendu_reste_animateur_malgre_le_planning` |
| C3 | ce registre | Différés A11–A13 réellement consignés (ici et dans `PASSATION.md`) ; A13 renvoie au cahier de recette. | — |
| C4 | `referentiel.py`, `views.py`, `core/authz/cerbos.py` | « non autorisée » accentué. | suite existante |
| C5 | `reprise.py` (`appliquer`) | Revérifie que l'auteur anime encore la session au moment d'appliquer. | `test_un_auteur_qui_n_anime_plus_la_session_a_l_application_n_est_pas_rattache` |
| C6 | `SessionsAdmin.jsx`, `utils/sessionsAdmin.js` | `lieuAvecPays` déplacé dans les utilitaires (JSDoc de nouveau collé à son composant). | `lieuAvecPays.test.js` |
| C7 | `utils/sessionsAdmin.js` | Pays comparé à la dernière partie du lieu, sans accents ni variante d'apostrophe (« Niger » ≠ « Nigeria »). | `lieuAvecPays.test.js` |
| C8 | `docs/DECISIONS.md` | D3 et D4 rendus à leur texte d'origine ; amendement daté D15. | — |
| C9 | `core/auth/locale.py` | Ancien cookie sans marque refusé en mode local ; marque ignorée en mode autonome. | `test_un_cookie_de_l_ancien_format_est_refuse_en_mode_local`, `test_en_mode_autonome_la_marque_du_cookie_est_ignoree` |
| C10 | `sessions_admin.py` (`_auteur_protege`) | Un doublon d'animation de l'auteur peut être retiré ; brouillons liés par `sessionId` comptés. | `test_l_auteur_qui_anime_sous_une_autre_ligne_peut_perdre_un_doublon` |
| C11 | ce registre | Écarts renumérotés A1–A13. | — |
