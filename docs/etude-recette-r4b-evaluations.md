# Étude : recette R4b — étape 4 · Évaluations

Source : retour de l'utilisateur du 07/12/2026 après le lot R4 (PASSATION, plan R4, point 5).
**Référence visuelle : maquettes haute fidélité v115** (validées définitivement le 04/12, DECISIONS l.47),
écrans `Notes.dc.html` et `Avis.dc.html` (maquette publiée, lien hors dépôt). Aucune nouvelle maquette.

## Ce que dit la v115
- L'étape 4 « Les évaluations » a **deux sous-pages**, comme les journées de l'étape 3 : la carte de contexte
  (à droite) les liste avec leur avancement (« Les notes des tests · 14 sur 21 », « L'avis des stagiaires · 2 sur 21 »).
- **Les notes des tests** : fil « Tous les comptes rendus › FOR-A12 › Les notes des tests », en-tête « Étape 4 sur 5 ·
  Les notes des tests » + état + « enregistré » ; bloc « Les notes » (consigne, seuil de réussite, menu Excel :
  importer / télécharger / modèle vide) ; barème points/% ; tableau Entrée / Sortie théorie / Pratique / Progrès /
  Note finale, lien « Fiche page 37 du rapport » par stagiaire, ligne « Moyenne du groupe » ; pied « Revenir à
  FOR-A12 » · « L'avis des stagiaires › ».
- **L'avis des stagiaires** : un questionnaire par stagiaire (« Questionnaire de …, n/21 », navigation ‹ ›),
  compteur « questionnaires saisis », blocs « Sur la formation » (7 critères) et « Sur l'accueil » (6 critères,
  désactivable), mentions Très satisfaisant → Insatisfaisant, taux de satisfaction par bloc ; pied « Revenir à
  FOR-A12 » · « Stagiaire suivant › ».

## Existant
- Ces deux pages ne sont pas encore construites : `/compte-rendu/:id?etape=4` passe par le pont vers l'ancien
  assistant (`TrainerReportNew` → `PhaseResultats.jsx`, deux volets accordéon, grille critères × stagiaires).
- Le plan les prévoit en tranche 4 (`etude-cr-tranches-1-3.md` §5) ; les étapes 1–3 sont faites sur la v115.
- À réutiliser : `CadreModule`, `CarteContexte` (sous-groupes, comme `SommaireJournees`), `BadgeStatut`, pied
  `.cre-pied` d'`EtapeJour` ; logique existante `baremeCfao`, `satisfactionCfao`, import/export Excel, certification.
- Données : le brouillon actuel (notes, `satisfaction`), enregistrement automatique ; aucune API nouvelle.

## Ce que le retour du 07/12 ajoute à la v115 (modèle : carte Présence du lot R4)
À confirmer point par point, car la v115 ne les montre pas :
1. Les blocs de saisie (« Les notes » ; « Sur la formation » / « Sur l'accueil ») prennent l'**en-tête de la
   Présence** : titre + badge d'état (`BadgeStatut`), actions à droite en boutons `.cra-act` avec icône.
2. **Synthèse en chiffres** (`.cra-synthese`) quand la saisie est complète : Notes → saisies n/N, moyenne du groupe,
   validés au seuil ; Avis → questionnaires saisis n/N, satisfaction formation, satisfaction accueil. Pastilles comme
   la Présence (vert / orange / gris). Chiffres du groupe seulement, aucun classement.
3. **Voir / Modifier** : complet, le bloc se replie sur sa synthèse ; « Voir » montre les notes sans saisie,
   « Modifier » rouvre la saisie v115.
4. **Pied compact** `.cra-pied` (une ligne) sous chaque bloc.

## Choix (décidés ici)
- Enregistrement automatique conservé : pas de bouton « Enregistrer » ni de motif (pas d'audit sur ces données,
  contrairement à l'appel).
- Variante certification (notes des modules, e-learning) : même page Notes, tableau de `SaisieCertification`.
- Le pont `?etape=4` mène à la page Notes ; l'étape 5 reste dans l'assistant jusqu'à la tranche 5.

## Impacts / risques
- Données, API, Cerbos : inchangés. Routes `/compte-rendu/:id/notes` et `/compte-rendu/:id/avis`.
- Taille > 300 lignes (deux pages, extraction des éditeurs) : auditeur avant commit ; parcours Playwright
  1220/720/390 px sur données fictives ; tests de rendu (vide, partiel, complet replié, Voir, lecture seule, certification).

## Décision (10/12/2026)
L'utilisateur retient la recommandation : les 4 ajouts ci-dessus, appliqués aux pages v115 Notes et Avis.
Précisions décidées ici :
- **Avis** : un bloc « Les questionnaires » (en-tête Présence, badge « n sur N ») contient la navigation entre
  stagiaires et les deux questionnaires du stagiaire affiché ; tous complets, il se replie sur sa synthèse
  (questionnaires, satisfaction formation, satisfaction accueil) avec « Voir » / « Modifier ».
- **Reportés à la tranche 5 (rapport)** : l'interrupteur « Sur l'accueil » (il retire la page du rapport : il
  faut d'abord que le rapport sache l'omettre) et le lien « Fiche page N du rapport » (numéro connu au rapport).
- L'import / export Excel de l'assistant est extrait dans un hook partagé (`useClasseursEvaluation`), sans
  changement de comportement ; l'assistant garde son écran tant que la tranche 5 n'est pas faite.

