# Registre de revue — maquettes basse fidélité v4 du module comptes rendus (02/12/2026)

Passe 1 : contre-revue de la v4 (auditeur). Corrections publiées en v4.1 (canevas, version 10 et suivantes).

| N° | Fichier | Classe | Correction | Statut |
|----|---------|--------|------------|--------|
| 1 | canvas.json (note n3) | Note contradictoire, reste de la v3 | Phrase « indicateur 1–5 cliquable » supprimée ; sous-groupes = journées ; vérification des évaluations ; sous-groupe ajouté à l'étape 4 | corrigé |
| 2 | VueEnsemble, Journees | Fil d'Ariane qui saute un niveau | Fil « Comptes rendus › Tous les comptes rendus › FOR-A12 [› Jour 2] » ; accueil titré « Comptes rendus » | corrigé (DECISIONS 02/12, v4 point 6) |
| 3 | Main, Liste, VueEnsemble, Journees | Deux échelles de statuts, deux formulations de l'avancement | Échelle unique limitée à l'intérieur d'un compte rendu ; « À rédiger / En cours / Terminé » conservé pour le compte rendu (décision antérieure) ; avancement « N étapes terminées sur 5 » partout ; « Facultatif » devient une mention | corrigé |
| 4 | Journees, titres | Renvoi à un nom de page qui n'existe plus (« vue d'ensemble ») | « Enregistrer et revenir à FOR-A12 » ; titres de page alignés sur les h1 ; grep « vue d'ensemble » = 0 dans les maquettes | corrigé |
| 5 | Main | Titre qui ne dit pas où l'on est (2.4.8) | h1 « Comptes rendus », salut en sous-titre, h2 « Par statut » | corrigé |
| 6 | Toutes | Ordre clavier et évitement (2.4.1) | Lien « Aller au contenu » avant la barre ; ✕ = 1er élément du module | corrigé |
| 7 | Journees, Main, Liste | Espace fixe et chevauchement du ✕ (1.4.10, 2.4.11) | Ligne collante alignée sur la colonne, collante si hauteur ≥ 600 px, scroll-padding-top 140 px ; marge de 104 px à droite sur l'accueil et la liste | corrigé |
| 8 | VueEnsemble | En-tête collant qui répète le h1 | Ligne collante absente en haut, elle apparaît une fois le titre sorti de l'écran | corrigé |
| 9 | VueEnsemble | Message de statut présent au chargement (4.1.3) | Bandeau en `role="alert"`, avec le focus à l'arrivée | corrigé |
| 10 | Journees, Liste | Rôle ARIA faux (4.1.2) | Enregistrer et Jour suivant sont des `<button>` ; onglets en `nav` de liens avec `aria-current` ; barre d'avancement en `aria-hidden` avec texte visible ; « … » a `aria-haspopup` et `aria-expanded` | corrigé |
| 11 | VueEnsemble | Motif task list incomplet | Statuts reliés par `aria-describedby` ; ▾ en `aria-hidden` | corrigé |
| 12 | Journees | Hiérarchie d'actions et noms ambigus | Un seul bouton principal ; noms accessibles explicites ; bouton « Replier » ; « L'appel du jour 2 » (D16) ; plusieurs blocs ouverts sans perte de saisie | corrigé |
| 13 | Journees | Ligne collante sur 1200 px, colonne sur 760 px | Ligne alignée sur la colonne de 760 px | corrigé |
| 14 | Main | Libellé d'interface stylé comme une annotation ; compteurs sans onglet cible | Libellés en texte normal ; note « chaque compteur ouvre son onglet » | corrigé |
| 15 | VueEnsemble | « ▸ » sur une étape inactive | « ▸ » retiré ; description passée en annotation | corrigé |
| 16 | Liste | `<title>` différent du h1 | « Tous les comptes rendus » | corrigé |
| 17 | Journees | Typographie (« ›» ») | Espace ajoutée ; « Étape » en tête de phrase et « étapes » en milieu de phrase sont corrects | corrigé / rejeté pour la casse |
| 18 | Main | Tuile désactivée en `href="#"` | Sans href, `role="link"`, `tabindex="0"`, `aria-disabled` ; l'activation affiche le message | corrigé |
| 19 | DECISIONS, étude §4.4 | Décision périmée (« sélecteur de jour compact ») | Barrée dans DECISIONS et retirée de l'étude | corrigé |
| 20 | Haute fidélité | États non maquettés : jour futur, lecture seule, volet d'appel absent, verrou d'un collègue, échec d'enregistrement, chargement, retour d'information après « Jour suivant › » | À dessiner à l'étape 3 (haute fidélité) | différé (PASSATION, étape 3) |
| 21 | Rendu | Positions et contrastes non mesurés (basse fidélité) | Mesures en haute fidélité | différé (PASSATION, étape 3) |

Passe 2 : contre-revue ciblée (registre + diff), verdict « validé avec réserves », aucun bloquant. Corrections publiées en v4.2.

| N° | Fichier | Classe | Correction | Statut |
|----|---------|--------|------------|--------|
| 22 | canvas.json (titre du tableau 3) | Renvoi à « vue d'ensemble » (apostrophe typographique, non vue en passe 1) | « page du compte rendu » ; recherche refaite sur les deux apostrophes : 0 | corrigé |
| 23 | Étude §4.1 (arbre, fil) | Décision v4 (6) non reportée | Racine « Comptes rendus », liste « Tous les comptes rendus », fil à 4 niveaux | corrigé |
| 24 | DECISIONS, ligne 15 (3) | Décision antérieure contredite sans renvoi | La ligne 16 déclare amender aussi le point (3) de la ligne 15 | corrigé |
| 25 | Étude §4.4, §5, plan, tests | Termes périmés (vue d'ensemble, `IndicateurEtapes`, menu) | Remplacés par page du compte rendu, `ListeEtapes`, ✕, tuile désactivée ; restent seulement dans le constat et le tableau d'options (historique) | corrigé |
| 26 | PASSATION | Différés 20–21 non tracés | Écrits dans PASSATION (étape 3) | corrigé |
| 27 | Journees, VueEnsemble | Régression : ✕ sur la ligne collante sous ~930 px (2.4.11, 1.4.10) | `padding-right:max(24px, calc(104px - (100vw - 760px) / 2))` sur la ligne et la colonne ; annoté ; DECISIONS (1) | corrigé (rouvre et clôt la ligne 7) |
| 28 | Main `<title>` | Titre différent du h1 | « Comptes rendus » | corrigé |
| 29 | Main, Liste | 104 px des deux côtés | 104 px à droite, 24 px à gauche | corrigé |
| 30 | Main, DECISIONS (5) | Avancement absent sur « À rédiger » | Règle précisée : avancement affiché dès que le compte rendu est commencé | corrigé |

Retour de l'utilisateur sur la capture de la page FOR-A12 (v4.3, version 13).

| N° | Fichier | Classe | Correction | Statut |
|----|---------|--------|------------|--------|
| 31 | VueEnsemble | Récit incohérent : bandeau « Jour 1 enregistré » alors que le parcours maquetté revient du jour 2 ; « Modifié par B. Binôme le 01/12 » juste après son propre enregistrement | « ✓ Jour 2 enregistré · appel encore à faire » ; « Dernier enregistrement : vous, aujourd'hui à 17:42 » ; note du canevas alignée | corrigé |
| 32 | VueEnsemble | Hiérarchie : le bandeau (cadre noir de 3 px, texte replié sur 2 lignes par l'annotation) pèse plus que le titre | Bandeau léger (filet gauche de 6 px), sur une ligne, annotation sortie du bandeau | corrigé |
| 33 | VueEnsemble | Alignement : le ▾ décale « Les journées » par rapport aux autres étapes | ▾ placé après l'intitulé | corrigé |

Demande de l'utilisateur du 02/12/2026 (v5 de la page du compte rendu, version 14).

| N° | Fichier | Classe | Correction | Statut |
|----|---------|--------|------------|--------|
| 34 | VueEnsemble | Bandeau superflu | Supprimé ; confirmation « ✓ Jour 2 enregistré à 17:42 » dans la carte de la formation (`role="status"`) | corrigé (DECISIONS, v5 du 02/12) |
| 35 | VueEnsemble | Texte posé sur la page sans conteneur | Carte collante de la formation à gauche, carte des étapes à droite ; ligne collante retirée de cette page | corrigé (DECISIONS, v5 du 02/12) |
| 36 | VueEnsemble | Journées peu lisibles (lignes de texte, icônes ✓ ● ○) | Une carte par jour : date, ce qui reste à faire, même pastille de statut que les étapes, jour en cours marqué | corrigé |
| 37 | Journees, canvas.json | Renvois au bandeau | Note du bas et note du canevas réécrites | corrigé |

Contre-revue de la v5 (auditeur, 02/12/2026), passe 1 : verdict « non validé » (un bloquant documentaire). Corrections publiées en v5.1.

| N° | Fichier | Classe | Correction | Statut |
|----|---------|--------|------------|--------|
| 38 | DECISIONS | Décision mal placée, renvoi faux | La décision v5 était dans le tableau « À confirmer en équipe », après D16 ; déplacée juste après la v4 ; renvois du registre et de l'étude par date et titre | corrigé |
| 39 | DECISIONS, précisions de navigation du 02/12, point (2) ; étude §4.4 | Décision contredite sans renvoi (icônes ✓/●/○) | La v5 déclare amender aussi le point (2) des précisions de navigation ; icônes retirées de l'étude | corrigé |
| 40 | canvas.json (n3) | Reste de l'ancienne version | « chaque jour est une carte avec un seul lien… » | corrigé |
| 41 | canvas.json (titre) | Version périmée | Titre passé en v5 | corrigé |
| 42 | VueEnsemble | Message de statut non annoncé (4.1.3) | Zone `role="status"` vide au chargement, texte injecté au retour ; ✓ en `aria-hidden` ; annoté et écrit dans DECISIONS | corrigé |
| 43 | VueEnsemble, Journees | Destination du focus non définie (2.4.3) | Focus sur le titre de la carte (`tabindex="-1"`) au retour ; annoté sur les deux pages et dans DECISIONS | corrigé |
| 44 | VueEnsemble | État sans affichage | « Dernier enregistrement : vous, le 01/12 à 17:42 » toujours affiché ; ligne ✓ seulement au retour d'un enregistrement, retirée à la navigation suivante | corrigé |
| 45 | VueEnsemble, Journees | Marge du ✕ sans plafond (1.4.10) | `clamp(24px, calc(…), 104px)` sur les 3 occurrences | corrigé |
| 46 | VueEnsemble | Mise en page qui ne tient pas à 900 px | Pastille sous le texte quand la place manque (`flex-wrap`, `.dm` 12em) ; retrait de la liste des jours ramené de 62 à 20 px | corrigé |
| 47 | VueEnsemble, DECISIONS | Carte collante plus haute que la fenêtre | Collante seulement si la fenêtre fait au moins 600 px de haut et si la carte y tient ; règle écrite dans DECISIONS | corrigé |
| 48 | VueEnsemble | `scroll-padding-top` non précisé | 96 px, annoté et dans DECISIONS | corrigé |
| 49 | VueEnsemble | h1 dans un `<aside>` (1.3.1) | `<section aria-labelledby="t-cr">` | corrigé |
| 50 | VueEnsemble | Information hors du nom accessible | « Ce qui reste à faire » relié par `aria-describedby="rjN sjN"` sur les 5 jours | corrigé |
| 51 | VueEnsemble | Jour en cours non défini et marqué seulement par le filet | Premier jour non terminé, `aria-current="step"` ; défini dans DECISIONS | corrigé |
| 52 | VueEnsemble, Journees, Main, Liste | Jours de la semaine faux | FOR-A12 du 23 au 27/11 (lundi–vendredi), Jour 2 = mardi 24/11 ; autre ligne de la liste 16–20/11 | corrigé |
| 53 | VueEnsemble | Récit incohérent, terme « rubriques » | « 3 blocs terminés sur 3 » (jour 1), « 1 bloc terminé sur 3 » (jour 2) | corrigé |
| 54 | VueEnsemble | Barre d'avancement différente de la liste | Segment « en cours » (#555) ajouté | corrigé |
| 55 | VueEnsemble | Formulation de l'avancement | « 1 journée terminée sur 5 » | corrigé |
| 56 | VueEnsemble, Journees | CSS mort | `.step`, `.jr`, `.ic`, `.st` (VueEnsemble) et `.step`, `.dchip` (Journees) supprimés | corrigé |
| 57 | DECISIONS, étude §4.4 | Report de la v5 incomplet | 1040 px, `role="status"`, focus, seuil de 900 px reportés | corrigé |
| 58 | Journees | Récit de l'heure | Ligne collante « Enregistré à 17:30 » pendant la saisie | corrigé |

Contre-revue de la v5.1 (auditeur, 02/12/2026), passe 2 : aucun bloquant ; un important et quatre mineurs, corrigés en v5.1 (même version publiée, mise à jour).

| N° | Où | Classe | Correction | Statut |
|---|---|---|---|---|
| 59 | VueEnsemble, Journees (`<main>`) | Formule fausse : réserve du ✕ calculée pour `border-box`, colonne en `content-box` | `box-sizing:border-box` sur les deux `<main>` ; contenu aligné sur l'en-tête | corrigé |
| 60 | VueEnsemble, Journees (CSS) | CSS mort restant (suite n° 56) | `.btn`, `.btn-p` retirés de VueEnsemble, `.num` de Journees | corrigé |
| 61 | canvas.json (titre) | Version incohérente avec le registre | Titre en v5.1 | corrigé |
| 62 | DECISIONS (v4 et v5), VueEnsemble | Seuil non recalculé | 930 → 920 px pour la colonne de 760 px ; seuil de 1200 px écrit pour la colonne de 1040 px | corrigé |
| 63 | VueEnsemble (annotation des jours) | Annotation et rendu en désaccord | « la pastille passe à la ligne quand la place manque » | corrigé |
| 64 | registre n° 39 | Renvoi par numéro de ligne | Renvoi par titre (précisions de navigation du 02/12, point (2)) | corrigé |
