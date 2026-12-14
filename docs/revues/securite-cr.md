# Revue : sécurité du module comptes rendus (`cfao-comptes-rendus/`)

Référence : OWASP ASVS 4.0.3 niveau 2. Passe 1 le 14/12/2026 ; plafond : deux passes.
Statuts : `à corriger`, `corrigé`, `différé (raison)`, `rejeté (raison)`, `à trancher`.

## Outils (passe 1)

| Outil | Résultat |
|---|---|
| gitleaks (historique du module) | 0 secret |
| semgrep (p/default, p/django, p/react) | 9 alertes, toutes faux positifs ou sans impact (voir « Rejetés ») ; throttling repris en I1 |
| bandit | 4 HIGH B324 (SHA1 de clés de cache, faux positif), LOW sans impact |
| pip-audit | Django 5.1.15 (9 avis, branche 5.1 hors support), DRF 3.15.2 (5), Pillow 12.3.0 (40+) → D1 |
| npm audit | 2 critiques, 4 hautes, 10 modérées → D2 |
| Après correction (14/12) | pip-audit : aucun avis ; npm audit : 6 modérées, aucune haute. Les deux tournent désormais dans la CI du module (`ci.yml`, jobs `rapports` et `cr-web`, seuil « high » côté npm). |

## Bloquant

| N° | Où | Classe | Correction décidée | Statut |
|---|---|---|---|---|
| B1 | `gateway/nginx.conf:4`, `deploy.sh:7,38,48-49`, `deploy.ps1:53,58` | Pas de TLS : mot de passe et cookie de session (30 j) en clair sur le LAN | Terminaison TLS (passerelle ou proxy), redirection 80, `COOKIE_SECURE=True`, HSTS ; deploy refuse `http://` hors localhost. Proxy TLS existant en prod ? | différé (décision du 14/12 : HTTP sur le LAN pour l'instant ; HTTPS à poser par l'exploitant) |

## Importants

| N° | Où | Classe | Correction décidée | Statut |
|---|---|---|---|---|
| D1 | `api/requirements.txt` | Dépendances Python vulnérables | Django `>=5.2.17,<5.3` (LTS), DRF `>=3.18.3,<3.19`, Pillow `>=13,<14` ; suite pytest complète | corrigé (833 tests verts) |
| D2 | `web/package.json` | Dépendances front vulnérables | react-router-dom `^7.18.3`, vite `^6.4.6`, vitest `^4.1.12`, plugin-react `^4.7.0`, override `unzipper` 0.12.5 ; vitest + build | corrigé (0 haute/critique, 759 tests, build ; `.npmrc` legacy-peer-deps : boucle npm 10 sur les peers de vitest 4) |
| I1 | `api/config/settings/base.py:175-186`, `gateway/nginx.conf` | Aucune limitation de débit (rendu LibreOffice, connexion) | `limit_req` nginx par IP sur `/connexion` et `/apercu/` ; `ScopedRateThrottle` DRF sur le rendu | corrigé : `comptes_rendus/limites.py` (par compte : aperçu 120/min, rendu 12/min ; connexion 30/min par IP, `NUM_PROXIES=1`), `limit_req` nginx sur la connexion ; test `test_limites_debit.py` |
| I2 | `api/rendu/classeurs.py:107,111,122,127` | Clés `@classeurs` du client injectées dans une regex (ReDoS) et dans le XML | `re.fullmatch(r'[A-Z]{1,3}[0-9]{1,5}')` à l'entrée + `re.escape` ; test | corrigé (tests) |
| I3 | `api/rendu/photos.py` (`enregistrer`, `_reduire`) | Bombe de décompression d'image, formats libres | Formats JPEG/MPO, PNG, WEBP, GIF, BMP, TIFF ; taille vérifiée avant décodage : 120 Mpx pour le JPEG (décodé réduit, `draft`), 40 Mpx pour les autres ; deux décodages simultanés dont un seul complet ; 120 envois/min par compte (passe 2, P2-2) | corrigé (tests ; pic mesuré 391 Mo au pire, contre 936 Mo) |
| I4 | `api/comptes_rendus/views.py:697-700,712-715,727,745,794`, `api/rendu/modele.py:62,65` | `nbJours`, `nbParticipants`, nombre de pages non bornés | Bornes entières (jours max, 60 participants, pages par requête/lot) ; 400 sinon ; tests | corrigé (tests) |
| I5 | `api/comptes_rendus/taches.py:24-34` | File de tâches de rapport non bornée | Max 2 tâches en cours par utilisateur, M au total, 429 au-delà ; test | corrigé : `taches.creer` (2 en cours par compte, 10 en tout, 429 via `views._lancer`) ; test `test_file_bornee.py` |
| I6 | `api/rendu/photos.py:60-86`, `views.py:444`, `stockage.py:124-138` | Photos et justificatifs conservés sans limite, même après suppression du brouillon | Pas de durée de conservation (DECISIONS.md). Images partagées par empreinte : commande `menage_photos` (essai par défaut, `--appliquer`, grâce 30 j) qui efface fichiers et lignes `Photo` cités par aucun brouillon, historique ni justificatif ; justificatifs déjà libérés à leur retrait. Recompression déjà faite à la réception (1600 px, JPEG 85). | corrigé |

## Mineurs

| N° | Où | Classe | Correction décidée | Statut |
|---|---|---|---|---|
| m1 | `api/core/auth/comptes.py:33`, `management/commands/mot_de_passe.py:20` | Mot de passe min. 4 ; mot de passe en argument de commande | Min. 12 ; `getpass` | corrigé : `LONGUEUR_MIN = 12` ; commande `mot_de_passe --saisir` (getpass + confirmation), sinon tirage de 14 caractères ; test `test_mineurs_securite.py` |
| m2 | `views.py:225-231`, `core/auth/locale.py:21-49` | Déconnexion sans révocation serveur | Compteur de session en base porté dans la marque | corrigé (décision 14/12) : déconnexion = cet appareil seul ; `sid` aléatoire signé dans le cookie, table `sessions_fermees(sid, expire)` gardée jusqu'à l'expiration du cookie puis purgée ; changement de mot de passe = toutes les sessions (marque) ; cookie ancien sans sid : repli sur le compteur `generation` (toutes) ; tests `test_mode_local.py` |
| m3 | `web/src/utils/brouillonsCompteRendu.js:56,663,764`, `appelQuotidien.js:151` | Données stagiaires dans `localStorage` après déconnexion | Purge à la déconnexion | corrigé (décision 14/12) : la déconnexion efface tout l'appareil, tous comptes (`cfao.comptes-rendus*`, `cfao-appel:*`, mémoire de visite, files d'envoi) ; avant, ce qui attend est envoyé (3 s au plus) et s'il en reste, confirmation « seront perdues » avec annulation (`Nav.jsx`) ; test `oubliDeconnexion.test.js` |
| m4 | `api/core/auth/comptes.py:139-148` | Verrouillage par identifiant seul : blocage ciblé d'un formateur | Couplé à I1 (limite par IP) | couvert par I1 (connexion limitée à 30/min par IP, `limit_req` nginx) |
| m5 | `views.py:165-174` | `/apercu/sante` public révèle modèle et LibreOffice | Ne renvoyer que `{"pret": bool}` | corrigé : `/apercu/sante` renvoie `{"pret": bool}` seul ; test `test_mineurs_securite.py` |
| m6 | `erreurs.py:22,59-63`, `views.py:914-924` | Un formateur peut noyer le journal d'erreurs | Quota par auteur ; purge limitée aux entrées « portail » | corrigé : 30 signalements portail par compte et par heure ; plafond de lignes par origine (le portail n'efface plus les erreurs du service) ; tests `test_journal_erreurs.py` |
| m7 | `stockage.py:106-108` | `ecrivain` fourni par le client | Lié à l'utilisateur authentifié | corrigé : `ecrivainCompte` fixé par le serveur (compte connecté), exigé pour prolonger l'onglet ; tests `test_brouillons.py`, `test_mineurs_securite.py` |
| m8 | `import_referentiel.py:190-192` | openpyxl sans defusedxml ni garde zip (admin seul) | `defusedxml` + somme des tailles décompressées | corrigé : `defusedxml` (pris par openpyxl), contrôle du zip avant lecture (200 Mo décompressés, 2 000 entrées) ; tests `test_mineurs_securite.py` |
| m9 | `gateway/nginx.conf:13` | Google Fonts externes, `unsafe-inline`, pas de `Permissions-Policy` | Polices hébergées localement, `Permissions-Policy` | différé (vérifier l'impact visuel) |
| m10 | `deploy.sh:12,22` | `.env` lisible par tous ; mot de passe initial du superadmin gardé | `chmod 600` ; retrait après 1er déploiement | corrigé : `chmod 600` / `icacls` sur `.env` (deploy.sh/ps1), rappel de retirer `CR_COMPTE_TECHNIQUE_MDP` ; `compte_technique` ne bloque plus `migrate` si ce mot de passe a moins de 12 caractères |
| m11 | `docker-compose.prod.yml` | Pas de `cap_drop`/`no-new-privileges` ; images par étiquette | `cap_drop: [ALL]`, `security_opt: no-new-privileges` | partiel : `no-new-privileges`, `cap_drop: ALL` partout ; `cap_add` minimal pour db et gateway (vérifié sur postgres:16-alpine, nginx:1.27-alpine, cerbos 0.40) ; épinglage des images par condensat non fait | 
| m12 | `views.py:632,887`, `erreurs.py:77` | Piles d'exception possiblement nominatives en base | Journaliser le type d'exception seul | corrigé : pile sans messages (appels + type), message = type de l'exception ; tests `test_journal_erreurs.py` |

## Passe 2 (14/12/2026, dernière passe)

Vérifiés sans écart : m2, I1, I2, I4, I5, m5–m8, m12, CI, `jwt_verifier` intact, commits.

| ID | Où | Problème | Correction | Statut |
|---|---|---|---|---|
| P2-1 (bloquant) | `web/src/lib/auth.jsx`, `web/src/utils/memoireVisite.js` | Une session refusée, lente ou en erreur au démarrage effaçait les brouillons non envoyés | `oublierVisite` (onglet) distinct de `oublierAppareil` (déconnexion seule) | corrigé (`lib/auth.test.js`, échoue sans le correctif) |
| P2-2 | `api/rendu/photos.py` | PNG de 0,5 Mo à 120 Mpx : pic de 934 Mo (plafond du service : 1 Go) | Voir I3 | corrigé (tests, mesures) |
| P2-3 | `menage_photos.py`, `views.py` (`PhotoEnvoi`), `photos.enregistrer` | Une image renvoyée à l'identique gardait sa date : effaçable par le ménage | Date de la ligne et du fichier rafraîchie au renvoi ; relecture des brouillons et de l'historique avant d'effacer | corrigé (tests, échouent sans le correctif) |
| P2-4 | `gateway/nginx.conf`, `config/settings/base.py` | Un proxy TLS ajouté devant la passerelle (B1) ferait partager une seule IP à tous (limites de débit) | Marche à suivre documentée aux deux endroits : `set_real_ip_from` + `real_ip_header` dans la passerelle | corrigé (documentation) |
| P2-5 | `api/comptes_rendus/stockage.py:107` | Deux conditions sur une ligne | Retour à la ligne | corrigé |
| P2-6 | `api/comptes_rendus/taches.py`, `config/wsgi.py` | Rapports restés « en cours » une heure après un redémarrage | Passés en échec au démarrage du service web (pas dans `AppConfig.ready` : une commande `manage.py` tuerait des rapports vivants) | corrigé (tests) |
| P2-7 | `web/src/components/portail/Nav.jsx` | Déconnexion sans attendre les appels en route ; `import()` sans garde | Attente des envois d'appel en vol (les choix retrouvés restent à la main du formateur, décision existante) ; `try` autour du chargement | corrigé |
| P2-8 | `web/src/lib/auth.jsx` | `logout()` n'attendait pas le service | Attend la réponse ; avis sur la page de connexion si non confirmée | corrigé (tests) |
| P2-9 | `web/src/lib/auth.jsx` | Les autres onglets restaient connectés | Signal `cfao.cr.deconnexion` + événement `storage` | corrigé (tests) |
| P2-10 | ce registre | I3 et m11 décalés du code | Alignés | corrigé |

## Rejetés (faux positifs outils)

| Alerte | Raison |
|---|---|
| semgrep `unverified-jwt-decode` `core/auth/jwt_verifier.py:75` | Lecture de `iss` seulement, décodage vérifié ensuite (RS256, iss, aud, exp) ; fichier commun vérifié identique en CI |
| semgrep/bandit SHA1 `rendu/classeurs.py:872,879`, `photos.py:79`, `service.py:709` | Noms de fichiers de cache, pas d'usage de sécurité ; `usedforsecurity=False` à ajouter pour faire taire l'outil |
| semgrep `detect-non-literal-regexp` `web/src/utils/chargerClasseur.js:58` | Préfixe capturé par `\w+` |
| semgrep `incomplete-sanitization` `web/src/utils/importEvaluation.js:99` | Lecture d'un taux, pas d'assainissement |
| npm exceljs → archiver/glob/uuid (modérés) | Version navigateur pré-assemblée, code d'écriture disque inatteignable |

## Non vérifié (passe 1)

Effet réel de l'injection XML de I2 dans LibreOffice ; Ghostscript dans l'image ; proxy TLS éventuel devant le port 8090 en prod ; `identity.py` en mode intégré.
