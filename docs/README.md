# Index documentation — CFAO Academy

Point d'entrée pour la documentation du dépôt. Les fichiers listés ci-dessous sont à la **racine** du repo (migration progressive vers `docs/` possible).

## Démarrage

| Document | Contenu |
|----------|---------|
| [README.md](../README.md) | Quickstart, structure, tests, contribution |
| **[ONBOARDING.md](./ONBOARDING.md)** | **Guide nouveau dev : glossaire, état du projet, premier jour** |
| [BACKEND.md](../BACKEND.md) | Docker Compose, tests backend, patron sécurisé |
| [CONTRIBUTING.md](../CONTRIBUTING.md) | Git, commits MOA, statut hebdo |

## Architecture & plateforme

| Document | Contenu |
|----------|---------|
| [architecture.md](../architecture.md) | Topologie, modules, authN/authZ, déploiement |
| **[DEPLOYMENT.md](./DEPLOYMENT.md)** | **CI/CD, ACR, Azure, limites runners GitHub, Jenkins ou non** |
| [architecture_complement.md](../architecture_complement.md) | Compléments architecture |
| [PLATFORM_APPS.md](../PLATFORM_APPS.md) | Les 16 apps métier |
| [PLATFORM_ROLES.md](../PLATFORM_ROLES.md) | Rôles, scopes, Cerbos |
| [planning.md](../planning.md) | Planning projet (PERT, nœuds A→N) |
| [backlog.md](../backlog.md) | Backlog stories |

## Méthodologie des Rôles & Habilitations

| Document | Contenu |
|----------|---------|
| **[docs/methodologie-roles/README.md](./methodologie-roles/README.md)** | **Cadre méthodologique des rôles, multi-affectation, scopes et typologie** |
| **[docs/methodologie-roles/KEY_INSTRUCTOR.md](./methodologie-roles/KEY_INSTRUCTOR.md)** | **Dossier de référence : Key Instructor (KI / PIC), standards OEM, TWI/Dojo et innovations portail** |

## App 16 · Recueil des besoins *(module détachable, campagne 2027)*

| Document | Contenu |
|----------|---------|
| **[SPEC_RECUEIL_BESOINS_2027.md](./SPEC_RECUEIL_BESOINS_2027.md)** | **Spécification du module : détachabilité, référentiel éclaté par marque, modèle, emailing, jalons** |
| **[PATRON_IMPORT_TABULAIRE.md](./PATRON_IMPORT_TABULAIRE.md)** | **Patron transverse d'import Excel/CSV — story `00-9`** |
| **[AUDIT_ACADEMIX.md](./AUDIT_ACADEMIX.md)** | **Audit de l'existant remplacé : 26 fonctions, 10 failles, correspondance epics** |

## Frontend & UX

| Document | Contenu |
|----------|---------|
| **[rapport-conges-portail-dps-2026.md](./rapport-conges-portail-dps-2026.md)** | **Passation congés — travail portail DPS, MEDACAP, visible en démo** |
| [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md) | Tokens, composants, styles |
| **[PORTAL_COLORIMETRY.md](./PORTAL_COLORIMETRY.md)** | **Statuts portail (pastilles, bordures, PIF) — RAG / LMS / WCAG** |
| [APPRENANT_VIEWS.md](../APPRENANT_VIEWS.md) | Écrans portail apprenant |
| **[MODULE_RAPPORTS_FORMATEUR.md](./MODULE_RAPPORTS_FORMATEUR.md)** | **Rapports post-formation (04-5) : parcours, modèle PowerPoint, service de rendu, tests** |
| [MISE_A_JOUR.md](../cfao-comptes-rendus/MISE_A_JOUR.md) | Mettre à jour le module des comptes rendus en production (images Docker Hub, `CR_VERSION`) : sauvegarde, annonce aux utilisateurs, retour arrière |
| [etude-journal-erreurs.md](./etude-journal-erreurs.md) | Étude : journal des erreurs des comptes rendus consultable par l’équipe technique |
| [etude-loader-roue.md](./etude-loader-roue.md) | Étude : indicateur de chargement « moteur » en boucle (remplace la barre du loader) |
| [etude-polices-rendu.md](./etude-polices-rendu.md) | Étude : polices du PowerPoint, écarts de rendu Docker / Windows et options |
| [etude-photo-individuelle.md](./etude-photo-individuelle.md) | Étude : photo facultative du stagiaire sur sa fiche individuelle |
| [etude-fiche-anneau-jours.md](./etude-fiche-anneau-jours.md) | Étude : anneau seul et position de l’objet sur la fiche individuelle, jours ouvrés |
| [etude-refonte-ux-comptes-rendus.md](./etude-refonte-ux-comptes-rendus.md) | Étude : refonte UX/UI du module des comptes rendus (navigation, liste à statuts, rédaction, sections vides) |
| [etude-cr-tranches-1-3.md](./etude-cr-tranches-1-3.md) | Étude : implémentation du module /cr, tranches 1 à 3 (liste, page du compte rendu et étapes 1–2, journées) |
| [etude-note-manquante-progression.md](./etude-note-manquante-progression.md) | Étude : note de sortie manquante (évaluation incomplète) et progression en écart sur le barème (D7, D8) |
| [etude-thematiques.md](./etude-thematiques.md) | Étude : 4 à 5 thématiques par jour, rappel sans blocage (D6) |
| [etude-fiches-en-lot.md](./etude-fiches-en-lot.md) | Étude : fiches individuelles PowerPoint par stagiaire, en .zip (D9) |
| [etude-parcours-5-etapes.md](./etude-parcours-5-etapes.md) | Étude : parcours du compte rendu en cinq étapes, un écran par étape (D5) |
| [etude-appel-dans-journees.md](./etude-appel-dans-journees.md) | Étude : l’appel intégré à l’étape « Journées » du compte rendu (D16) |
| [etude-recette-r4-presence-photos.md](./etude-recette-r4-presence-photos.md) | Étude : recette R4, bloc « Présence » et photos obligatoires (07/12) |
| [etude-cr-tranche-5-rapport.md](./etude-cr-tranche-5-rapport.md) | Étude : tranche 5 du module /cr, étape 5 « Le rapport » en page dédiée (référence : maquettes v115 Rapport et RapportEdition), retrait de l'assistant |
| [etude-cr-accueil.md](./etude-cr-accueil.md) | Étude : retour de l'accueil du module /cr (placement, sections, compteurs, adresses) |
| [etude-cr-chargements.md](./etude-cr-chargements.md) | Étude : chargements du module /cr (mesures, causes, lots C1 à C4) |
| [etude-recette-r4b-evaluations.md](./etude-recette-r4b-evaluations.md) | Étude : recette R4b, étape 4 · Évaluations sur le modèle de la carte « Présence » (référence : maquettes v115 Notes et Avis) |
| [etude-referentiel-formations.md](./etude-referentiel-formations.md) | Étude : référentiel des formations, profils, édition partagée, import Excel et reprise des comptes rendus |
| [etude-evaluations-l0.md](./etude-evaluations-l0.md) | Étude : corrections des évaluations (lot L0) — saisie décimale, notes hors barème, seuil réglable |
| [etude-theme-portail-cr.md](./etude-theme-portail-cr.md) | Étude : thème et navigation du portail repris dans le module des comptes rendus (D12) |
| [etude-admin-cr.md](./etude-admin-cr.md) | Étude : écrans d'administration du module des comptes rendus (D3, D4) |
| [etude-reprise-anciens-cr.md](./etude-reprise-anciens-cr.md) | Étude : reprise des anciens comptes rendus dans le référentiel (D10) |
| [etude-petites-corrections.md](./etude-petites-corrections.md) | Étude : petites corrections du 2/12 (D11) |
| [audit-comptes-rendus-2026-11.md](./audit-comptes-rendus-2026-11.md) | État des lieux des comptes rendus face au plan d’amélioration du 03/11/2026 |
| [PORTAL_PROFILES.md](../PORTAL_PROFILES.md) | Profils & données mock portail |

## Gouvernance dépôt

| Document | Contenu |
|----------|---------|
| [SECURITY.md](../SECURITY.md) | Divulgation vulnérabilités |
| [CHANGELOG.md](../CHANGELOG.md) | Historique des versions |
| **[RELEASE.md](./RELEASE.md)** | **Publication SemVer + GitHub Release automatique** |
| [LICENSE](../LICENSE) | Licence propriétaire interne |
| [.github/CODEOWNERS](../.github/CODEOWNERS) | Ownership par zone (à configurer) |

## Règles Cursor (équipe build)

Le contexte IDE pour l'app vitrine est dans [`.cursor/rules/cfaoacademy-project.mdc`](../.cursor/rules/cfaoacademy-project.mdc) : routes, données, pièges CSS connus.

## Conventions de nommage docs

- **MAJUSCULES** : référentiels stables (`PLATFORM_*.md`, `BACKEND.md`).
- **minuscules** : docs évolutives (`architecture.md`, `backlog.md`).
- Nouvelle ADR (décision d'architecture) : `docs/adr/NNNN-titre-court.md` (dossier à créer au besoin).
  - [0001 — Service de rendu des rapports formateur](./adr/0001-service-rapports-formateur.md)
  - [0002 — Module des comptes rendus détachable](./adr/0002-module-comptes-rendus-detachable.md)

## Gouvernance GitHub (checklist admin)

À configurer sur l'organisation / repo `main` :

1. Vérifier que l'équipe `@cfao-academy/academy` existe et a accès au dépôt ([CODEOWNERS](../.github/CODEOWNERS)).
2. Branch protection : PR obligatoire, 1+ review, **Require review from Code Owners**, CI required.
3. Activer Dependabot alerts + secret scanning + push protection.
4. Créer les labels : `bug`, `enhancement`, `security`, `needs-triage`, `dependencies`, `frontend`, `backend`, `infra`, `ci`.
