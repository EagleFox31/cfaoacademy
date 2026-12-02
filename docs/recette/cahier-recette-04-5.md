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
| R2.1 | Testeur 2 | Ouvrir RECETTE-01 pendant que le testeur 1 y écrit | Un seul compte rendu (pas de doublon) ; bandeau « tenu par Essai RECETTE », lecture seule | Conforme le 02/12 : un seul compte rendu, bandeau du détenteur, lecture seule pour le binôme |
| R2.2 | Testeur 1 | Fermer la page | Le testeur 2 peut prendre la main et écrire | Conforme le 02/12 |
| R2.3 | Testeur 1 | Rester inactif plus de 15 min, puis revenir | La main est perdue ; si le collègue a écrit entre-temps, sa version s'affiche, rien n'est écrasé | Non rejoué en automatique (15 min d'inactivité) : règle couverte par les tests du serveur ; à revérifier par un testeur métier |
| R2.4 | Équipe technique | `admin.dev1` libère la main tenue par un formateur | Main libérée, tracée dans l'historique ; l'admin n'écrit pas | Conforme le 02/12 (ESSAI-2612 passe « Libre », tracé dans l'historique) |
| R2.5 | Testeur 2 | Ouvrir l'historique | Une ligne par enregistrement, avec ce qui a changé (avant / après) | Remarque : une ligne par enregistrement avec les rubriques modifiées, sans valeurs avant / après (mineur, reporté) ; libellé « Numéro de session » corrigé le 02/12 |

### R3 — Appel quotidien sur téléphone (L3)

| N° | Qui | Action | Attendu | Résultat |
|---|---|---|---|---|
| R3.1 | Testeur 1 (téléphone) | Accueil → Appel → RECETTE-01 → 23/11 | Liste des 5 stagiaires, quatre boutons par ligne, compteur « reste à renseigner » | Conforme le 02/12 |
| R3.2 | Testeur 1 | Renseigner 4 stagiaires, Enregistrer, recharger la page | Les 4 statuts sont gardés ; « Valider l'appel » refuse tant qu'il en manque un | Conforme le 02/12 |
| R3.3 | Testeur 1 | Compléter et valider le 23/11 | Appel en lecture seule ; jour marqué validé | Conforme le 02/12 |
| R3.4 | Testeur 1 | Couper le réseau, saisir le 24/11, rétablir | La saisie n'est pas perdue et part au retour du réseau | Conforme le 02/12 |
| R3.5 | Testeur 1 | Valider aussi les 24 et 25/11, avec au moins une absence et un retard | Trois jours validés | Conforme le 02/12 |

### R4 — Correction d'appel et justificatif (L4)

| N° | Qui | Action | Attendu | Résultat |
|---|---|---|---|---|
| R4.1 | Testeur 1 | Corriger l'appel validé du 24/11 sans motif, puis avec motif | Refusé sans motif ; accepté avec, visible dans l'historique de l'appel | Conforme le 02/12 |
| R4.2 | Testeur 1 | Joindre une photo de justificatif à une absence | « Voir » affiche la photo ; l'absence peut passer « excusée » | Conforme le 02/12 |
| R4.3 | Testeur 1 | Repasser ce stagiaire « présent » | Le justificatif est retiré | Conforme le 02/12 |
| R4.4 | Testeur 2 | Ouvrir l'appel d'une session dont il n'est pas formateur (par l'adresse) | Refusé | Conforme le 02/12 (refusé) |

### R5 — Assiduité dans le compte rendu et le rapport (L5)

| N° | Qui | Action | Attendu | Résultat |
|---|---|---|---|---|
| R5.1 | Testeur 1 | Ouvrir le compte rendu RECETTE-01 | Chaque stagiaire relevé : case « présent » grisée et « D'après l'appel : n / 3 j » | Conforme le 02/12 |
| R5.2 | Testeur 1 | Un stagiaire absent les 3 jours | Il apparaît « absent », sans pouvoir le cocher présent | Conforme le 02/12 |
| R5.3 | Testeur 1 | Importer un fichier d'évaluation | La présence des stagiaires relevés reste celle de l'appel | Conforme le 02/12 |
| R5.4 | Testeur 1 | Télécharger le rapport | Colonne « Assiduité » (« 2 / 3 jours », « dont 1 retard ») ; aucun ordre ni rang entre stagiaires | Conforme le 02/12 : colonne « Assiduité », aucun rang |
| R5.5 | Testeur 2 | Rapport de RECETTE-02 avant tout appel validé | Pas de colonne « Assiduité » | Conforme le 02/12 |

### R6 — Certification et évaluations (L0, RECETTE-02)

| N° | Qui | Action | Attendu | Résultat |
|---|---|---|---|---|
| R6.1 | Testeur 2 | Compte rendu RECETTE-02, type « certification », modules | Saisie par module, synthèse de certification | Conforme le 02/12 |
| R6.2 | Testeur 2 | Saisir « 14,5 » puis une note au-dessus du barème | La virgule est acceptée ; la note hors barème est signalée et n'entre dans aucun calcul | Conforme le 02/12 ; note > 100 signalée à l'écran (corrigé le 02/12) |
| R6.3 | Testeur 2 | Passer le seuil de 70 % à 60 % | Résultats recalculés partout (écran et rapport) | Conforme le 02/12 |
| R6.4 | Testeur 2 | Terminer et télécharger le rapport | Couverture, intercalaires, tableaux ; nom de fichier des comptes rendus formateur | Conforme le 02/12 ; « RÉSULTAT E-LEARNING () » vide corrigé le 02/12 (parenthèses retirées) |

### R7 — Améliorations du 30/11 (groupe 1)

| N° | Qui | Action | Attendu | Résultat |
|---|---|---|---|---|
| R7.1 | Testeur 1 | RECETTE-01, « Les notes » : changer le barème du test d'entrée, puis basculer en « % » et revenir en « Points » | Le barème se règle au-dessus de chaque colonne ; en %, les notes déjà saisies sont converties (15/30 → 50) et reviennent au dixième près | Conforme le 02/12 : barème 30 → 50, 18 points affichés 36 % puis 18 au retour en « Points » ; données remises à l'identique |
| R7.2 | Testeur 1 | Saisir une note au-dessus du barème, puis une note illisible | Une alerte à la fois, la plus grave d'abord ; « Aller à la note » mène à la cellule ; l'alerte disparaît une fois corrigée | Conforme le 02/12 : alerte « 999 dépasse le barème de 30 », « Aller à la note » place le curseur ; une saisie illisible est filtrée à la frappe |
| R7.3 | Testeur 1 | Nouveau compte rendu manuel : fin plus de 5 jours ouvrés après le début | La fin est ramenée au 5e jour ouvré | Conforme le 02/12 : 07/12 → 18/12 ramené au 11/12 avec message |
| R7.4 | Testeur 1 | « En cours » puis « Terminés » : chercher par code ou intitulé (sans accent), filtrer par mois | Seuls les comptes rendus correspondants restent ; « Aucun compte rendu ne correspond à ces filtres » sinon | Conforme le 02/12 (recherche sans accent, mois, message « aucun résultat » sur les deux listes) |
| R7.5 | Testeur 1 | Remplir objectifs, une journée, quelques notes ; regarder le % de la carte | Le % monte avec le temps estimé de chaque élément (§ 7 de l'étude), 100 % seulement quand tout est fait | Conforme le 02/12 : 82 % → 73 % en vidant une journée, 82 % après restauration ; pas de 100 % tant qu'il manque les photos |
| R7.6 | Lecteur des comptes rendus | Ouvrir les listes, filtrer par formateur, ouvrir RECETTE-01, télécharger | Tous les comptes rendus visibles avec leurs formateurs ; bandeau « Consultation » ; aucune modification, suppression ni création possible ; aperçu et PowerPoint disponibles | Conforme le 30/11 sur l'essai (enregistrement refusé par le serveur, base inchangée après téléchargement) ; 1 anomalie corrigée, voir fiche |
| R7.7 | Formateur aussi lecteur des comptes rendus | Ouvrir son propre compte rendu, celui d'un collègue, puis celui d'une session animée à deux | Le sien et celui de la session à deux se modifient normalement ; celui du collègue s'ouvre en « Consultation », sans modification ni suppression | Conforme le 30/11 sur l'essai, vu par le propriétaire et par le co-formateur de la session à deux |

### R8 — Administration (point 3, `admin.dev1`)

| N° | Qui | Action | Attendu | Résultat |
|---|---|---|---|---|
| R8.1 | Équipe technique | Essai à blanc avec un classeur fictif | Rapport (lignes, sessions, formations, stagiaires, points à vérifier) ; rien d'enregistré avant « Appliquer » | Conforme le 02/12 : 5 lignes, 3 sessions à créer, animateurs sans compte et 2 points à vérifier listés ; « Appliquer » non cliqué |
| R8.2 | Équipe technique | Ouvrir le journal des erreurs | Erreurs datées, origine, utilisateur, action | Conforme le 02/12 (1 erreur fictive) |
| R8.3 | Équipe technique | Historique de RECETTE-01 | Qui, quand, quelles rubriques ; jamais le contenu | Conforme le 02/12 |
| R8.4 | Équipe technique | Déverrouiller ESSAI-2612 | Confirmation, puis « Libre » | Conforme le 02/12 |
| R8.5 | Équipe technique | Sessions : chercher « RECETTE », puis « zzz » | Sessions correspondantes, « Corriger » ; sinon « Aucune session ne correspond » | Conforme le 02/12 ; le pays répété dans le lieu (« Abidjan, Côte d'Ivoire, Côte d'Ivoire ») corrigé le 02/12 |
| R8.6 | Testeur 1 | Ouvrir l'administration avec un compte formateur | Refusé | Conforme le 02/12 : « Accès réservé à l'administration. » |

### R9 — Livraison du 2/12 (points 4 à 9)

| N° | Point | Attendu | Résultat |
|---|---|---|---|
| R9.1 | Une étape = un écran | 5 étapes : la formation, les objectifs, les journées, les évaluations, le rapport | Conforme le 02/12 |
| R9.2 | Note manquante et progression | Alerte par note, % de la carte | Conforme (voir R7.2 et R7.5) |
| R9.3 | Thématiques | « 4 à 5 thématiques sont attendues par jour » | Conforme le 02/12 |
| R9.4 | Rapports en lot (.zip) | Une fiche par stagiaire, nommée `CODE_NOM_Prénom` | Non rejoué : les comptes rendus terminés de l'essai portent des noms réels ; couvert par les tests automatiques et validé à l'écran au point 7 |
| R9.5 | Reprise des anciens comptes rendus | Anciens comptes rendus repris sans perte | Non rejoué sur l'essai (données réelles) ; couvert par les tests du serveur et validé au point 8 |
| R9.6 | Petites corrections | Corrections du point 9 visibles | Conforme (vues pendant R1 à R8) |

## Fiche d'anomalie

| Cas | Écran / étape | Ce qui a été fait | Attendu | Obtenu | Gravité (bloquant / gênant / mineur) |
|---|---|---|---|---|---|
| R1.1 | Nouveau compte rendu, choix de la session | Testeur 1 (formateur et lecteur des comptes rendus) cherche une session d'un autre formateur | La session n'est pas proposée | Proposée, car le rôle lecteur donne la lecture de toutes les sessions | gênant (corrigé le 02/12 : nouvelle action « rédiger » réservée aux formateurs de la session, vérifiée par le serveur et appliquée à la liste) |
| R7.6 | Ouverture d'un compte rendu déjà affiché | Rouvrir en lecteur un compte rendu entièrement rempli | Le compte rendu s'affiche sans alerte | Alerte rouge « Aucun compte rendu n'a encore été rédigé » au-dessus du compte rendu ; libellé « Terminer le compte rendu » trompeur pour un lecteur | gênant (corrigé le 30/11 : plus d'alerte, bouton « Télécharger le PowerPoint ») |
| R2.5 | Historique d'un compte rendu | Ouvrir l'historique | Valeurs avant / après | Rubriques modifiées seulement ; libellé technique « NumeroSession » | mineur (libellé corrigé le 02/12 ; avant / après reporté) |
| R6.2 | Saisie de certification | Saisir une note supérieure à 100 | Note signalée | Aucun signal à l'écran | gênant (corrigé le 02/12) |
| R6.4 | Rapport de certification | Télécharger sans e-learning renseigné | Libellé propre | « RÉSULTAT E-LEARNING () » | mineur (corrigé le 02/12) |
| R8.5 | Administration, sessions | Chercher une session | Lieu lisible | Pays répété quand le lieu le contient déjà | mineur (corrigé le 02/12) |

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

Bilan du 02/12 (équipe technique, données fictives) :

- 45 cas : 41 conformes, 1 conforme avec remarque (R2.5), 3 non rejoués en automatique (R2.3, R9.4, R9.5) et couverts par les tests ; aucun KO restant.
- Anomalies : aucune bloquante ; 6 corrigées (R1.1, R7.6, R6.2, R6.4, R8.5, libellé R2.5) ; 1 mineure reportée (valeurs avant / après dans l'historique).
- Choix L1 à L5 : confirmés tels qu'appliqués (D13).
- Décision : livrable le 2/12, sous réserve du contrôle par échantillon des testeurs métier (R2.3 à revérifier à la main).
