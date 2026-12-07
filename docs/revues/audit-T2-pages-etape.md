# Audit T2 — pages d'étape 1 et 2 (01139e5..300b2ef)

Verdict : conforme avec réserves, aucun bloquant. Lecture seule de `/compte-rendu/:id` et format `objectifs` respectés.

| Id | Gravité | Lieu | Problème | Correction |
|---|---|---|---|---|
| T2-01 | important | `pages/EtapeObjectifs.jsx`, `pages/EtapeFormation.jsx` | Étape indisponible ouverte par URL : page modifiable alors que badge et carte disent « Pas encore disponible ». | Si `!etape.disponible` : rediriger vers l'étape à reprendre (ou lecture seule + message) ; test de rendu. |
| T2-02 | important | mêmes pages (bloc squelette) | `erreurOuverture` : squelette infini (`aria-busy`, « Chargement… »). | Reprendre le bloc `if (erreurOuverture)` de `CompteRendu.jsx:102` (`EtatErreur`, lien retour) ; test. |
| T2-03 | important | « Étape suivante » (`EtapeObjectifs.jsx:~300`, `EtapeFormation.jsx:~263`) | `href` sans le `basename` (`/cr/` en prod) ; `preventDefault` même avec Ctrl/Cmd/Maj/clic milieu. | `href` via `adresse()` (`lib/adresse`) ou `useHref` ; ne rien intercepter si touche de modification ou `button !== 0`. |
| T2-04 | important | `EtapeFormation.jsx:~184`, `EtapeObjectifs.jsx:~177` | Avancement partiel (« 3 portraits sur 10 ») neutre au lieu d'orange ; « 1 objectif » en couleur « Terminé » (compteur ≠ statut). | Portraits : `en_cours` si `0 < poses < total` ; objectifs : statut issu de `etapes[1]` ou badge neutre de comptage. |
| T2-05 | important | `utils/etapeObjectifs.js` `objectifsInitiaux` + `EtapeObjectifs.jsx:~72` | Appel sans `page` : le rapport se rabat aussi sur `page.blocs[0].texte` ; texte ancien perdu à la 1re saisie. | Même repli que le rapport (bloc de la page « objectifs ») ou documenter que le cas n'existe pas ; test. |
| T2-06 | mineur | `styles/cr.css` `.cro-lien` | « Rétablir » : cible ~20 px (décision 44 px). | `::before` élargi, modèle `.cro-ib`. |
| T2-07 | mineur | `cr.css` `.cre-pastille--en-cours` | Distinction par teinte seule, #e67e00 = 2,86:1 (< 3:1). | Indice non chromatique (point intérieur, bordure plus épaisse). |
| T2-08 | mineur | « Enregistré à » (`role="status"`) | Annonce à chaque enregistrement différé. | N'annoncer que le 1er enregistrement ou les échecs. |
| T2-09 | mineur | `EtapeObjectifs.jsx:52-53` | Saisie libre : id brut « manuel » dans fil et titre. | `b.manuel ? 'Saisie libre' : id` (comme `CompteRendu.jsx:60`). |
| T2-10 | mineur | `EtapeObjectifs.jsx` `ajouterPhotos` | Aperçus écartés par `.slice(0, MAX_PHOTOS)` jamais révoqués. | Révoquer les écartés. |
| T2-11 | mineur | effet de recalage | Ne dépend que de `b.objectifs` (brouillon ancien : `textes` ignoré). | Dépendre de la signature de `source`. |
| T2-12 | mineur | `fieldset` marquage (EtapeObjectifs), idem EtapeFormation | Sans `legend`. | `<legend className="crm-vh">` ou `div`. |
| T2-13 | mineur | commentaires `eslint-disable` | Règle non vérifiée (pas d'ESLint). | Retirer les commentaires (ESLint = hors plan). |
| T2-14 | mineur | tests | Manquent : T2-01, T2-02, T2-03, suivante en lecture seule sans `setPhase`, recalage, repli ancien brouillon. | Fonctions pures + rendus `renderToStaticMarkup`. |

Non vérifié par l'audit : StrictMode/glisser-déposer au navigateur, maquette v115, « Étape suivante » à l'étape 1 sans fiche remplie vs règle de l'assistant.

## Passe 1 de correction (convergence) — statuts

| Id | Statut | Correction |
|---|---|---|
| T2-01 | corrigé | Étape 2 indisponible : `<Navigate replace>` vers `etapeAReprendre`. Étape 1 : toujours disponible (`limiteDe` ≥ 0), pas de renvoi. Test. |
| T2-02 | corrigé | Composant `components/cr/ErreurOuverture.jsx`, partagé par `CompteRendu`, `EtapeFormation`, `EtapeObjectifs`. Tests. |
| T2-03 | corrigé | « Étape suivante » = `<Link to state>` (préfixe `/cr/` géré par le routeur) ; `clicSimple` (`utils/adressesModule`) : rien d'intercepté avec touche de modification ou autre bouton ; en consultation, le lien seul. Tests. |
| T2-04 | corrigé | Portraits : `a_rediger` / `en_cours` / `termine` ; compteur d'objectifs toujours neutre. Tests. |
| T2-05 | corrigé | Le repli `page.blocs[0].texte` valait `b.textes.objectifs` (`composerPages`) : paramètre `page` retiré de `objectifsInitiaux` et de ses 2 appels. Test du repli ancien brouillon. |
| T2-06 | corrigé | `.cro-lien::before` (inset -12/-10 px). |
| T2-07 | corrigé | `.cre-pastille--en-cours` : anneau 4 px (`box-shadow` inset) en plus de la teinte. |
| T2-08 | corrigé | Ligne visible sans `role="status"` ; région cachée au texte fixe, annoncée une seule fois. Test. |
| T2-09 | corrigé | `b.manuel ? 'Saisie libre' : id` dans les deux pages. Test. |
| T2-10 | corrigé | `fusionPhotos` (pure) : écartées révoquées dans la mise à jour (révocation idempotente). Tests. |
| T2-11 | corrigé | Effet de recalage dépendant de la signature de `source` (couvre `textes`). |
| T2-12 | corrigé | Fieldsets du type et du marquage nommés (`aria-labelledby`/`describedby`) ; `role="radiogroup"` en double retiré. Tests. |
| T2-13 | corrigé (T2) / différé (reste) | Retirés des 2 pages T2. 7 autres dans du code antérieur (PhaseSession, PhaseVerification, RepriseStagiaires, useAjustementEcran, useSessionsFormateur, photosService) : différé, ESLint hors plan (PASSATION). |
| T2-14 | corrigé sauf recalage | Tests ajoutés (T2-01…04, 08, 09, 10, 12, repli). Recalage : effet non exécuté sans jsdom (piège connu) → différé, vérifié au navigateur. |

## Contre-revue (passe 2) — verdict : non conforme (N1 bloquant), puis corrigé

| Id | Gravité | Statut | Correction |
|---|---|---|---|
| T2-14 | — | complété | Lecture seule sans `setPhase` : non testable sans événements (pas de jsdom) ; couvert au navigateur (`cr.py` : aucune écriture en consultation). Groupe nommé du type : test `aria-labelledby="cre-type"`. |
| N1 | bloquant | corrigé | Brouillon neuf sans contenu : `enregistrer` n'écrit rien, l'étape 2 renvoyait à l'étape 1. Les pages calculent les statuts sur `avecEtape(b, étape atteinte)` ; « Étape suivante » porte `state.atteinte` (ignoré en consultation), repris par `setPhase` et enregistré à la 1re saisie. `aDuContenu` inchangé (une session choisie seule ne devient pas un brouillon). Tests + navigateur (`n1.py`). |
| N2 | mineur | corrigé | En consultation, « Étape suivante » seulement si l'étape suivante est disponible. Test. |
| N3 | mineur | corrigé | `AnnonceEnregistrement` : annonce au 1er enregistrement qui suit une saisie de la page ; les échecs passent par `AlertesCompteRendu` (`role="alert"`). Tests. |
| N4 | mineur | corrigé | Texte de l'annonce dans `components/cr/AnnonceEnregistrement.jsx`. |

Plafond de deux passes atteint : N1 corrigé avec preuve (tests + navigateur), sans nouvelle passe de revue.
