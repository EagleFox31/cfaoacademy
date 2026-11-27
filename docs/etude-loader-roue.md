# Étude : indicateur de chargement « moteur » (remplacement de la barre)

## Besoin
La barre de progression sous le logo ne convient pas : elle se remplit une seule fois (0,85 s) alors que l'attente
peut durer plus longtemps, et elle n'évoque ni l'automobile ni la formation des techniciens. Il faut un indicateur
**simple**, **en boucle**, reconnaissable, aligné sur les pratiques reconnues.

## Existant
- `frontend/src/components/PortalLoader.jsx` : écran plein (fond photo + voile navy, logo, mot-symbole « Academy. »,
  barre `.portal-loader-bar`, messages tournants). Utilisé par `RouteMotion.jsx` (chaque changement de route,
  ~850 ms + 450 ms de fondu), `Portal.jsx`, `AuthCallback.jsx`, `MedacapLaunch.jsx`, `DpsTechnicianPifDetail.jsx`.
- Styles : `frontend/src/styles/portal.css` (bloc « Loader d'entrée portail ») ; jetons `--red`, `--navy`.
- Accessibilité déjà en place : `role="status"`, `aria-live="polite"`, `aria-label`, `prefers-reduced-motion`.

## Références (normes et pratiques)
| Source | Règle retenue |
|---|---|
| Material Design 3 — *Progress indicators* | Durée inconnue → indicateur **indéterminé** en boucle (pas de barre qui « finit ») ; mouvement continu, une seule couleur d'accent. |
| Apple HIG — *Progress indicators* | Indicateur d'activité tournant quand la durée est inconnue ; ne jamais le figer. |
| Nielsen (0,1 s / 1 s / 10 s) | Au-delà d'1 s, un retour visuel est nécessaire ; un texte ne devient utile qu'au-delà de 10 s → ici l'attente reste courte, pas de texte visible. |
| WCAG 2.2 — 2.3.1 / 2.3.3 | Aucun clignotement (> 3 éclairs/s) ; animation désactivable via `prefers-reduced-motion`. |
| WCAG 2.2 — 4.1.3 Messages d'état | `role="status"` + libellé : l'état « chargement » est annoncé sans prendre le focus. |
| WCAG 2.2 — 1.4.11 Contraste non textuel | Éléments graphiques ≥ 3:1 sur le fond (blanc et rouge sur voile navy : OK). |
| Performance (web.dev) | Animer seulement `transform` / `opacity` / `stroke-dashoffset` d'un SVG léger ; pas de GIF ni de Lottie. |

## Options
| Option | Pour | Contre |
|---|---|---|
| A. Arc tournant générique (type Google) | Standard, immédiatement compris | Aucun lien avec l'automobile ni CFAO |
| B. Compte-tours dont l'aiguille monte et redescend | Très « auto » | Ressemble à une jauge (on attend une valeur) ; boucle moins lisible |
| **C. Roue : jante qui tourne + étrier rouge fixe + arc indéterminé sur le pneu** | Forme circulaire standard (A) **et** objet de l'atelier ; l'étrier fixe rend la rotation lisible ; rouge CFAO en accent | Dessin un peu plus fin à soigner (SVG 72 px) |
| **E. Deux pignons en prise (grand blanc, petit rouge CFAO)** | Mécanique d'atelier, lisible même petit ; boucle parfaite ; deux couleurs de marque | Les dents doivent rester en prise (rapport des vitesses = rapport des dents) |
| **F. Moteur miniature : piston + bielle + manivelle entraînés par 3 pignons** | Système complet et vivant (chaque pièce entraîne la suivante) ; très « atelier » ; flash de combustion à chaque tour | Animation en JS (une boucle `requestAnimationFrame`) pour que bielle et piston suivent exactement la manivelle |
| D. Clé plate qui serre un écrou | Évoque le technicien | Mouvement de va-et-vient : se lit mal comme « chargement » |

## Choix : option F (après essais de C puis E)
La roue (C) n'était pas assez réaliste ; les deux pignons (E) jugés trop simples. Retenu : **moteur miniature**.
- Pignon moteur blanc (8 dents) portant la manivelle → bielle → piston dans son cylindre (culasse + bougie) ;
  il entraîne un pignon rouge CFAO (6 dents) puis un pignon gris (7 dents). Un seul angle pilote tout :
  dents toujours en prise (phases calculées), cinématique bielle-manivelle exacte.
- **Disposition à plat** (type « boxer ») : cylindre horizontal à gauche, pignons en ligne à droite. Une première
  version verticale (148 × 137 px) déséquilibrait l'écran sous le bandeau logo + « Academy. » (234 × 60 px, large et bas).
  Retenu : deux bandes larges et basses sur le même axe, moteur à l'échelle du logo ou en dessous
  (160 × 50 px, grand pignon ≈ 44 px pour un logo de 60 px) : hiérarchie marque d'abord, animation ensuite ; mesuré au navigateur, centres alignés au pixel ; écart marque–moteur 18 px (14 px sur mobile) pour qu'ils se lisent comme un seul bloc.
- Un tour en 1,2 s avec **mise en régime progressive** (0,3 s) : le moteur « démarre », puis tourne rond.
- Combustion : lueur ambre → rouge juste après le point mort haut, montée/retombée douces (< 1 éclair/s,
  petite surface : sous les seuils WCAG 2.3.1).
- **Pas de texte** sous l'animation : simple distraction ; l'état reste annoncé (`role="status"` + libellé).
- Mouvement réduit : la boucle JS ne démarre pas (pose fixe, piston à mi-course) ; seul le pignon rouge respire.
- Coût : ~10 attributs SVG mis à jour par image, aucun reflow de page, aucune ressource réseau ni dépendance.

## Audit de l'écran complet (UI / UX / CX)
| Critère (référence) | Constat | Action |
|---|---|---|
| Indicateur indéterminé en boucle (Material 3, Apple HIG) | Barre « qui finit » remplacée par une boucle | ✔ fait |
| Pas de faux message système (Nielsen #1 visibilité de l'état, honnêteté) | Les messages laissaient croire à un traitement serveur | ✔ retirés, état vocalisé seulement |
| 2.3.3 Animation from interactions (WCAG 2.2) | Le zoom lent de la photo de fond restait actif en mouvement réduit | ✔ coupé (`animation`/`transform: none`) |
| 1.4.11 Contraste non textuel | Voile uniforme 60 % : contraste variable selon la photo | ✔ voile + vignette (55 % centre → 88 % bords) |
| 2.3.1 Trois éclairs | Combustion douce, 1 fois / 1,2 s, petite zone | ✔ conforme |
| 4.1.3 Messages d'état | `role="status"`, `aria-live="polite"`, libellé ; SVG et logo décoratifs masqués | ✔ conforme |
| Responsive / petits écrans (Material, HIG tailles) | Taille fixe ; `6vh` de décalage pouvait déborder en paysage bas | ✔ `clamp()` sur le moteur, logo/mot-symbole réduits < 480 px, décalage plafonné à 40 px |
| Performance (web.dev, RAIL : 60 i/s) | SVG en ligne, une seule boucle rAF arrêtée au démontage | ✔ conforme |
| Durée d'affichage (Nielsen 0,1/1/10 s ; Material : pas de loader pour < 1 s) | Affiché à l'entrée du portail (~0,85 s + fondu), pas sur les clics internes | ◐ acceptable (écran de marque) ; à revoir si l'entrée devient instantanée |
| Fondu de sortie (Material : sorties 150–300 ms) | 420–450 ms | ◐ un peu long, laissé tel quel (synchronisé avec `RouteMotion`) |
| Focus clavier derrière l'écran (2.4.3, 2.4.11) | La page dessous reste tabulable pendant ~1,3 s | ◐ risque faible ; `inert` sur le contenu possible plus tard |

## Impacts
Front seul (1 composant, 1 bloc CSS ; voile du fond). Aucune donnée, sécurité, i18n (textes inchangés) ni déploiement particulier.

## Risques
Lisibilité à petite taille → moteur de 136 à 160 px de large, dents courtes et larges, bielle cernée de navy sur le pignon blanc. Écrans très anciens : animation CSS standard, sans risque.
