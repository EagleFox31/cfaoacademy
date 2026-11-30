# Étude — référentiel des formations, droits et édition partagée (lot P1)

Lot « Référentiel et droits » du plan d'amélioration du 03/11/2026. Étude du 05/11/2026, rédigée avant tout
code. Module : `cfao-comptes-rendus/`. Décisions prises avec Ibrahim Mbowou le 05/11.

## 1. Besoin

| Demande | Décision retenue |
|---|---|
| Formations et participants préchargés | Base serveur alimentée par import du fichier « Liste des participants », avec correction à l'écran |
| Codes uniques, non modifiables par les formateurs | Le code appartient au référentiel ; seul l'administrateur le crée ou le corrige |
| Création des codes par des profils habilités | **Un seul profil administrateur** ; 2 comptes fictifs pour l'équipe de développement |
| Formation en lecture seule pour le formateur | Le formateur choisit sa session ; il ne modifie ni le code, ni le libellé, ni la liste des stagiaires |
| Sélection par formation, pays, marque | Filtres sur la liste des sessions |
| Statuts À faire / En cours / Terminé | Statut tenu par le serveur, avec un **% de complétion calculé** |
| Consultation par Claudia, André Yves, Laurent Gonin | Profil **lecteur** : consulte et télécharge tous les comptes rendus, sans modifier |

Règles métier confirmées :
- **Session = code de formation + dates.** Un compte rendu par session.
- Un stagiaire est identifié par **nom, prénom et pays** (pas de matricule).
- Un stagiaire n'est jamais retiré d'une session : il est **marqué absent**.
- Plusieurs formateurs par session ; tous écrivent dans **le même compte rendu**.
- Le formateur ne voit que ses sessions.
- Les comptes rendus déjà rédigés sont repris dans la nouvelle base.

## 2. Ce que montre le fichier Excel (analyse agrégée, sans nom)

179 sessions ; clé « N° de la formation » (`M34-2026`). Dix codes reviennent à plusieurs dates :

| Cas | Codes | Lecture |
|---|---|---|
| Mêmes stagiaires, semaines consécutives | E09, M34, M58, M115 | Une session par semaine, chacune avec son compte rendu (décidé le 06/11) |
| Stagiaires différents | M65, M66, M73, M114, M116, CE52 | Sessions distinctes d'une même formation |

Anomalies que l'import doit signaler : deux libellés à la même date (M16, M18), date de fin en 2028 (CE52),
libellés abrégés, ~90 graphies de pays, notes saisies entre 0 et 1.

## 3. Existant

| Élément | État | Fichier |
|---|---|---|
| Compte rendu | JSON opaque par propriétaire (`owner`, `ident`) | `api/comptes_rendus/models.py:10` |
| Enregistrement | Sans contrôle de contenu ; « le plus récent l'emporte » par date du navigateur | `api/comptes_rendus/views.py:230-243` |
| Sessions | 7 sessions de démonstration en dur | `web/src/data/mock_sessions_formateur.js` |
| Droits | trainer, ki, pic sur leurs propres comptes rendus ; superadmin sur tout | `cerbos/policies/resource_policies/compte_rendu.yaml` |
| Comptes locaux | `PROFILS_LOCAUX` + commande `compte_technique` | `core/auth/identity.py`, `management/commands/compte_technique.py` |
| Code modifiable | Bouton « Modifier les informations » | `web/src/components/compte-rendu/PhaseSession.jsx:141`, 218-224 |
| Import | Patron transverse d'import tabulaire (story 00-9) | `docs/PATRON_IMPORT_TABULAIRE.md` |

Conséquence : le compte rendu est lié à **une personne**, pas à une session. Il faut inverser ce lien.

## 4. Modèle de données proposé

| Table | Champs principaux | Règles |
|---|---|---|
| `Formation` | code (unique), libellé, marque, type | Créée et corrigée par l'administrateur seul |
| `Session` | formation, date de début, date de fin, lieu, pays, statut | Unique sur (code, début) ; 5 jours au plus : une semaine de plus est une autre session |
| `Stagiaire` | nom, prénom, pays | Doublon détecté sur (nom, prénom, pays) normalisés |
| `Inscription` | session, stagiaire, absent (oui/non) | Jamais supprimée : marquée absente |
| `Animation` | session, formateur (identifiant de connexion) | Plusieurs formateurs par session |
| `CompteRendu` | session (unique), contenu JSON, révision, modifié par, modifié le | Un seul par session |
| `HistoriqueCompteRendu` | compte rendu, révision, auteur, date, champs modifiés (avant, après) | Ajout seul : jamais modifié ni supprimé, y compris par l'administrateur |
| `Verrou` | compte rendu, détenteur, pris le, dernier signe de vie, dernière saisie | Voir § 6 |
| `ImportReferentiel` | fichier, auteur, date, rapport, état (essai / appliqué) | Trace de chaque import |

Le contenu du compte rendu reste en JSON (pas de refonte du parcours dans ce lot). Le code, le libellé et la
liste des stagiaires sont **lus dans le référentiel**, plus dans le JSON : le formateur ne peut plus les altérer.

## 5. Profils et droits (Cerbos, refus par défaut)

| Action | Formateur | Lecteur | Administrateur | Équipe technique |
|---|---|---|---|---|
| Voir la liste des sessions | Les siennes | Toutes | Toutes | Toutes |
| Lire, télécharger un compte rendu | Les siens | Tous | Tous | Tous |
| Écrire dans un compte rendu | Ses sessions, verrou détenu | Non | Non | Non |
| Marquer un stagiaire absent | Ses sessions | Non | Oui | Non |
| Créer, corriger formations, sessions, stagiaires | Non | Non | Oui | Non |
| Importer le fichier Excel | Non | Non | Oui | Non |
| Libérer un verrou à la main | Non | Non | Oui | Oui |

- Nouveaux rôles : `admin_referentiel`, `lecteur_cr`. Ressources Cerbos : `session_formation`, `referentiel`,
  `compte_rendu` (revue : le lien passe du propriétaire à la liste des formateurs de la session).
- **Tests négatifs obligatoires** : formateur sur une session qui n'est pas la sienne ; lecteur qui écrit ;
  formateur qui importe ou modifie un code ; anonyme partout ; écriture sans verrou.
- Comptes : 2 comptes fictifs administrateur pour l'équipe de développement (`admin.dev1`, `admin.dev2`), créés
  par une commande sur le modèle de `compte_technique` ; mot de passe fourni par variable d'environnement, aucun
  par défaut. Le compte de l'administrateur réel sera ajouté à la mise en service.

## 6. Édition partagée sans collision ni blocage

Choix : **verrou pessimiste à durée de vie courte**, doublé d'un **contrôle de révision** à l'enregistrement.

| Situation | Comportement |
|---|---|
| Ouverture en écriture | Le formateur prend le verrou ; les autres voient « En cours de modification par X depuis 10 h 12 », en lecture seule |
| Page ouverte et active | Signe de vie toutes les 30 s |
| Onglet fermé, plantage, coupure | Plus de signe de vie : verrou libéré après **2 min** |
| Page ouverte sans saisie | Après **15 min** sans frappe : enregistrement, puis libération ; bouton « Reprendre l'édition » |
| Verrou libéré pendant qu'un autre écrit | Le premier repasse en lecture seule, sans perte : son dernier état est enregistré |
| Exception | L'administrateur libère le verrou à la main (tracé) |
| Filet de sécurité | Un enregistrement fondé sur une révision plus ancienne est refusé (409), avec copie locale conservée |
| Traçabilité | Chaque enregistrement ajoute une ligne à l'historique : qui, quand, quels champs, avant et après. Personne ne peut nier une modification |

Options écartées :

| Option | Pour | Contre |
|---|---|---|
| Dernier enregistrement gagnant (actuel) | Rien à faire | Écrase le travail d'un collègue sans le dire |
| Contrôle de révision seul | Simple, jamais de blocage | Le second formateur découvre le conflit après avoir écrit |
| Édition simultanée (fusion en temps réel) | Pas d'attente | Lourd (CRDT, WebSocket), disproportionné pour 2 à 3 formateurs |
| **Verrou court + révision** | Pas de collision, pas de blocage durable | Signe de vie à gérer côté navigateur |

Les durées (30 s, 2 min, 15 min) sont des réglages serveur, ajustables sans code.

## 7. % de complétion

Calculé par le serveur à chaque enregistrement. Décidé le 06/11 : le poids de chaque étape suit **la charge
réelle du formateur**. Chaque élément à fournir vaut un temps estimé ; le % est le temps des éléments
remplis divisé par le temps total. Les poids s'adaptent donc au nombre de jours et de stagiaires présents.

| Élément à fournir | Temps estimé | Compté quand |
|---|---|---|
| ~~Information de session obligatoire absente de l'import~~ | — | Non compté : l'import fournit toutes les informations de session (écart acté le 30/11, voir `DECISIONS.md`) |
| Objectifs | 10 min | Texte saisi |
| Photos des objectifs | 3 min | Au moins une photo |
| Chaque journée | 10 min | Thématiques, points forts et points d'amélioration remplis (règle du sommaire) |
| Photos de chaque journée | 2 min | Au moins une photo |
| Chaque note (3 par stagiaire présent) | 0,5 min | Saisie et valide |
| Commentaire de chaque stagiaire présent | 2 min | Appréciation de la fiche saisie |
| Appréciation de la formation (qualité, accueil) | 5 min | Remplie |
| Bilan général | 10 min | Rempli |

Exemple : 5 jours, 12 présents. Total 130 min : journées 46 %, commentaires 18 %, notes 14 %, appréciation et
bilan 12 %, objectifs 10 %. Les temps sont à ajuster après la recette, sur des durées mesurées.

Une partie écartée à l'étape « structure » (`parties`) ne compte pas : objectifs (et leurs photos), journées
(et leurs photos), bilan, fiches (commentaires), résultats (appréciation). Les notes comptent tant que les
résultats ou les fiches sont retenus. Si tout est écarté, le compte rendu est à 100 %.

Statut : **À rédiger** (session terminée, 0 %), **En cours** (dès 1 %), **Terminé** dès que l'écran a produit le
compte rendu complet (`termineLe`, plus aucune page à remplir), quel que soit le % qui reste indicatif (décision
B2 du 30/11, `DECISIONS.md`). Un compte rendu terminé l'emporte sur un brouillon plus rempli de la même session. Une session dont la date de fin n'est pas passée n'est pas due : elle n'apparaît pas « À
rédiger ». Les absents ne comptent pas.

## 8. Import du fichier « Liste des participants »

1. L'administrateur dépose le fichier.
2. **Essai à blanc** : rapport à l'écran (sessions à créer, à mettre à jour, inchangées ; anomalies).
3. Correction à l'écran, puis **application**. Rien n'est écrit avant.
4. Une session de plus de 5 jours est signalée comme anomalie : chaque semaine forme sa propre session.
5. Réimport : met à jour sans dupliquer (clé session = code + début ; stagiaire = nom + prénom + pays) ; un
   stagiaire disparu du fichier est **signalé**, jamais retiré.

Colonnes lues : N° de la formation, Désignation, Marques, Animateurs, Dates de début et de fin, Lieu, Noms,
Prénoms, Pays, Présence. Les colonnes de frais, de vols et d'hébergement sont ignorées. Pays normalisés par
une table de correspondance.

## 9. Reprise des comptes rendus existants

Commande `reprendre_comptes_rendus`, en deux temps :

| Étape | Effet |
|---|---|
| `--essai` (par défaut) | N'écrit rien. Rapport : pour chaque brouillon, la session trouvée (par code et dates), le formateur rattaché, les stagiaires reconnus, ou la raison de l'échec |
| Correction | L'administrateur rattache à l'écran les brouillons non reconnus |
| `--appliquer` | Crée les `CompteRendu`, relie les stagiaires, garde le JSON d'origine intact |
| Retour arrière | Les `Brouillon` d'origine ne sont ni modifiés ni supprimés ; une table de correspondance permet d'annuler |

Cas particuliers : deux brouillons pour la même session (deux formateurs) → aucun choix automatique : rapport et
choix de l'administrateur. Brouillon sans code reconnu → reste consultable par son auteur, marqué « à rattacher ».

Procédure de production : sauvegarde du volume, essai sur une copie (`demarrer-module.ps1 -essai`), lecture du
rapport, puis application en production sur go explicite.

## 10. Impacts

| Domaine | Impact |
|---|---|
| Données | 9 tables nouvelles, migrations Django réversibles ; `Brouillon` conservé |
| Sécurité | 2 rôles, 3 ressources Cerbos, tests négatifs ; import réservé à l'administrateur ; fichier non conservé après import |
| Navigateur | Liste des sessions depuis l'API (fin de la liste de démonstration) ; code en lecture seule ; signe de vie ; bandeau de verrou ; écran administrateur (import, corrections) ; écran lecteur |
| Hors ligne | La copie locale reste, mais l'écriture sans verrou est refusée au retour en ligne : on propose de la reprendre |
| Performance | Signe de vie toutes les 30 s par formateur actif : négligeable |
| Déploiement | Migration puis reprise des comptes rendus, sur copie d'abord |

## 11. Risques

| Risque | Parade |
|---|---|
| Rattachement erroné d'un ancien compte rendu | Essai à blanc, rapport, choix manuel ; aucune fusion automatique |
| Homonymes (même nom, prénom et pays) | Signalés à l'import ; l'administrateur tranche |
| Formateur bloqué par un verrou oublié | Libération automatique 2 min et 15 min ; libération manuelle |
| Excel qui évolue (colonnes renommées) | Colonnes repérées par leur titre ; import refusé avec message si une colonne clé manque |
| Données réelles en test | Tests sur fichier fictif uniquement |

## 12. Points à trancher

1. Pondération du % de complétion (§ 7) : appliquée le 30/11 avec les temps provisoires du § 7, à valider avec
   Jennifer Lawrynn puis à ajuster sur des durées mesurées.
2. Durées du verrou (2 min, 15 min) : défaut proposé.
3. ~~Regroupement des semaines~~ : tranché le 06/11, une session par semaine, chacune avec son compte rendu.

## 13. Étapes

1. Modèles, migrations, admin des tables (tests).
2. Rôles et policies Cerbos, tests positifs et négatifs ; 2 comptes administrateur fictifs.
3. API sessions (liste filtrée par profil, filtres pays, marque, formation) et compte rendu par session.
4. Verrou, contrôle de révision et historique des modifications (API, tests de concurrence).
5. Import Excel : essai, rapport, application (tests sur fichier fictif).
6. Navigateur : liste des sessions, code en lecture seule, bandeau de verrou, % et statut.
7. Écrans administrateur et lecteur.
8. Reprise des comptes rendus existants : commande, essai sur copie, rapport.

## 14. Cadrage du lot L1 (10/11/2026)

Périmètre L1 (plan du 2/12) : étapes 1, 3, 5, 6 ci-dessus, plus la part de l'étape 2 sans laquelle l'API
ne serait pas protégée. Le compte rendu partagé par session, le verrou et l'historique (étape 4) restent en L2.

Fichier réel (titres seulement lus, aucune donnée recopiée) : feuille repérée par ses titres, une ligne par
stagiaire. `N° de la Formation` = numéro de session (`M116-2026`) ; `Référence` = code de formation
(`TS13-G1`) ; `Désignation formation`, `Marques`, `Animateurs` (noms, pas des identifiants), `Date début
formation`, `Date fin formation`, `Lieu de la formation`, `Noms`, `Prénoms`, `Pays stagiaires`, `Présence à la
formation`. Colonnes de frais, vols, hébergement et notes ignorées.

| Choix | Décision | Pourquoi |
|---|---|---|
| Clé de session | `N° de la Formation` + date de début | Toujours rempli ; la `Référence` peut manquer : session signalée « code à compléter » |
| Seuil | `Formation.seuil` (défaut 70) préremplit `brouillon.seuil` | Option A de L0 : L1 ne fait que préremplir |
| Formateurs | `Animation` garde le nom lu dans le fichier et l'identifiant du compte quand le nom correspond (nom + prénom normalisés) | Le fichier ne porte pas d'identifiant ; l'administrateur rattache les autres |
| Droits | Rôles `admin_referentiel`, `lecteur_cr` ; ressources `session_formation` et `referentiel` ; la liste est filtrée par une vérification Cerbos par session | Refus par défaut, aucun rôle testé dans les vues |
| Code non modifiable | À l'enregistrement d'un brouillon lié à une session du référentiel, le serveur réimpose code, libellé, dates, lieu, marque et liste des stagiaires (nom, prénom, pays) ; les notes, absences et textes restent ceux du formateur | « Refusé par le serveur » sans casser les brouillons existants |
| Saisie manuelle | Gardée tant que le référentiel est vide (transition), retirée ensuite | Pas de rupture le jour du déploiement |
| Import | API essai / application, réservée à `admin_referentiel` ; commande `importer_referentiel --essai/--appliquer` ; écran administrateur en étape 7 | L'API et la commande suffisent à charger la base dès L1 |
| Statut et % | Statut calculé (À rédiger / En cours / Terminé) ; % pondéré selon le § 7 (appliqué le 30/11) ; « Terminé » suit `termineLe` (décision B2) | La pondération reste à valider (§ 12) |

Tests : fichier Excel fictif construit dans les tests, jamais le fichier réel.

## 15. Cadrage du lot L2 (16/11/2026)

Périmètre : étape 4 (§ 13) et la demande CR-34 de la direction (09/11), formateurs internes et externes.

### Besoin CR-34 (réponse du 16/11)

Un **formateur interne** appartient au centre de formation et en dépend. Un **formateur externe** est hors du
centre : formateurs d'autres villes, formateurs constructeurs, formateurs de tôlerie-peinture et d'autres
formations qui ne sont pas au catalogue.

### État de l'existant

| Élément | Aujourd'hui | Fichier |
|---|---|---|
| Compte rendu | `Brouillon` unique par (compte, id) : chaque formateur a le sien, même pour une session commune | `models.py:10` |
| Révision | Déjà numérotée ; une copie périmée est refusée (409) avec la version gardée, **par compte** | `stockage.py:69` |
| Formateurs d'une session | `Animation` : nom lu dans le fichier, compte rattaché si le nom correspond | `models.py:153` |
| Formateur dans le rapport | Nom, fonction, portrait, saisis librement | `EditeurParticipants.jsx:28` |
| Formation hors fichier | Refusée dès que le référentiel est rempli (« choisissez une session du référentiel ») | `views.py:259` |
| Verrou, historique | Absents | — |

### Options pour le compte rendu partagé

| Option | Pour | Contre |
|---|---|---|
| **`Brouillon` + lien unique vers la session** | Une migration légère ; révision, suppression, photos et brouillons existants inchangés | Deux formateurs peuvent avoir commencé chacun une copie : il faut une règle d'adoption |
| Nouveau modèle `CompteRendu` | Modèle propre | Tout le parcours d'enregistrement et la reprise des brouillons à refaire : hors délai du 2/12 |

### Choix

| Sujet | Décision |
|---|---|
| Un compte rendu par session | `Brouillon.session` (lien unique, vide pour les anciens). Le premier formateur qui l'enregistre le crée ; un second qui choisit la même session ouvre celui-là (le serveur répond 409 avec le compte rendu existant, le navigateur l'adopte ; sa copie locale reste téléchargeable). |
| Droits | Lire et écrire : les formateurs rattachés à la session (`Animation.formateur_id`), via Cerbos (`formateurs` dans les attributs de `compte_rendu`). Le créateur n'a pas plus de droits qu'un autre. Lecteurs et administrateur : lecture. |
| Verrou | Table `Verrou` (compte rendu, détenteur, pris le, signe de vie, dernière saisie). Prise et signe de vie toutes les 30 s, libération à la fermeture ; libre après 2 min sans signe de vie ou 15 min sans saisie (validé le 16/11, réglages serveur). Écrire sans détenir le verrou : 423. Les autres formateurs voient « En cours de modification par X depuis 10 h 12 » et lisent en lecture seule. L'administrateur libère à la main, tracé dans l'historique. Les anciens brouillons non liés (un seul auteur) n'ont pas de verrou. |
| Révision | Inchangée (409 sur copie périmée), désormais à l'échelle de la session. |
| Veille, coupure réseau | Le poste ne répond plus : le serveur ne l'attend pas, le verrou se libère seul après 2 min sans signe de vie. Côté poste, un signe de vie en échec (ou un réveil détecté : écart d'horloge, `visibilitychange`, `online`) bascule en « Connexion perdue : votre saisie est gardée sur ce poste » ; la frappe continue en local. Au retour : si le verrou est encore à lui, rien ne change ; s'il est libre et que la révision n'a pas bougé, le poste le reprend et envoie sa saisie ; si un collègue a écrit entre-temps (révision plus récente) ou détient le verrou, le poste passe en lecture seule sur la version du serveur et propose sa copie locale (téléchargement, recopie manuelle), jamais écrasée ni fusionnée en silence. |
| Historique | Table `HistoriqueCompteRendu` : compte rendu, révision, auteur, date, liste des changements (rubrique, avant, après ; textes longs tronqués à 2 000 caractères, photos par identifiant). Ajout seul : modification et suppression refusées par le modèle et absentes de l'API comme de l'admin Django. Lecture : `GET …/brouillons/<id>/historique` pour qui peut lire le compte rendu ; panneau « Historique » en lecture seule dans le parcours (qui, quand, quelles rubriques). |
| Interne / externe | `Animation.externe` (oui/non). À l'import : interne si le nom correspond à un compte du centre, externe sinon ; l'administrateur corrige. Le compte local porte `categorie: interne|externe`. Affiché sur la carte de session et filtrable ; **aucun effet sur le rapport** (la fonction reste saisie librement). |
| Formation hors catalogue | Un formateur peut ouvrir un compte rendu « hors catalogue » (saisie libre du code et des stagiaires, marqué `horsCatalogue`) même quand le référentiel est rempli. Il n'est pas partagé (un seul auteur, pas de verrou) ; lecteurs et administrateur le voient, signalé « hors catalogue ». |

### Impacts

| Domaine | Impact |
|---|---|
| Données | Migration 0005 : `Brouillon.session`, `Animation.externe`, tables `Verrou`, `HistoriqueCompteRendu`. Réversible. Brouillons existants : non liés tant que la reprise (étape 8) ne les rattache pas. |
| Sécurité | Policy `compte_rendu` : lien par la liste des formateurs ; tests négatifs (formateur d'une autre session, lecteur qui écrit, écriture sans verrou, suppression d'historique). |
| Navigateur | Bandeau de verrou, lecture seule, signe de vie, adoption du compte rendu existant, panneau Historique, choix « hors catalogue », badge Externe. |
| Performance | 1 requête toutes les 30 s par onglet en saisie ; historique : une ligne par enregistrement accepté. |

### Risques

| Risque | Parade |
|---|---|
| Deux formateurs ont déjà chacun commencé une copie hors ligne | Le second adopte celui du serveur ; sa copie reste en local, téléchargeable, jamais fusionnée sans lui |
| Historique volumineux (enregistrement toutes les quelques secondes) | Une ligne par enregistrement, seuls les champs changés ; mesuré en recette |
| Externe sans compte | Il ne peut pas écrire : l'administrateur lui rattache un compte (point à trancher 1) |

### Points à trancher

Go du 16/11 sur les choix par défaut ci-dessous, **retenus pour avancer mais à faire valider** (direction) avant la recette.

1. Les formateurs externes reçoivent-ils tous un compte pour rédiger eux-mêmes ? **À valider** — défaut retenu : oui, même
   droits qu'un interne sur leurs sessions.
2. Une formation hors catalogue doit-elle pouvoir être ajoutée au référentiel par l'administrateur (et
   devenir partagée) ? **À valider** — défaut retenu : non en L2, saisie libre par un seul formateur.

### Étapes L2

1. Migration et modèles (`session`, `externe`, `Verrou`, `HistoriqueCompteRendu` en ajout seul) ; tests.
2. API : compte rendu unique par session (adoption 409), droits par formateurs de la session (Cerbos) ; tests négatifs.
3. API : verrou (prise, signe de vie, libération, expiration 2/15 min, libération administrateur) ; 423 sans verrou ; tests de concurrence, dont poste en veille ou coupé qui revient après qu'un collègue a écrit.
4. API : historique (diff à l'enregistrement, lecture) ; `externe` à l'import ; hors catalogue accepté.
5. Navigateur : signe de vie, perte de connexion et réveil de veille (saisie gardée, reprise ou lecture seule), bandeau et lecture seule, adoption, panneau Historique, badge Externe, choix hors catalogue ; vitest.
6. Vérification : pytest, vitest, build /cr/, essai /cr/ à deux comptes fictifs (Playwright), revue du code.

### Réalisé L2.2 (16/11/2026)

- `PUT` d'un compte rendu lié à une session qui en a déjà un : 409 `adoption` avec celui du serveur, rien n'est
  écrit ; deux créations simultanées finissent de même (unicité `Brouillon.session`).
- Le compte rendu reste rangé sous son créateur ; Cerbos reçoit `formateurs` (ceux de la session) et donne
  lecture, écriture et suppression à eux seuls, à égalité : le créateur retiré de la session perd ses droits.
  Sans formateur rattaché, la règle du propriétaire s'applique (compte rendu non orphelin).
- Un compte rendu partagé ne change pas de session (400) ; sa suppression vaut pour tous les formateurs.
- La copie de l'équipe technique n'est jamais rattachée. Hors catalogue : un seul auteur, inchangé
  (point 2, **à valider**). Comptes des externes : point 1, **à valider**.
- Laissé hors L2.2 : la lecture par l'administrateur du référentiel et la liste du lecteur, inchangées.

### Réalisé L2.3 (16/11/2026)

- Route `/cr-donnees/brouillons/<id>/verrou` : `GET` état (libre, à moi, ou nom du détenteur et heure de
  prise), `POST` prendre ou reprendre, `PATCH` signe de vie (`saisie` s'il a tapé), `DELETE` le rendre.
- Le créateur détient le verrou dès la création ; un enregistrement compte comme une saisie. Écrire ou
  supprimer sans le verrou : 423 avec l'état du verrou, rien n'est écrit.
- Expiration : 2 min sans signe de vie (`CR_VERROU_SIGNE_DE_VIE`), 15 min sans saisie (`CR_VERROU_SAISIE`).
  Un verrou expiré n'est pas prolongé : son détenteur doit le reprendre (`POST`), refusé si un collègue l'a
  pris. Les prises concurrentes sont sérialisées sur la ligne du compte rendu (un seul gagnant).
- Poste en veille ou coupé qui revient : verrou perdu ; s'il le reprend après qu'un collègue a écrit, sa
  copie est refusée (409, version du serveur jointe), la révision reste le juge.
- L'administrateur du référentiel libère à la main le verrou d'un autre (action Cerbos `deverrouiller`),
  tracé dans l'historique ; il n'écrit pas dans le compte rendu. Les brouillons à un seul auteur n'ont pas
  de verrou (404).

### Réalisé L2.4 (16/11/2026)

- Historique (`historique.py`) : une ligne par enregistrement accepté d'un compte rendu partagé, création
  comprise, avec les seules rubriques changées (avant, après). Les champs techniques (`revision`,
  `modifieLe`…) sont ignorés, les textes tronqués à 2 000 caractères, les photos notées par identifiant.
  Rien n'est noté pour un envoi refusé (409, 423) ou sans changement. Ajout seul.
- `GET /cr-donnees/brouillons/<id>/historique` : suit le droit de lecture du compte rendu (formateurs de la
  session, lecteur) ; 404 pour un brouillon à un seul auteur.
- Formateur externe à l'import : vrai si le nom ne correspond à aucun compte du centre, ou si le compte porte
  `categorie: externe` ; un compte sans catégorie est interne. La carte de session expose `formateurs[].externe`.
- Hors catalogue : `horsCatalogue: true` est accepté même avec le référentiel rempli ; le compte rendu reste
  à un seul auteur, sans verrou ni historique. Avec une session du référentiel : 400.

## 16. Cadrage du lot L3 — appel quotidien (CR-35, 20/11/2026)

### Besoin

Le formateur fait l'appel de chaque journée sur son téléphone : la liste des inscrits vient du référentiel, il
saisit un statut par stagiaire, enregistre, puis valide. Un jour à venir ne se valide pas. Les appels des jours
précédents restent consultables. Livrable : appel fait sur téléphone pour une session fictive de 5 jours.
Hors L3 : justificatif photo et correction avec motif (L4), assiduité et reprise dans le rapport (L5).

### Existant

- `Session` et `Inscription` (L1) portent la liste des inscrits ; `Inscription.absent` marque un stagiaire
  absent de toute la session (`PATCH …/inscriptions/<id>`, action `marquer_absent`) ; le compte rendu garde
  par ailleurs `present` par participant dans son contenu JSON. Deux sources, que l'appel ne remplace pas
  encore : leur unification est l'objet de L5 (assiduité).
- Droits : ressource Cerbos `session_formation` (attribut `formateurs`), formateurs de la session et
  administrateur du référentiel ; PEP par vue (`_exiger`). Concurrence : révision + 409, comme le compte rendu.
- Jours de la session : `jours_retenus` (jours ouvrés, au plus `JOURS_MAX`).

### Options

| Option | Pour | Contre |
|---|---|---|
| A. Appel rangé dans le contenu JSON du compte rendu | Rien de neuf côté serveur | Suit le verrou du compte rendu (un formateur bloque l'appel de l'autre) ; pas d'appel sans compte rendu ; L4 (traçabilité) et L5 (calcul) difficiles |
| B. Tables dédiées `Appel` (session, jour) et `Presence` (appel, inscription, statut) | Indépendant du compte rendu ; contraintes en base (un appel par jour, une ligne par inscrit) ; L4/L5 s'y greffent | Une migration, des routes et un écran nouveaux |

**Choix : B.** L'appel est un fait de la journée, pas une rubrique du rapport ; il doit vivre sans compte rendu
et sans verrou.

### Règles retenues

- Jours d'appel : les jours ouvrés de la session, du premier au `jours_retenus`-ième. Tout autre jour : 404.
- Statuts : Présent, Retard, Absent, Absent excusé (D4, **à valider**). Appel par jour, pas par demi-journée
  (D4, **à valider**).
- Enregistrer : statuts partiels permis, jour à venir permis (préparation). Valider : jour passé ou du jour
  (date du serveur), tous les inscrits renseignés, sinon 400 explicite.
- Un appel validé ne se modifie plus en L3 (409 `appel_valide`) ; sa correction avec motif arrive en L4.
- Révision : chaque enregistrement l'incrémente ; une copie périmée est refusée (409 avec l'appel du serveur).
- Un stagiaire ajouté au référentiel après l'appel apparaît sans statut ; un appel validé le garde tel quel.
- Auteur et heure de chaque enregistrement et de la validation sont conservés.

### Droits (Cerbos `session_formation`)

| Action | Qui |
|---|---|
| `lire_appel` | formateurs de la session ; lecteur, administrateur du référentiel, super-administrateur |
| `faire_appel` (enregistrer, valider) | formateurs de la session ; administrateur du référentiel |

### API

- `GET /cr-donnees/sessions/<id>/appels` : les jours d'appel avec leur état (`a_faire`, `en_cours`, `valide`).
- `GET /cr-donnees/sessions/<id>/appels/<AAAA-MM-JJ>` : les inscrits et leur statut, état, révision.
- `PUT` même adresse `{revision, statuts: {inscription: statut|null}}` : enregistre.
- `POST …/<AAAA-MM-JJ>/validation` `{revision}` : valide.

### Écran

Page « Appel » conçue pour le téléphone : choix de la session (celles du formateur), puis des jours (état de
chacun), puis la liste des stagiaires avec quatre boutons larges par ligne, une barre fixe en bas
(Enregistrer, Valider l'appel), un compteur des stagiaires restant à renseigner. Appel validé : lecture seule.
Accès depuis l'accueil et la carte de session. Jetons et composants du module existant.

### Impacts et risques

- Données : migration 0006 (deux tables, sans reprise). Aucune donnée réelle en test.
- Sécurité : PEP sur chaque route, tests négatifs (formateur d'une autre session, lecteur qui écrit).
- Risque : date du téléphone différente du serveur → le serveur seul juge du « jour à venir ».
- Risque : réseau faible en salle → la saisie reste à l'écran en cas d'échec, nouvel essai possible.

### Points à trancher (défauts appliqués, **à valider**)

1. D4 : liste des statuts ; appel par jour plutôt que par demi-journée.
2. Correction d'un appel validé : motif obligatoire (L4).
3. Administrateur du référentiel autorisé à faire l'appel à la place du formateur.

### Étapes L3

1. Modèles `Appel`/`Presence`, migration 0006 ; tests.
2. API (liste, lecture, enregistrement, validation) + Cerbos `lire_appel`/`faire_appel` ; tests négatifs.
3. Écran web mobile, accès depuis l'accueil et la carte ; vitest.
4. Vérification : pytest, vitest, build /cr/, Cerbos, essai /cr/ sur téléphone simulé (session fictive de 5 jours).

### Réalisé L3 (23/11/2026)

- Modèles `Appel`/`Presence` (migration 0006), API `…/sessions/<id>/appels[/<jour>[/validation]]`, Cerbos
  `lire_appel`/`faire_appel`, écran « Appel » pour téléphone (saisie gardée sur l'appareil, hors ligne, conflit).
- Revue de code : 8 écarts corrigés (registre `docs/revues/l3-appel.md`). Défauts ajoutés, **à valider** :
  fuseau des sites `CR_FUSEAU_APPEL` = `Africa/Douala` ; un stagiaire marqué absent de la session arrive
  « Absent » dans l'appel ; lecteur et superadmin voient l'appel en lecture seule.
- Preuves : pytest 507, Cerbos 470, vitest 235, build /cr/, Playwright 390 px sur ESSAI-2611 : 21/21.

## 17. Cadrage du lot L4 — justificatif d'absence et correction d'un appel validé (23/11/2026)

### Besoin

Un appel validé se fige (L3). Il faut pouvoir : (1) le **corriger** après coup (stagiaire arrivé en retard,
erreur de saisie) avec un **motif** et une trace ; (2) joindre à une absence ou un retard un **justificatif**
photographié au téléphone (certificat, mot d'employeur).

### Existant réutilisé

- `Appel`/`Presence` (L3, `models.py`), révision anti-conflit, `appel_json`, route par jour.
- Photos : `rendu/photos.py` `enregistrer()` ré-encode en JPEG ≤ 1600 px et range dans le stockage
  **permanent** (`CR_DONNEES/photos`), hors du cache : le ménage des aperçus (`*.png` du cache) ne les touche pas.
- Historique en ajout seul : modèle de `HistoriqueCompteRendu` (`_HistoriqueQuerySet`).
- Cerbos `session_formation` : `lire_appel` / `faire_appel` (aucune action nouvelle).

### Options comparées

| Option | Pour | Contre |
|---|---|---|
| A. Rouvrir l'appel (repasse « en cours ») puis revalider | Réutilise l'écran L3 | Perd la date de validation ; pas de motif ; appel « ouvert » visible par tous |
| **B. Correction directe d'un appel validé, motif obligatoire, historique** | Reste validé ; trace qui/quand/pourquoi/avant→après | Une route et un mode d'édition de plus |
| C. Justificatif comme pièce jointe générique (fichier quelconque) | Accepte les PDF | Fichiers non maîtrisés (taille, contenu) ; affichage mobile difficile |
| **D. Justificatif = photo ré-encodée en JPEG** | Code photo existant, poids maîtrisé, contenu assaini | Un PDF doit être photographié |

Choix : **B + D**.

### Règles retenues

- Correction : appel validé uniquement ; motif ≥ 3 caractères ; au moins un statut changé ; aucun statut vidé ;
  seulement les inscrits de l'appel ; révision + 1 ; l'appel reste validé. Une ligne `HistoriqueAppel`
  (auteur, date, motif, changements `{nom, avant, après}`).
- Justificatif : déposable sur une ligne dont le statut **enregistré** est retard, absent ou absent excusé,
  que l'appel soit en cours ou validé ; remplaçable, retirable ; chaque dépôt/retrait est tracé dans l'historique.
  Ne change pas la révision (ne heurte pas une saisie en cours). Enregistrer ou corriger la ligne vers un statut
  qui n'est plus retard ni absence retire le justificatif (tracé). Un inscrit marqué absent de la session peut
  recevoir un justificatif avant la validation : sa ligne « Absent » est alors créée.
- Lecture du justificatif sous `lire_appel` ; dépôt, retrait et correction sous `faire_appel` (défaut **à valider**).
- Retirer, remplacer ou rendre non justifiable un justificatif efface son image du disque, sauf si une autre
  ligne ou une photo de compte rendu désigne la même image (stockage par empreinte).
- L'historique garde la session et le jour : il survit à la suppression de l'appel.

### Impacts et risques

- Données : migration 0007 (champs justificatif sur `Presence`, table `HistoriqueAppel`), sans reprise.
- Sécurité : PEP sur chaque route ; image ré-encodée (aucun fichier brut servi) ; tests négatifs
  (lecteur, formateur d'une autre session, technique).
- Taille : corps limité à 25 Mo (gateway et Django), réduit à ≤ 1600 px à la réception.
- Données personnelles : un justificatif peut être médical ; servi en `private, no-cache`, jamais dans le rapport.

### Points à trancher (défauts appliqués, **à valider**)

1. Qui corrige : les mêmes que ceux qui font l'appel (formateurs de la session, admin référentiel).
2. Justificatif photo seulement (pas de PDF).
3. Durée de conservation des justificatifs : effacés au retrait ; sinon gardés tant que l'appel existe.

### Étapes L4

1. Modèle + migration 0007 ; 2. API correction / justificatif + tests négatifs ; 3. écran (« Corriger l'appel »,
« Justificatif » / « Voir », historique) + vitest ; 4. revue, Playwright 390 px, commit.

### Réalisé L4 (23/11/2026)

- `Presence.justificatif*`, `HistoriqueAppel` (ajout seul, migration 0007) ; API `…/appels/<jour>/correction`,
  `…/justificatifs/<inscription>` (PUT/DELETE, image `.jpg` sous `lire_appel`) ; écran « Corriger l'appel »
  (motif ≤ 500 caractères), « Joindre / Remplacer / Voir / Retirer », historique.
- Revue de code : 8 écarts corrigés (registre `docs/revues/l4-justificatif.md`), dont : image effacée au retrait
  (remplace « aucune purge ») ; justificatif retiré quand le statut enregistré n'est plus justifiable ; dépôt
  sans statut enregistré refusé (409 `sans_statut`) ; réponse tardive ignorée après changement de jour.
- Contre-revue (passe 2) : 10 écarts corrigés — refus du justificatif codés (`introuvable`, `image`) ;
  image libérée à la suppression d'une session ; image réécrite si un effacement concurrent l'a emportée ;
  échec d'effacement ou exception imprévue sans 500 ni fichier orphelin ; statut effectif (ligne vide d'un
  absent de session = absent) ; aller-retour de jour sans réponse tardive appliquée.
- Preuves : pytest 568, vitest 247, build /cr/, Playwright 390 px sur ESSAI-2611 : 21/21 (après passe 2).

## 18. Cadrage du lot L5 — assiduité et reprise dans le rapport (23/11/2026)

### Besoin

L'appel (L3/L4) dit qui était là chaque jour ; le compte rendu garde à part une case « présent » par
stagiaire (`participants[].present`), pré-remplie par `Inscription.absent`. Deux sources peuvent se
contredire. L5 : (1) calculer l'assiduité de chaque stagiaire à partir des appels ; (2) en faire la source
unique de la présence du compte rendu ; (3) la reprendre dans le rapport.

### Existant

- `Appel` (état `valide`), `Presence.statut` ; statut effectif : ligne vide d'un absent de session = absent.
- `referentiel.reimposer()` réécrit, à chaque enregistrement d'un compte rendu lié, ce qui vient du
  référentiel ; la copie de l'écran reprend la version corrigée (`surveillerReprise`).
- `present !== false` filtre les stagiaires partout (résultats, fiches, notes, page 4 du rapport).
- Page 4 du modèle : tableau « Nom complet | Pays », une ligne répétée par stagiaire présent.

### Options

| Option | Pour | Contre |
|---|---|---|
| A. L'écran calcule l'assiduité en lisant les appels | Rien côté serveur | Calcul en double, le rapport dépend de l'écran ouvert |
| **B. Le serveur calcule et l'impose au compte rendu (`reimposer`) et à la session** | Une seule règle, testée côté serveur ; même chemin que l'identité des stagiaires | La case « présent » n'est plus libre dès qu'un appel est validé |
| C. Reprise en texte (phrase dans le bilan) | Aucun changement du modèle | Réécrit un texte du formateur (refusé) |
| **D. Colonne « Assiduité » dans le tableau de la page 4** | Lisible, une valeur par stagiaire, sans comparaison | Modèle modifié ; colonne à retirer sans appel |

Choix : **B + D**.

### Règles retenues (défauts **à valider**)

- Seuls les appels **validés** comptent. Par stagiaire : jours relevés (appels validés où il a un statut
  effectif), présences (présent + retard), retards, absences, absences excusées.
- Présence au compte rendu : dès qu'un stagiaire a au moins un jour relevé, `present` = au moins une
  présence ; la case est alors grisée « d'après l'appel ». Sans jour relevé : règle actuelle (case libre).
- Rapport : colonne « Assiduité » = « 4 / 5 jours » (« dont 1 retard » si besoin) ; colonne retirée quand
  aucun stagiaire n'a de jour relevé (session sans appel validé, anciens comptes rendus).
- Aucun taux ni ordre entre stagiaires (pas de classement).

### Impacts et risques

- Pas de migration (calcul à la volée, une requête par session ou liste de sessions).
- Modèle PPTX : une colonne ajoutée page 4 (largeurs réparties) ; retrait générique d'une colonne au rendu.
- Risque : appel validé après le dernier enregistrement du compte rendu → l'écran aligne le brouillon à
  l'ouverture (si modifiable) ; le serveur le refait à l'enregistrement suivant.

### Étapes L5

1. `assiduite.py` (calcul) + `reimposer` + `session_json` ; pytest.
2. Écran : alignement à l'ouverture, case grisée et « n / m j » ; vitest.
3. Rapport : colonne du modèle, `{stagiaire_assiduite}`, retrait de colonne ; tests rendu + vitest.
4. Vérification : pytest, vitest, build, essai 5186, revue.

### Réalisé L5 (24/11/2026)

- Serveur : `assiduite.py` calcule, par stagiaire, jours relevés, présences, retards, absences (dont
  excusées) sur les appels validés des jours retenus, en quatre requêtes ; `reimposer` aligne la présence
  sur l'appel à chaque enregistrement et reporte l'assiduité ; la liste des sessions la fournit.
- Écran : le brouillon se cale sur l'appel le plus récent (marqueur `maj`), case « présent » grisée et
  mention « D'après l'appel : n / m j » ; les imports ne forcent plus la présence d'un stagiaire relevé.
- Rapport : colonne « Assiduité » (`{stagiaire_assiduite}`) dans le modèle, retirée quand aucun stagiaire
  n'est relevé (`@sans_colonnes`).
- Revue `docs/revues/l5-assiduite.md` : 4 écarts corrigés, contre-revue sans nouvel écart.
- Preuves : pytest 592, vitest 264, build, essai 5186 6/6.
