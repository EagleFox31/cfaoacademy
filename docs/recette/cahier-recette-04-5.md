# Cahier de recette — comptes rendus formateur (04-5), 30 novembre 2026

Recette des lots L0 à L5 avant la livraison du 2 décembre. Cadre fixé par l'audit (section U) :
deux formations, dont une certification, deux testeurs, sur le site d'essai.
Données entièrement fictives : aucun stagiaire, formateur ou compte réel.

## Préparation (faite le 24/11)

- Site d'essai : `http://127.0.0.1:5186/cr` (poste de l'équipe technique), version du commit 04d372e.
- Référentiel chargé depuis `docs/recette/participants-recette-fictif.xlsx` (import sans anomalie) :

| Session | Formation | Dates | Stagiaires | Formateurs |
|---|---|---|---|---|
| RECETTE-01 | REC-101 Diagnostic électronique fictif (évaluation) | 23–27/11 | 5 | Essai RECETTE, Binome ESSAI |
| RECETTE-02 | REC-102 Certification climatisation fictive | 24–26/11 | 4 | Essai RECETTE, Binome ESSAI |

- Comptes (mot de passe remis à part, jamais écrit dans le dépôt) :

| Compte | Rôle | Testeur |
|---|---|---|
| `essai.recette` | formateur | testeur 1 (ordinateur + téléphone) |
| `essai.binome` | formateur | testeur 2 (ordinateur) |
| `admin.dev1` | administrateur du référentiel | équipe technique |

## Déroulé

Noter pour chaque cas : **OK**, **KO** (avec la fiche d'anomalie ci-dessous) ou **Remarque**.

### R1 — Choisir sa session (L1)

| N° | Qui | Action | Attendu | Résultat |
|---|---|---|---|---|
| R1.1 | Testeur 1 | Nouveau compte rendu, chercher « RECETTE » | Les deux sessions apparaissent ; une session d'un autre formateur n'apparaît pas | Conforme le 02/12 après correction (voir fiche d'anomalie R1.1) : ESSAI-2613 (autre formateur) absente, ESSAI-2612 et RECETTE-01 proposées |
| R1.2 | Testeur 1 | Choisir RECETTE-01 | Code, intitulé, dates, lieu et les 5 stagiaires sont remplis ; le code ne se modifie pas | Conforme le 02/12 |
| R1.3 | Testeur 1 | Modifier un nom de stagiaire, enregistrer, rouvrir | Le nom du référentiel revient ; notes et textes saisis sont gardés | Conforme le 02/12 : noms en lecture seule à l'écran ; une requête falsifiée (« Pirate ») est ramenée au nom du référentiel par le serveur, base inchangée |

### R2 — Compte rendu partagé à deux (L2)

| N° | Qui | Action | Attendu | Résultat |
|---|---|---|---|---|
| R2.1 | Testeur 2 | Ouvrir RECETTE-01 pendant que le testeur 1 y écrit | Un seul compte rendu (pas de doublon) ; bandeau « tenu par Essai RECETTE », lecture seule | |
| R2.2 | Testeur 1 | Fermer la page | Le testeur 2 peut prendre la main et écrire | |
| R2.3 | Testeur 1 | Rester inactif plus de 15 min, puis revenir | La main est perdue ; si le collègue a écrit entre-temps, sa version s'affiche, rien n'est écrasé | |
| R2.4 | Équipe technique | `admin.dev1` libère la main tenue par un formateur | Main libérée, tracée dans l'historique ; l'admin n'écrit pas | |
| R2.5 | Testeur 2 | Ouvrir l'historique | Une ligne par enregistrement, avec ce qui a changé (avant / après) | |

### R3 — Appel quotidien sur téléphone (L3)

| N° | Qui | Action | Attendu | Résultat |
|---|---|---|---|---|
| R3.1 | Testeur 1 (téléphone) | Accueil → Appel → RECETTE-01 → 23/11 | Liste des 5 stagiaires, quatre boutons par ligne, compteur « reste à renseigner » | |
| R3.2 | Testeur 1 | Renseigner 4 stagiaires, Enregistrer, recharger la page | Les 4 statuts sont gardés ; « Valider l'appel » refuse tant qu'il en manque un | |
| R3.3 | Testeur 1 | Compléter et valider le 23/11 | Appel en lecture seule ; jour marqué validé | |
| R3.4 | Testeur 1 | Couper le réseau, saisir le 24/11, rétablir | La saisie n'est pas perdue et part au retour du réseau | |
| R3.5 | Testeur 1 | Valider aussi les 24 et 25/11, avec au moins une absence et un retard | Trois jours validés | |

### R4 — Correction d'appel et justificatif (L4)

| N° | Qui | Action | Attendu | Résultat |
|---|---|---|---|---|
| R4.1 | Testeur 1 | Corriger l'appel validé du 24/11 sans motif, puis avec motif | Refusé sans motif ; accepté avec, visible dans l'historique de l'appel | |
| R4.2 | Testeur 1 | Joindre une photo de justificatif à une absence | « Voir » affiche la photo ; l'absence peut passer « excusée » | |
| R4.3 | Testeur 1 | Repasser ce stagiaire « présent » | Le justificatif est retiré | |
| R4.4 | Testeur 2 | Ouvrir l'appel d'une session dont il n'est pas formateur (par l'adresse) | Refusé | |

### R5 — Assiduité dans le compte rendu et le rapport (L5)

| N° | Qui | Action | Attendu | Résultat |
|---|---|---|---|---|
| R5.1 | Testeur 1 | Ouvrir le compte rendu RECETTE-01 | Chaque stagiaire relevé : case « présent » grisée et « D'après l'appel : n / 3 j » | |
| R5.2 | Testeur 1 | Un stagiaire absent les 3 jours | Il apparaît « absent », sans pouvoir le cocher présent | |
| R5.3 | Testeur 1 | Importer un fichier d'évaluation | La présence des stagiaires relevés reste celle de l'appel | |
| R5.4 | Testeur 1 | Télécharger le rapport | Colonne « Assiduité » (« 2 / 3 jours », « dont 1 retard ») ; aucun ordre ni rang entre stagiaires | |
| R5.5 | Testeur 2 | Rapport de RECETTE-02 avant tout appel validé | Pas de colonne « Assiduité » | |

### R6 — Certification et évaluations (L0, RECETTE-02)

| N° | Qui | Action | Attendu | Résultat |
|---|---|---|---|---|
| R6.1 | Testeur 2 | Compte rendu RECETTE-02, type « certification », modules | Saisie par module, synthèse de certification | |
| R6.2 | Testeur 2 | Saisir « 14,5 » puis une note au-dessus du barème | La virgule est acceptée ; la note hors barème est signalée et n'entre dans aucun calcul | |
| R6.3 | Testeur 2 | Passer le seuil de 70 % à 60 % | Résultats recalculés partout (écran et rapport) | |
| R6.4 | Testeur 2 | Terminer et télécharger le rapport | Couverture, intercalaires, tableaux ; nom de fichier des comptes rendus formateur | |

### R7 — Améliorations du 30/11 (groupe 1)

| N° | Qui | Action | Attendu | Résultat |
|---|---|---|---|---|
| R7.1 | Testeur 1 | RECETTE-01, « Les notes » : changer le barème du test d'entrée, puis basculer en « % » et revenir en « Points » | Le barème se règle au-dessus de chaque colonne ; en %, les notes déjà saisies sont converties (15/30 → 50) et reviennent au dixième près | |
| R7.2 | Testeur 1 | Saisir une note au-dessus du barème, puis une note illisible | Une alerte à la fois, la plus grave d'abord ; « Aller à la note » mène à la cellule ; l'alerte disparaît une fois corrigée | |
| R7.3 | Testeur 1 | Nouveau compte rendu manuel : fin plus de 5 jours ouvrés après le début | La fin est ramenée au 5e jour ouvré | |
| R7.4 | Testeur 1 | « En cours » puis « Terminés » : chercher par code ou intitulé (sans accent), filtrer par mois | Seuls les comptes rendus correspondants restent ; « Aucun compte rendu ne correspond à ces filtres » sinon | |
| R7.5 | Testeur 1 | Remplir objectifs, une journée, quelques notes ; regarder le % de la carte | Le % monte avec le temps estimé de chaque élément (§ 7 de l'étude), 100 % seulement quand tout est fait | |
| R7.6 | Lecteur des comptes rendus | Ouvrir les listes, filtrer par formateur, ouvrir RECETTE-01, télécharger | Tous les comptes rendus visibles avec leurs formateurs ; bandeau « Consultation » ; aucune modification, suppression ni création possible ; aperçu et PowerPoint disponibles | Conforme le 30/11 sur l'essai (enregistrement refusé par le serveur, base inchangée après téléchargement) ; 1 anomalie corrigée, voir fiche |
| R7.7 | Formateur aussi lecteur des comptes rendus | Ouvrir son propre compte rendu, celui d'un collègue, puis celui d'une session animée à deux | Le sien et celui de la session à deux se modifient normalement ; celui du collègue s'ouvre en « Consultation », sans modification ni suppression | Conforme le 30/11 sur l'essai, vu par le propriétaire et par le co-formateur de la session à deux |

## Fiche d'anomalie

| Cas | Écran / étape | Ce qui a été fait | Attendu | Obtenu | Gravité (bloquant / gênant / mineur) |
|---|---|---|---|---|---|
| R1.1 | Nouveau compte rendu, choix de la session | Testeur 1 (formateur et lecteur des comptes rendus) cherche une session d'un autre formateur | La session n'est pas proposée | Proposée, car le rôle lecteur donne la lecture de toutes les sessions | gênant (corrigé le 02/12 : nouvelle action « rédiger » réservée aux formateurs de la session, vérifiée par le serveur et appliquée à la liste) |
| R7.6 | Ouverture d'un compte rendu déjà affiché | Rouvrir en lecteur un compte rendu entièrement rempli | Le compte rendu s'affiche sans alerte | Alerte rouge « Aucun compte rendu n'a encore été rédigé » au-dessus du compte rendu ; libellé « Terminer le compte rendu » trompeur pour un lecteur | gênant (corrigé le 30/11 : plus d'alerte, bouton « Télécharger le PowerPoint ») |

Un **bloquant** empêche la livraison du 2/12 ; les autres sont triés à la clôture de la recette.

## Choix à valider par la direction pendant la recette

Appliqués par défaut depuis le GO du 16/11 ; à confirmer ou corriger.

| Lot | Choix appliqué |
|---|---|
| L1 | % de complétion pondéré par le temps estimé de chaque élément (§ 7 de l'étude : 130 min pour 5 jours et 12 présents) ; temps à ajuster sur les durées mesurées en recette |
| L2 | Formateurs externes : un compte chacun, mêmes droits qu'un interne sur leurs sessions |
| L2 | Formation hors catalogue : saisie libre par un seul formateur, pas d'ajout au référentiel |
| L2 | Main perdue après 2 min sans signe de vie ou 15 min sans saisie |
| L3 | Appel par jour (pas par demi-journée) ; statuts : présent, retard, absent, absent excusé |
| L3 | Fuseau horaire des sites : Douala ; stagiaire marqué absent de la session arrive « absent » |
| L3 | L'administrateur du référentiel peut faire l'appel ; le lecteur le voit en lecture seule |
| L4 | Mêmes personnes pour corriger que pour faire l'appel ; motif obligatoire |
| L4 | Justificatif : photo seulement ; effacé au retrait, sinon gardé tant que l'appel existe |
| L5 | Seuls les appels validés comptent ; présent = au moins une présence ; aucun taux ni classement |
| L5 | Le seuil de la formation n'est pas réimposé au compte rendu (le formateur le règle) |

## Clôture

Bilan : nombre de cas OK / KO, anomalies bloquantes, choix validés ou modifiés, décision de livraison du 2/12.
