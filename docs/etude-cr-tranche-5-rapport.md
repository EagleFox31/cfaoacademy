# Étude — tranche 5 du module /cr : étape 5 « Le rapport » en page dédiée

Référence visuelle : maquette haute fidélité **v115** (validée le 04/12, DECISIONS l.47), écrans `Rapport.dc.html`
et `RapportEdition.dc.html` (maquette publiée, lien hors dépôt). Aucune nouvelle maquette.
Plan d'ensemble : `docs/etude-cr-tranches-1-3.md` § 5 (« Tranche 5 : Le rapport […], retrait de l'assistant »).

## 1. Besoin

Dernière étape refaite du module : le formateur relit son rapport page par page, complète ce qui manque,
le marque terminé et télécharge le PowerPoint, sans passer par l'assistant à onglets.
Restes à solder (DECISIONS l.50 et l.52) : téléchargement depuis la liste sans assistant, interrupteur
« Sur l'accueil », lien « Fiche page N », remplacement des `window.confirm`.

## 2. Ce que montre la v115

- Adresse `/compte-rendu/:id/rapport`, barre fil d'Ariane + ✕, carte de contexte « Étape 5 sur 5 · Le rapport ».
- **Sommaire « Les pages du rapport »** (colonne gauche, collant) : « 38 pages · 5 à compléter », une ligne par
  section (Couverture, 1 · Les participants … 5 · Les fiches des stagiaires, Clôture) avec ✓ ou nombre à compléter,
  plage de pages ; un clic fait défiler jusqu'à la section.
- **Toutes les pages à la suite**, une carte par page : « Page N · titre », badge Prête / À compléter, phrase
  « À compléter : … » (ce qui manque, en clair), actions, puis l'aperçu de la page telle qu'elle sortira.
  - Actions sur place : « Modifier le sous-titre », « Modifier les photos », « Rédiger les remarques »,
    « Rédiger le bilan », « Rédiger / Modifier l'appréciation » → la carte passe « En modification »
    (`RapportEdition`) : champs de la page + « Enregistrer ».
  - Liens vers l'étape source : « Modifier … (étape 1 | 2 | 3 | 4) → » (titre et dates, stagiaires, objectifs,
    textes du jour, notes, avis).
  - Intercalaires de section : « Dans le rapport » (aperçu seul).
  - Page 14 « La satisfaction » : blocs « Sur la formation » et « Sur l'accueil ».
- **Pied (Clôture)** : « Marquer comme terminé » (possible quand plus rien n'est à compléter),
  « Télécharger le PowerPoint » (toujours, en l'état), « Revenir à FOR-A12 ».
- Étape 4 (`Avis.dc.html`) : interrupteur « Sur l'accueil » — « Désactivé, il n'apparaît pas dans le rapport ».
  `Notes.dc.html` : lien « Fiche page N du rapport » par stagiaire.

## 3. Existant

| Élément | État | Réutilisable |
|---|---|---|
| `components/compte-rendu/PhaseVerification.jsx` (1874 l.) | étape 5 de l'assistant : une page à la fois, modes « Remplir » / « Voir la page », production du PowerPoint, fiches en lot (.zip), téléchargement auto (`?telecharger=1`) | `composerPages`, `manquesDe`, `etatPage`, `jalonner`, `pagesARemplir`, `FormulairePage`, `PanneauPhotos`, `ApercuReel`, `lotsDesFiches` : à **extraire** dans des modules partagés, sans réécriture |
| `pages/EtapeNotes.jsx`, `EtapeAvis.jsx`, `hooks/usePageEvaluation.js` | pages de l'étape 4 (modèle des pages d'étape) | gabarit de page, `CadreModule`, `CarteContexte`, `AnnonceEnregistrement` |
| `components/cr/Confirmer.jsx` | fenêtre de confirmation du module (R4b) | remplace les `window.confirm` |
| `pages/TrainerReportNew.jsx` + `PhaseSession`, `PhaseResultats` | assistant : sert encore de pont pour l'étape 5, la saisie libre (étape 1 d'un compte rendu `manuel`) et le téléchargement depuis la liste | se retire avec cette tranche, sauf décision P2 |
| `utils/diapositives.js` | composition du PowerPoint | doit savoir omettre le bloc « accueil » |
| `window.confirm` restants | `PhaseResultats` (2), `AppelDuJour` (2), `Administration` (2), `ComptesLocaux` (2), `SessionsAdmin` (2), `JournalErreurs` (1), `confirmerNatif` | tous passent à `Confirmer` |

## 4. Options d'intégration

| Option | Pour | Contre |
|---|---|---|
| A. Habiller `PhaseVerification` dans une nouvelle route | rapide | une page à la fois ≠ v115 (toutes les pages à la suite) ; fichier de 1 874 l. encore grossi |
| **B. Nouvelle page `EtapeRapport` (v115), logique extraite de `PhaseVerification` dans des modules partagés** | conforme à la v115 ; même calcul des pages et même production qu'aujourd'hui (aucune divergence du PowerPoint) ; l'assistant garde son écran tant qu'il existe | extraction préalable à faire sans casser l'assistant (tests existants comme filet) |
| C. Réécrire le calcul des pages et la production | code neuf | risque de PowerPoint différent de celui validé ; aucun gain |

**Choix : B.**

## 5. Découpage proposé (lots livrables un à un)

| Lot | Contenu | Critères d'acceptation |
|---|---|---|
| **R5a** Extraction | `utils/pagesRapport.js` (composer, manques, états, sections) et `utils/productionRapport.js` (corps envoyé au service, production du PowerPoint, téléchargement) sortis de `PhaseVerification`, qui les importe | 642 tests verts sans modification ; PowerPoint produit identique (même corps envoyé au service, test) |
| **R5b** Page « Le rapport » | route `/compte-rendu/:id/rapport` ; sommaire collant, cartes de page (badge, « À compléter : … », aperçu), liens « (étape N) → », pied Clôture ; pont `?etape=5` → cette page ; lecteur : aperçu + téléchargement seuls | rendu conforme à `Rapport.dc.html` (1280 px et 390 px, débordement à 620 px) ; chaque lien mène à la bonne page d'étape ; tests de rendu |
| **R5c** Modification sur place | « En modification » (`RapportEdition`) via `EditionSurPlace` (option B ci-dessous) : sous-titre, photos (ajout, légende, recadrage, disposition), remarques, bilan, appréciations, rédaction assistée | un seul formulaire ouvert à la fois ; « Enregistrer » ferme et met à jour badge et sommaire ; tests |
| **R5d** Terminer / télécharger | « Marquer comme terminé » (actif à 0 page à compléter, date `termineLe`) distinct de « Télécharger le PowerPoint » (toujours, ne date rien) ; fiches individuelles (.zip) ; téléchargement depuis la liste (voir P1) | le téléchargement ne modifie jamais le compte rendu ; « terminé » seulement à 0 manque ; tests |
| **R5e** Restes de l'étape 4 (fait, `f6e630f`) | interrupteur « Sur l'accueil » (Avis) : désactivé, le bloc et ses critères sortent du rapport et du taux ; lien « Fiche page N du rapport » (Notes) vers l'ancre de la page | page 14 sans bloc accueil quand désactivé ; le lien ouvre la bonne fiche ; tests |
| **R5f** Confirmations | tous les `window.confirm` du module → `Confirmer` (+ bandeau « Annuler » là où l'action est réversible) | `grep window.confirm` vide hors tests ; tests des fenêtres |
| **R5g** Retrait de l'assistant | redirections des anciennes adresses ; suppression de `TrainerReportNew`, `PhaseResultats`, `PhaseVerification` (pour ce qui n'est plus utilisé) selon P2 | aucune route ne mène plus à l'assistant ; tests de redirection ; `grep window.confirm` vide hors tests (voir R5f) |

Chaque lot : tests, build, Playwright headed sur la recette, commit `04-5: …` + `Avancement:`, push (PR n° 32).
Auditeur à la fin de R5c (>300 lignes) et de R5g.

### R5b — choix d'implémentation

- `pages/EtapeRapport.jsx` + modèle pur `utils/pageRapport.js` (testé) ; le socle `usePageEvaluation` prend l'étape en paramètre (4 par défaut) plutôt qu'un nouveau crochet.
- Pages = `composerPages` puis intercalaires : même numérotation que le PowerPoint (`corpsDuRapport`, `pagesDesFiches`), vérifiée par test.
- Sections v115 ↔ parties : Les participants = `participants`, Les objectifs = `objectifs`, Le déroulé = `deroule`, Les résultats = `resultats` + `bilan`, Les fiches des stagiaires = `fiches` ; couverture et clôture obligatoires. L'interrupteur « Dans le rapport » de l'intercalaire écrit `parties` (comme l'écran de structure) ; une section retirée devient une ligne pointillée.
- Carte de page : badge Prête / À compléter (`manquesDe`), aperçu réel (`ApercuReel`) monté à l'approche de l'écran, cadre neutre avant ; valeurs mémorisées par page pour ne pas relancer les conversions à chaque saisie.
- Liens « (étape N) → » : couverture et participants → étape 1, objectifs → 2, jour N → page du jour N, résultats et fiches → notes, satisfaction → avis.
- Modifications sur place : faites en R5c (formulaire sous le bandeau de la carte, voir § R5c) ; le bouton n'ouvre plus l'assistant.
- Lecteur : ni bouton d'action ni interrupteur ; aperçus et téléchargement.
- Pied : « Marquer comme terminé » (inactif tant qu'il reste une page à compléter ; un clic mène alors à la première ; sinon date `termineLe`), « Télécharger le PowerPoint » (ne date rien), « Revenir à CODE ».
- `?etape=5` mène à cette page ; `?telecharger=1` reste sur l'assistant jusqu'à R5d (fiches .zip, téléchargement depuis la liste).

### R5c — choix d'implémentation (modification sur place)

**Existant mesuré.** `FormulairePage` (privé dans `PhaseVerification.jsx`) édite une page de l'assistant en écriture
directe (`maj` à chaque frappe) et montre tout ce que la page accepte (couverture : code, intitulé, période, lieu ;
jour : textes, photos, appel). La v115 (`Rapport.dc.html`, `rp-ed`) n'ouvre que ce qui se fait sur place (le reste
passe par le lien « (étape N) → ») et travaille sur un brouillon local : « Enregistrer » ou la croix
« Fermer sans enregistrer ». La rédaction assistée (`rediger`, `noterRediges`, `avant`, `perime`, `garder`) vit dans
le corps de `PhaseVerification`. Les éditeurs `EditeurParticipants`, `EditeurJournee`, `EditeurBilan`,
`BoutonsRedaction`/`AlertePerime` sont réutilisables tels quels.

| Option | Pour | Contre |
|---|---|---|
| A. Exporter `FormulairePage` et l'ouvrir dans la carte | aucun code nouveau | champs de l'étape 1/3 en double (≠ v115) ; écriture directe : la croix ne peut rien annuler |
| **B. `EditionSurPlace` (nouveau, `components/cr/`) composant les éditeurs existants, sur un brouillon local ; rédaction extraite en crochet partagé** | conforme v115 (champs propres à la page, Enregistrer / Fermer sans enregistrer) ; une seule logique de rédaction pour l'assistant et la page | extraction à faire sans casser l'assistant (tests existants comme filet) |
| C. Réécrire les éditeurs selon la v115 (barre d'outils photo, etc.) | fidélité pixel | nouvelle maquette de fait, gros volume, contraire à « partir des écrans validés » |

**Choix : B.**
- Champs par page (`champsSurPlace`, même table que `actionSurPlace`) : couverture → sous-titre ; participants →
  `EditeurParticipants` limité aux portraits et à la photo de groupe (options `seulementPhotos`, `sansLiberation`) ; jour N → `EditeurJournee` limité au volet photos
  (nouvelle option `seulementPhotos`) ; résultats → les deux remarques (+ rédaction) ; bilan → `EditeurBilan` ;
  fiche → l'appréciation (+ rédaction) et le rappel des notes.
- Brouillon local : copie du compte rendu à l'ouverture ; « Enregistrer » envoie seulement ce qui a changé,
  fusionné clé par clé dans les objets (`fusionEdition` : `textes`, `photos`, `empreintes`…) pour ne rien écraser
  d'une autre page ; seuls les objets rangés par page (`textes`, `empreintes`, `photos`, `legendes`, `dispositions`,
  `modesLegende`) sont fusionnés sous-clé par sous-clé, les autres (`photoGroupe`, `formateurs`) remplacés entiers ;
  la croix ferme sans rien écrire. Aperçus locaux (`blob:`) : les éditeurs ne libèrent rien sur la copie ; le
  formulaire, à son démontage (tout chemin de fermeture), libère ce que plus rien ne montre (`issueEdition`).
- Une page à la fois : le formulaire s'ouvre sous le bandeau de la carte (l'aperçu enregistré reste dessous) ; les
  autres boutons sur place sont inactifs (`aria-disabled`, pour garder l'infobulle v115 au clavier) ; le bouton de la page ouverte devient
  « En modification » (`aria-expanded`). Focus : premier champ à l'ouverture, bouton d'origine à la fermeture.
- Rédaction : crochet `useRedactionRapport(brouillon, maj, session)` extrait de `PhaseVerification` (même
  comportement), appelé par l'assistant et par `EditionSurPlace` (sur le brouillon local).
- Badge, phrase « À compléter » et sommaire se recalculent à l'enregistrement (même `pagesDuRapport`).
- Une seule fermeture (`fermerEdition`) : annonces v115 (« Formulaire ouvert au-dessus de la page N. », « Page
  enregistrée : … », « Modifications annulées : … »), glissement de sortie, focus au bouton d'origine (à la carte,
  puis au titre s'il a disparu). Fermeture d'office si la page est retirée, si le compte rendu passe en lecture seule
  ou si un autre compte rendu est adopté.
- Écarts assumés à la v115 (audit 7g, n° 7 et 17) :
  - objectifs : la v115 ouvre sur place disposition, ordre et légendes de leurs photos ; différé (le panneau photo
    des objectifs est privé à `EditeurObjectifs`, à extraire) : la page passe par « (étape 2) → » ;
  - bilan : un seul bouton (textes et images dans `EditeurBilan`) au lieu des deux de la v115 (« images », « textes ») ;
  - jour N : ajout et retrait de photos possibles sur place (la v115 les renvoie à l'étape 3), conformément au
    tableau des tranches ;
  - participants : sur place (portraits, photo de groupe) alors que la v115 renvoie tout à l'étape 1 ;
  - la croix reste active pendant une rédaction : la réponse du moteur est alors ignorée (rien n'est écrit).
- Hors R5c : la première rédaction automatique de l'assistant (reste à l'assistant) ; confirmation à la fermeture
  d'un formulaire modifié (R5f, `Confirmer`).

### R5d — choix d'implémentation (terminer, télécharger)

- Existant après R5c : le pied de « Le rapport » a déjà « Marquer comme terminé » (date `termineLe`, focus passé à
  « Télécharger ») et « Télécharger le PowerPoint » (ne date rien). Restent à l'assistant : les fiches individuelles
  (.zip, D9) et le téléchargement lancé depuis la liste (`?telecharger=1` → assistant, étape 5, production auto).
- v115 : le pied du rapport n'a que les deux boutons ; la liste a, par ligne terminée, « Télécharger le PowerPoint
  de CODE ». Les fiches (.zip) n'y figurent pas : elles restent une ligne discrète sous le pied, montrée seulement
  quand le compte rendu est terminé et a des fiches (D9, lecteur compris), même libellé que l'assistant.
- Liste (P1 = a) : le clic prépare le PowerPoint sans quitter la liste. Une fonction `preparerDepuisLaListe` lit le
  compte rendu (serveur, sinon cette copie), sa session (liste du formateur, sinon service), recalcule synthèse,
  pages et corps comme la page (mêmes fonctions extraites : `sessionDuRapport`, `syntheseDu`, `photosATransmettre`,
  `corpsDuRapport`) ; les photos n'y sont prises que par leur identifiant serveur (`ref`). Bouton de la ligne :
  roue et « Préparation… » (`aria-busy`), une annonce `role="status"` sous le tableau à la fin ou en cas d'échec du
  service. Repli (b) : compte rendu introuvable, non terminé ou photo sans identifiant serveur → la page
  « Le rapport » avec `?telecharger=1`, qui lance le téléchargement une fois prête (photos envoyées), puis retire
  le paramètre de l'adresse.
- Adresses : `?telecharger=1` (liste, anciens liens, assistant) mène désormais à `/compte-rendu/:id/rapport?telecharger=1`,
  plus à l'assistant. Le téléchargement automatique de l'assistant devient sans usage (retiré en R5g).
- Le téléchargement, d'où qu'il parte, n'écrit rien dans le compte rendu (ni `termineLe`, ni autre champ).
- `statutEtapes` lisait `b.termine` (champ des lignes de liste, absent du brouillon) : il lit `compteRenduTermine`.
- Critères : liste → fichier téléchargé, l'adresse ne change pas, le compte rendu inchangé (même `modifieLe`) ;
  repli → page « Le rapport », un seul téléchargement ; fiches .zip depuis la page ; tests des fonctions pures
  (session, synthèse, photos, repli, adresses) ; Playwright sur le compte rendu démo.

### R5f — choix d'implémentation (confirmations)

- Existant : `Confirmer` (fenêtre `<dialog>` modale, Échap = Annuler, focus rendu) sert déjà la liste
  (`ConfirmerSuppression`), l'appel (`BlocAppel`) et les notes (`EtapeNotes`, promesse résolue par la fenêtre).
  Restent sept `window.confirm` vivants : administration (import du référentiel, déverrouillage, comptes : désactiver /
  réactiver, nouveau mot de passe ; sessions : retirer un animateur, un stagiaire) et journal des erreurs (suppression).
  Ceux d'`AppelDuJour` (monté par `PhaseVerification` seulement), de `PhaseResultats` et `confirmerNatif` ne servent
  que l'assistant : ils partent avec lui en R5g, dont le critère reprend « `grep window.confirm` vide hors tests ».
- Options : (a) une fenêtre par écran, état écrit à la main à chaque fois ; (b) un crochet `useConfirmation` qui
  généralise le modèle d'`EtapeNotes` : `confirmer({ titre, texte, action, retour })` rend une promesse, la page monte
  `<Confirmer {...fenetre} />`. Choix (b) : chaque appel reste une ligne (`if (!await confirmer(...)) return`).
  `EtapeNotes` garde son code (pas de refonte opportuniste).
- Textes : fonctions pures `utils/textesConfirmation.js` (titre = la question, texte = la conséquence, action = le
  verbe du bouton), testées ; mêmes conséquences que les anciens messages.
- Hors du cadre `.crm` (administration, journal) : les jetons `--crm-*` sont aussi posés sur `.crp-dialogue` et
  `Confirmer` importe `cr.css` (règles toutes portées par des classes du module).
- Fermeture d'un formulaire « En modification » modifié (différée de R5c) : la croix et le bouton de la carte
  demandent « Fermer sans enregistrer ? » ; sans changement (`editionModifiee`), fermeture directe ; les fermetures
  d'office (page retirée, lecture seule) ne demandent rien. Confirmé, le focus va au bouton de la carte.
- Bandeau « Annuler » : aucun ajouté. Les gestes de l'administration agissent tout de suite sur le serveur et leur
  inverse est sur la même ligne (réactiver, rajouter) ; différer l'envoi pour un bandeau retarderait une action
  d'administrateur sans gain. Le seul effacement réversible du module (notes) a déjà le sien.
- Critères : `grep window.confirm` hors tests ne renvoie plus que l'assistant (retiré en R5g) ; tests des textes ;
  Playwright : chaque fenêtre s'ouvre, Annuler n'envoie rien, Échap = Annuler, confirmer agit.

## 6. Impacts

- **Données** : aucune migration. Nouveau drapeau du brouillon `accueil: false` (absent = actif, rétrocompatible).
  « Marquer comme terminé » écrit `termineLe` comme aujourd'hui ; le téléchargement cesse de l'écrire (v115).
- **API / Cerbos** : aucune route ni règle nouvelle ; le lecteur reste en lecture seule (serveur autorité).
- **PowerPoint** : même production (service de rendu inchangé) ; seule nouveauté, l'omission du bloc accueil.
- **Performance** : 38 aperçus réels d'un coup seraient lourds → aperçus rendus quand la carte approche de l'écran
  (`IntersectionObserver`), l'aperçu de secours (`ApercuPage`) avant.
- **Accessibilité** : cibles 44 px (sauf sommaire 38 px, DECISIONS 04/12), focus rendu au bouton après
  « Enregistrer », `aria-current` sur la section visible.
- **Déploiement** : front seul, par lot.

## 7. Risques

| Risque | Parade |
|---|---|
| L'extraction casse l'assistant encore en service | R5a seul, sans changement de comportement ; tests existants + test du corps envoyé au service |
| « Télécharger » ne termine plus : un formateur habitué croit avoir fini | badge « En cours » visible, phrase du pied v115 (« Possible quand les N pages à compléter seront prêtes ») |
| Page très longue (38 cartes) | sommaire collant, aperçus différés, retour en haut |
| Saisie libre (`manuel`) encore portée par l'assistant | décision P2 |

## 8. Points à trancher

- **P1 — Télécharger depuis la liste.** (a) direct, sans quitter la liste (le brouillon, la session et les photos se
  chargent en arrière-plan, roue sur la ligne) ; (b) la liste ouvre la page « Le rapport », qui lance le
  téléchargement une fois (comportement actuel, sans assistant). Recommandation : **(a)**, c'est ce que prévoit
  DECISIONS l.50 ; (b) reste le repli si un chargement échoue.
- **P2 — Saisie libre (compte rendu hors référentiel).** Son étape 1 est encore dans l'assistant. (a) Retirer
  l'assistant pour tout sauf cette étape 1 (pont gardé, retrait complet plus tard) ; (b) faire en R5g la page
  « La formation » en saisie libre et retirer l'assistant entièrement. Recommandation : **(a)** pour livrer
  la tranche 5 sans l'alourdir ; (b) en tranche suivante.

## 9. Décisions

10/12/2026 : option B et découpage R5a–R5g **validés** ; P1 = (a) téléchargement direct depuis la liste,
page « Le rapport » en repli ; P2 = (a) seul le pont de l'étape 1 en saisie libre reste dans l'assistant.

## 10. R5g — choix d'implémentation (11/12/2026)

Décisions du 11/12 (`DECISIONS.md`) : elles remplacent P2 = (a).

- **Plus de saisie libre.** L'assistant est retiré en entier (`PhaseSession`, `PhaseStructure`, `PhaseResultats`,
  `PhaseVerification`, `RepriseStagiaires`, `EditeurObjectifs`, `AppelDuJour`) ; le serveur refuse la création
  d'un compte rendu sans session. Les comptes rendus `manuel-…` existants restent lisibles par leur auteur, en
  consultation seule ; l'administrateur les retrouve (panneau « Comptes rendus non rattachés » de l'Administration) et les rattache à une session
  (action Cerbos `rattacher`, refus motivé si un stagiaire n'est pas inscrit à la session, journalisée).
- **Page « Nouveau compte rendu » supprimée** (`TrainerReportNew`, `ChoixSession`, `CarteCompteRendu`, `Consigne`,
  `FiltresSessions`). Un compte rendu se commence depuis « Tous les comptes rendus », onglet « À rédiger » ;
  l'ancienne adresse et la carte de l'accueil y mènent. Une page dédiée aux sessions viendra plus tard.
- **Télécharger ▾** sur « Le rapport » et icône-menu par ligne de la liste : Rapport PowerPoint · Fiche
  d'évaluation Excel · Les deux (.zip). Le .zip est fait par le serveur : le navigateur joint la fiche Excel
  (base64, `PK`, 5 Mo au plus) au corps du rapport, car lire un gros PowerPoint en mémoire dans le navigateur
  échouait. Le menu est flottant (portail) : `.crm-carte` a un `clip-path` qui le rognerait.
