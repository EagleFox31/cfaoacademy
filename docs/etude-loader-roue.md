# Étude : indicateur de chargement « engrenages » (remplacement de la barre)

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
| D. Clé plate qui serre un écrou | Évoque le technicien | Mouvement de va-et-vient : se lit mal comme « chargement » |

## Choix : option E (après essai de C)
La roue (C) a été essayée puis écartée par le commanditaire : pas assez réaliste. Retenu : deux pignons en prise,
grand pignon blanc (9 dents, 3 s/tour, sens horaire) et petit pignon rouge CFAO (6 dents, 2 s/tour, sens inverse).
Même vitesse de dents (3 dents/s) : l'engrènement reste juste en boucle.
- **Pas de texte** sous l'animation : les messages (« Connexion sécurisée… ») laissaient croire à un traitement
  serveur ; l'écran n'est qu'une courte distraction. L'état reste annoncé aux lecteurs d'écran (`role="status"` + libellé).
- Mouvement réduit : rien ne tourne ; seul le pignon rouge respire en opacité (aucun éclair).
- SVG en ligne calculé une fois au chargement du module, sans ressource réseau ni dépendance.

## Impacts
Front seul (1 composant, 1 bloc CSS). Aucune donnée, sécurité, i18n (textes inchangés) ni déploiement particulier.

## Risques
Lisibilité à petite taille → engrenages de 112 px, dents courtes et larges, contour plein. Écrans très anciens : animation CSS standard, sans risque.
