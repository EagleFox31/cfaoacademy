# Étude : retour de l'accueil du module /cr

Demande du 10/12/2026 : rétablir l'accueil du module (sections « priorités », « comptes rendus »,
« sessions de formation du formateur »), aligné sur les autres pages CFAO Academy (animations au
défilement, pastilles de section). Rouvre la décision v6 du 02/12 (DECISIONS l.19, point 2) et le
choix T1 de l'étude des tranches 1-3 (`b5e55b2`).

## Existant
- Ancien accueil : `git show b5e55b2^:cfao-comptes-rendus/web/src/pages/Accueil.jsx` (338 lignes),
  briques du portail : `Nav` (pastilles + suivi du défilement), `PortalStickyBar`, `PortalHeader`,
  `PortalReveal`, `PortalStaggerGrid`, `PvCard`, `Footer`, `usePortalBackground`, `useSiteEffects`.
- Supprimés depuis et à reprendre tels quels : `hooks/useNavScrollSpy.js`, `utils/portalScroll.js`,
  `components/portail/NavIcones.jsx`, partie « pastilles » de `Nav.jsx` et de `styles/portail/index.css`,
  `sessionEnCours` / `sessionsAVenir` de `utils/planningFormateur.js`. Les autres briques sont encore là.
- La liste « Tous les comptes rendus » occupe `/` ; une quinzaine de liens internes et le fil d'Ariane
  de toutes les pages visent `/`.

## Options de placement
| Option | Pour | Contre |
|---|---|---|
| **A. Accueil à `/`, liste à `/comptes-rendus`** | Même entrée que le portail ; pastilles et ancres comme avant | Liens internes à déplacer ; anciens favoris `/?onglet=…` à rediriger |
| B. Liste à `/`, accueil à `/accueil` | Aucun lien à changer | Accueil secondaire, peu vu |
| C. Accueil au-dessus de la liste | Pas de nouvelle adresse | Page très longue, deux gabarits sur une page |

**Choix (validé le 10/12) : A**, en s'alignant sur les pages CFAO Academy.

## Contenu de l'accueil
1. **À faire maintenant** (`#priorites`) : comptes rendus à rédiger (rédacteurs), sessions à venir,
   journal des erreurs (superadmin). Une carte à 0 disparaît.
2. **Comptes rendus** (`#comptes-rendus`) : Nouveau compte rendu (rédacteurs), En cours, Terminés.
   Chaque carte ouvre l'onglet correspondant de la liste.
3. **Vos prochaines sessions de formation** (`#sessions-a-venir`) : une carte par session en cours ou à
   venir ; elle ouvre l'appel du jour (redirection vers la page du jour du compte rendu).

**Compteurs** : ceux des onglets de la liste (`lignesComptesRendus` + `compteurs`, D17), jamais un
autre calcul : l'accueil et la liste affichent toujours les mêmes nombres (validé le 10/12).

## Adresses
- `/` = accueil ; `/comptes-rendus` = liste (constante `LISTE` dans `utils/adressesModule.js`).
- `/?onglet=…` (ou tout filtre de liste dans l'adresse) → `/comptes-rendus?…` (anciens favoris).
- Anciennes adresses `/portail/compte-rendu/*` → onglets de `/comptes-rendus` ; `/portail/compte-rendu` → `/`.
- Fil d'Ariane inchangé (premier niveau « Tous les comptes rendus » → la liste) ; l'accueil n'a pas de
  fil (DECISIONS l.18) ; le logo de la barre ramène à l'accueil.

## Impacts / risques
- Aucune donnée ni API nouvelle ; même chargement que la liste (sessions + brouillons synchronisés).
- Risque : liens internes oubliés vers `/` → tests de routes et recherche systématique de `'/'`.
- Accessibilité : pastilles avec `aria-current`, cartes cliquables au clavier (comportement `PvCard` existant).

## Vérification
vitest (compteurs, redirections, rendu de l'accueil), build, Playwright 1200/390 sur la recette.
