# Revue de la tranche 3 du module /cr (page d'un jour + appel) — 07/12/2026

Base : `cfao-comptes-rendus/web/src`. Passe 1 : conforme avec réserves (581/581, build OK).

| N° | Fichier:ligne (passe 1) | Classe | Correction | Statut |
|---|---|---|---|---|
| 1 | hooks/useAppelDuJour.js:246-250 | Saisie perdue au départ de la page | Envoi immédiat des choix en attente au démontage et sur `pagehide` (`keepalive`), mêmes conditions que l'envoi auto sauf suspension réseau (`envoiImmediatPossible`) | corrigé |
| 2 | useAppelDuJour.js:73-78 / BlocAppel.jsx:90 | État sans action possible | « Enregistrer maintenant » dès que l'envoi auto est suspendu (choix retrouvés compris) ou après une erreur | corrigé |
| 3 | useAppelDuJour.js:233 | Message périmé | `messageApresEnvoiAuto` efface erreur et avis des choix retrouvés | corrigé |
| 4 | EtapeJour.jsx:234 | Texte contraire à une décision | « Ne bloquent pas la journée · exigées pour le rapport · 4 au plus » | corrigé |
| 5 | useAppelDuJour.js (envoi) | Règle sans test | Fonctions pures `ouvertureAppel`, `suspensionApresEchec`, `messageApresEnvoiAuto`, `envoiImmediatPossible`, `SUSPENSION` + tests (appelQuotidien.test.js) | corrigé |
| 6 | cr.css:637/639 | Marge non suivie sous 600 px | `.cra-liste` −18 px / `.cra-ligne` 18 px dans une media 600 px placée après les règles de base (vérifié à 390 px : ligne 25 px, carte 24 px) | corrigé |
| m1 | BlocAppel.jsx:47 | Badge sur l'état non enregistré | Badge calculé sur l'appel enregistré, compte sur l'écran | corrigé |
| m2 | BlocAppel.jsx:83 | Libellé inexact | « Chaque choix s'enregistre seul. » | corrigé |
| m3 | BlocAppel.jsx:70-75 | Double annonce lecteur d'écran | `aria-live` restreint au compte | corrigé |
| m4 | BlocAppel.jsx:50, 90, 195 | Focus perdu après disparition du bouton | Focus rendu au titre du bloc (`tabIndex=-1`) pour « Tous présents », « Enregistrer maintenant », « Corriger l'appel » | corrigé |
| m5 | cr.css:641, 652, 673-674, 689/692 | Effets non uniformes | `:focus-within` sur `.cra-ligne` ; survol inactif sur segment désactivé (`.cre-seg` et `.cra-seg`) ; `.crj-ta` survol/focus hors lecture seule + `focus-visible` en lecture ; fond au focus de `a.crj-som-i` | corrigé |
| m6 | cr.css:639-657 | Valeurs en dur / règles recopiées | Jetons `--crm-survol`, `--crm-ok(-fond)`, `--crm-cours(-fond)`, `--crm-ko` + nouveau `--crm-ko-fond` (aussi pour `.cro-ib--retirer`) ; `.cra-seg` reprend les règles de `.cre-seg` | corrigé |
| m7 | `--crm-cours-point` #e67e00 (2,86:1) | Contraste graphique < 3:1 | Couleur fixée par la décision du 03/12 (« En cours » orange partout) ; l'information est aussi portée par le texte (« En cours » au sommaire, « n non envoyés » au compte) | rejeté (décision 03/12) |
| m8 | SommaireJournees.jsx:5 | Libellés recopiés | Import de `LIBELLE_JOUR` | corrigé |
| m9 | EtapeJour.jsx:188 | « Réessayer » sans retour | `useJoursAppel` repasse par « non lu » (undefined) pendant la relecture après un échec → « Chargement de l'appel… » ; vérifié en navigateur | corrigé |
| m10 | useAppelDuJour.js:18-19 vs 255 | Retour réseau malgré suspension | `online` suit `envoiImmediatPossible` : repart seulement après une suspension réseau | corrigé |
| m11 | utils/journees.js:42-52 | Règle non documentée | Commentaire : appel sans inscrit = fait, comme `resumeBlocAppel` | corrigé |
| m12 | BlocAppel.test.js:13-27 | Double du crochet divergent | `peutValider` du double aligné (aVenir, inscrits) ; `suspendu` ajouté | corrigé |
| m13 | EtapeJour.jsx:182 vs 281-287 | Consultation et appel | Conforme à l'étude T3 : le serveur (`peutFaire`) décide si l'appel se saisit | rejeté (étude T3, décision 07/12) |
| m14 | useAppelDuJour.js (envoi auto) | Envoi pendant un dépôt de justificatif | `justif` bloque l'envoi auto et l'envoi immédiat | corrigé |
| m15 | cr.css:531-532 (CarteContexte) | Pastille « En cours » collée au bord à 390 px | Antérieure à T3 (commit 2af0790) | différé (PASSATION.md, étape 6) |

Limite connue (n° 1) : une page mise en cache arrière (`pagehide` persisté) puis restaurée garde l'appel d'avant l'envoi ; l'envoi suivant reçoit un conflit, le serveur renvoie l'appel à jour et l'écran se recale avec un message.

Vérifications : vitest 590 tests (les 4 tests minutés de brouillons/verrou passent seuls, instabilité connue sous charge) ; build OK ; Playwright 1200/900/390 sans débordement, envoi au départ (PUT), focus au titre, « Réessayer », barre dans la carte à 390 px.

## Passe 2 (contre-revue) : 17/20 clos, rejets/différé justifiés, aucun bloquant ; m4 non clos (→ N3). Écarts nouveaux, tous mineurs, corrigés le 07/12 (vitest 590/590, build, Playwright g2 + g3 OK) :

| N° | Fichier:ligne | Classe | Correction | Statut |
|---|---|---|---|---|
| N1 | hooks/useAppelDuJour.js:252,265 (+ commentaires 19-20, 261-263) | Saisie non envoyée au départ pendant un envoi | Ref `monte` mise à false au démontage, testée dans `surCeJour` (la branche `else` de `envoyer` devient atteignable) ; dans cette branche, si des choix restent sur l'appareil après démontage, les envoyer avec la révision reçue (`keepalive`) ; dépôt de justificatif en cours : choix laissés sur l'appareil (à écrire dans le commentaire) | corrigé |
| N2 | components/compte-rendu/EditeurJournee.jsx:254 | Départ non détecté | `key={appel.jour.jour}` sur `<AppelDuJour>` | corrigé |
| N3 | BlocAppel.jsx:189, 193, 213, 97 ; EtapeJour.jsx:188-190 | Focus perdu (classe m4) | `puisTitre` en différé : `e => { const b = e.currentTarget; await geste(); setTimeout(() => { if (!b.isConnected) titre.current?.focus() }, 0) }` pour Tous présents, Enregistrer maintenant, Corriger, Annuler, Enregistrer la correction, Valider ; « Réessayer » → focus sur `h1` de la carte | corrigé |
| N4 | useAppelDuJour.js:254 | Message non uniforme | `online` : `enregistrer` si `suspendu === SUSPENSION.reseau`, sinon `enregistrerSeul` | corrigé |
| N5 | cr.css:453, 601, 649, 650, 655 (#F1F2F6), 642 (#F0F0F2) | Valeur en dur / conteneur recopié | Jeton `--crm-segment: #F1F2F6` (+ `--crm-filet: #F0F0F2`) ; conteneur commun `.cre-seg, .cra-seg {…}` puis `.cre-seg{margin-left:8px}` `.cra-seg{flex-wrap:wrap}` | corrigé |
| N6 | cr.css:465-466, 651 | Règle morte / curseur asymétrique | Supprimer 466 ; remplacer 465 et la règle `.cra-seg label:has(input:disabled)` par `.cre-seg label:has(input:disabled), .cra-seg label:has(input:disabled) { cursor: default; }` | corrigé |
| N7 | useAppelDuJour.js:274-281 | Cache arrière | État `relu` dans les dépendances de l'effet `[session, jour]` ; `pageshow` avec `persisted` → `setRelu(r => r + 1)` | corrigé |
| N8 | utils/appelQuotidien.test.js:321 | Type périmé | Supprimer `suspendu: true` (couvert par la boucle `SUSPENSION`) | corrigé |
