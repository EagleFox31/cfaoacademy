# Étude : indicateur de chargement « roue » (remplacement de la barre)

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
| Nielsen (0,1 s / 1 s / 10 s) | Au-delà d'1 s, un retour visuel est nécessaire ; au-delà de 10 s, il faut un texte → on garde les messages. |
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
| D. Clé plate qui serre un écrou | Évoque le technicien | Mouvement de va-et-vient : se lit mal comme « chargement » |

## Choix : option C
Un pneu (anneau sombre), une jante à 5 branches blanche qui tourne (1,2 s/tour, linéaire), un étrier de frein rouge
CFAO **fixe** (référence directe à l'atelier et à la formation des techniciens), et sur le pneu un arc blanc
indéterminé façon Material (s'allonge et se rétracte en tournant, 1,6 s). Les messages sous la roue sont conservés.
- Mouvement réduit : rien ne tourne ; seul l'arc pulse doucement en opacité (aucun éclair).
- SVG en ligne, sans ressource réseau ; aucune dépendance ajoutée.

## Impacts
Front seul (1 composant, 1 bloc CSS). Aucune donnée, sécurité, i18n (textes inchangés) ni déploiement particulier.

## Risques
Lisibilité à petite taille → roue de 80 px, pneu sombre opaque, traits ≥ 3 px. Écrans très anciens : animation CSS standard, sans risque.
