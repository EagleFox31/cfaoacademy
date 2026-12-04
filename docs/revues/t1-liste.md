# Revue — tranche 1 du module /cr (liste « Tous les comptes rendus »)

Audit de la tranche 1 (commit `c9db910`, devenu `a16c415` après correction de l'historique) contre
`docs/etude-cr-tranches-1-3.md` §5, `docs/DECISIONS.md`, `DESIGN_SYSTEM.md` et `docs/PORTAL_COLORIMETRY.md`.
Statuts : `corrigé`, `différé` (raison et emplacement), `rejeté` (raison).

## Passe 1

| N° | Emplacement | Classe d'erreur | Correction | Statut |
|----|-------------|-----------------|------------|--------|
| B1 | `PhaseVerification.jsx`, `TrainerReportNew.jsx` | Action lancée avant que ses données soient prêtes | Le téléchargement automatique attend la version du serveur (`ouvert`), la session du référentiel (`sessionChargee`) et l'identifiant de chaque photo (`photosTransmises`) ; règle pure `telechargementAutoPret`, testée. | corrigé |
| I1 | `TrainerReportNew.jsx` | Demande ponctuelle gardée dans l'adresse | `telecharger` quitte l'adresse au montage (remplacement, état de navigation conservé) ; le verrou vit dans la page (`aTelecharger`), plus dans l'étape. | corrigé |
| I2 | `PhaseVerification.jsx` (`produire`) | Lecture qui écrit | Un téléchargement automatique ne pose plus `termineLe` : rien n'est enregistré. | corrigé |
| I3 | `ListeComptesRendus.jsx`, `vueListe` | Erreur qui masque des données présentes | Hors connexion : lignes locales sous un bandeau d'erreur avec « Réessayer » ; erreur pleine page seulement sans aucune ligne. | corrigé |
| I4 | `styles/cr.css`, `CadreModule.jsx` | Dimension écrite en dur, et variable lue hors de sa portée | Hauteur de la bande mesurée (`ResizeObserver`) et posée sur `<html>`, où `scroll-padding-top` la lit (elle était déclarée sur `.crm`, donc invisible pour `<html>`) ; valeur de départ corrigée à 117 px. | corrigé |
| I5 | `listeComptesRendus.js`, `brouillonsCompteRendu.js` | Colonne tirée d'une seule source | Le résumé des brouillons expose `pays` et `codeSession` ; la ligne prend le brouillon puis la session (pays) et le code de session avant le code de formation. | corrigé |
| I6 | `App.jsx`, `App.routes.test.js` | Critère vérifié sur une copie, pas sur le code | Table `ROUTES_PROTEGEES` exportée et utilisée par App ; test des 4 anciennes adresses et du pont (`?etape=5&telecharger=1`, état `depuis` transmis). | corrigé |
| I7 | `planningFormateur.js`, `brouillonsCompteRendu.js`, `NavIcones.jsx`, `styles/portail/index.css`, fichiers isolés | Code mort / double règle | Retirés : `sessionsARediger`, `sessionEnCours`, `sessionsAVenir`, `aDocumenter`, `sessionPassee`, `brouillonsEnCours`, `brouillonsTermines`, `useNavScrollSpy`, `portalScroll`, `FiltresComptesRendus`, `filtresComptesRendus` (+ tests), 3 icônes, 21 règles CSS des pastilles. Serveur aligné sur D17 (`referentiel.statut` part du début de session). | corrigé |
| I8 | Historique de la branche | Commit qui ne compile pas | Les suppressions d'`Accueil` et des deux listes passent du commit de décisions au commit de la tranche 1 (branche non poussée ; copie : `sauvegarde-t1`). | corrigé |
| I9 | `PhaseVerification.jsx`, `TrainerReportNew.jsx`, `Administration.jsx`, `AppelQuotidien.jsx`, `JournalErreurs.jsx`, commentaires | Libellé ou renvoi vers une page supprimée | « Tous les comptes rendus » partout ; fin d'étape 5 → retour à `depuis.chemin` (onglet et filtres gardés) ; commentaires d'`App`, `AppShell`, `PhaseSession`, `Connexion`, `sessionsReferentiel`, `useSessionsFormateur` mis à jour. | corrigé |
| I10 | Tests | Comportement sans test | `vueListe` (4 états, lecteur, filtres d'un onglet à l'autre, pagination), rendu initial de la page, routes, `telechargementAutoPret`, `photosTransmises`, cas limites de statut, mois, tri, URL. Focus après « Afficher plus » et « Réessayer » : Playwright (pas de DOM dans vitest, pas de réseau pour l'installer). | corrigé |
| M1 | `styles/cr.css`, `DESIGN_SYSTEM.md` | Valeur brute hors jetons | `#F7F7F9` → `--crm-reflet` ; teintes du module documentées au §1 avec la raison du vert ; renvoi `tokens.css` (inexistant) corrigé. | corrigé |
| M2 | `listeComptesRendus.js`, `adressesModule.js` | Nombre écrit en dur | `ETAPES.length`. | corrigé |
| M3 | `ONGLETS`, étude §5 | Champ inutilisé, libellé divergent | Champ `action` retiré ; l'étude dit « Continuer », comme la maquette v115. | corrigé |
| M4 | `Onglets.jsx` | Nom accessible ambigu | Compteur visuel masqué, texte « , N comptes rendus » pour le lecteur d'écran. | corrigé |
| M5 | `ListeComptesRendus.jsx`, `Etats.jsx` | Double annonce | Une seule zone `status` ; `EtatVide` n'a plus de rôle. | corrigé |
| M6 | `ListeComptesRendus.jsx` | Focus perdu | « Réessayer » renvoie le focus au titre de la page. | corrigé |
| M7 | `cr.css` (`.crm-evitement`) | Cible < 44 px | `min-height: 44px`. | corrigé |
| M8 | `cr.css` (`.crm-telecharger`) | Info-bulle masquée | Première ligne : l'info-bulle s'ouvre dessous. | corrigé |
| M9 | `CadreModule.jsx` | Comportement par défaut incohérent | Sans adresse du portail, pas de ✕ (comme « Retour au portail »). | corrigé |
| M10 | `statutCompteRendu`, `referentiel.statut` | Statut du serveur ignoré / ancienne règle | Session « en cours » au serveur sans brouillon ici → « En cours » (avancement tiré du %) ; serveur sur D17. | corrigé |
| M11 | `trierLignes`, `optionsFiltres` | Comparaison non locale ; options incomplètes | `localeCompare` (ordre naturel) ; mois intermédiaires proposés. | corrigé |
| M12 | `lignesComptesRendus` | Identifiant brut affiché | Intitulé de la session avant celui du brouillon. | corrigé |
| M13 | `PhaseVerification.jsx` (écran de fin) | Message faux selon le contexte | Après un téléchargement automatique : « Le compte rendu est téléchargé. Rien n'a été modifié… ». | corrigé |
| M14 | `docs/etude-cr-tranches-1-3.md`, `docs/DECISIONS.md` | Documentation en écart | Signature à 3 paramètres, 4 adresses en tranche 1, « Continuer » ; choix de la tranche reportés dans `DECISIONS.md`. | corrigé |

Non vérifiés par l'audit (critère 5, verrou d'édition, doublons de casse) : repris dans la vérification Playwright
ci-dessous ou dans la passation.

Preuves : vitest 421 verts (42 fichiers), build vert ; API : `test_referentiel_sessions.py` vert, suite
777 verts, 18 échecs d'environnement local (modules `jsonschema` absents, Django et Python 3.14), sans rapport.

## Passe 2 (contre-revue ciblée)

Clos d'emblée : B1, I1–I3, I5–I8, I10, M1, M3–M9, M11–M14. Clos partiellement puis complétés :

| N° | Emplacement | Classe d'erreur | Correction | Statut |
|----|-------------|-----------------|------------|--------|
| I4 | `cr.css`, `ListeComptesRendus.jsx` | Dimension écrite en dur (reste : en-tête du tableau, 50 px) | Mesurée comme la bande (`useHauteurSurRacine`, `--crm-entete-tableau`) : 42 px en réalité. | corrigé |
| I9 | `TrainerReportNew.jsx` | Renvoi vers une page supprimée (« tableau de bord ») | Deux commentaires réécrits. Les mentions restantes d'« accueil » (`App.jsx`, `Nav.jsx`) sont légitimes. | corrigé |
| M2 | `ListeComptesRendus.jsx` (`VIDES`) | Nombre écrit en dur | `${ETAPES_TOTAL}`. | corrigé |
| M10 | `statutCompteRendu` | Statut du serveur ignoré (cas « terminé ») | Sans brouillon ici, le statut du serveur fait foi (« en cours » ou « terminé ») ; étude et test alignés. | corrigé |
| N1 | `TrainerReportNew.jsx` | Attente sans fin ni message | « Préparation du téléchargement… » (`status`) ; abandon au bout de 30 s avec un message (`alert`) qui renvoie au bouton de téléchargement. Vérifié à la relecture : le cas « service des photos muet » n'est pas reproductible avec les données fictives (sans photo). | corrigé |
| N2 | `PhaseVerification.jsx` | Commentaire détaché de sa fonction | Blocs remis dans l'ordre. | corrigé |
| N3 | `lignesComptesRendus` | Paramètre qui filtre plus que son nom | `avecARediger` n'écarte plus que les sessions à commencer : le lecteur voit les comptes rendus des co-formateurs (test). | corrigé |
| N4 | `ListeComptesRendus.jsx` | Message faux selon la source en panne | Le bandeau distingue brouillons injoignables et sessions du planning injoignables. | corrigé |
| N5 | `referentiel.py`, test | Renvoi invérifiable | « D17 de la maquette basse fidélité v6 », que `DECISIONS.md` désigne comme source de D1–D18. | corrigé |
| N6 | `docs/DECISIONS.md` | Ordre chronologique | Décision de la tranche 1 placée après celle du découpage. | corrigé |
| N7 | `PhaseVerification.jsx` | Règle sans test | `dateLaFin({ resteAFaire, auto })`, testée. | corrigé |

Preuves finales : vitest 424 verts, build vert, `test_referentiel_sessions.py` 75 verts ; Playwright (API
simulée) : en-tête collé sous la bande (189/189), hors connexion 10 lignes locales, focus sur le titre,
une production, adresse nettoyée, `termineLe` inchangé, lecteur sans « À rédiger ».
