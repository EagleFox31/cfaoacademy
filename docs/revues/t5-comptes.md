# Revue de sécurité — comptes du module (T5, D4)

Revue de la tranche T5 (administration des comptes par le superadmin) avant commit : API
`comptes_rendus/comptes_admin.py`, `core/auth/comptes.py`, `core/auth/identity.py`, `core/auth/locale.py`,
commandes `compte_technique`, `activer_compte` ; politique Cerbos `compte_local` ; écran
`web/src/components/administration/ComptesLocaux.jsx`.
Statuts : `corrigé`, `différé` (raison et emplacement), `rejeté` (raison).

## Passe 1

| N° | Emplacement | Classe d'erreur | Correction | Statut |
|----|-------------|-----------------|------------|--------|
| C1 | `core/auth/identity.py` (`_fusion`) | Retouche qui survit à sa source | Chaque ligne de la base porte son `origine` : `ecran` (profil complet), `fichier` (rôles et nom seulement). Un compte retiré de `PROFILS_LOCAUX` disparaît même s'il a été retouché ; une ligne sans origine ne donne aucun profil. | corrigé |
| C2 | `comptes_admin.py` (`_deja_pris`) | Id réattribué qui hérite des droits et des données | Un nouvel identifiant est refusé s'il a déjà servi : identifiants et ids du fichier et de la base, auteurs et cibles des traces, champs d'id des données (13 champs, `__iexact`), ids réservés (`equipe.technique`, `CR_COMPTE_TECHNIQUE`). Contrôle relu dans la transaction. | corrigé |
| C3 | `comptes_admin.py` (`patch`) | Dernier superadmin retiré par deux requêtes simultanées | Contrôle « dernier superadmin actif » relu dans la transaction `BEGIN IMMEDIATE` ; secours `manage.py activer_compte <identifiant>` (tracé « commande »). | corrigé |
| C4 | `core/auth/comptes.py` (`creer`, `appliquer`, `changer_mot_de_passe`) | Écriture sans sa trace | Écriture et trace dans une même transaction, tout ou rien ; mise à niveau du schéma sous verrou. | corrigé |
| C5 | `comptes_admin.py` (`patch`) | Données effacées par l'écran | Les rôles que l'écran ne connaît pas restent au compte ; affichés à part (`autresRoles`). | corrigé |
| C6 | `comptes_admin.py` (réponses avec mot de passe) | Secret mis en cache | `Cache-Control: no-store` sur la création et le nouveau mot de passe. | corrigé |
| C7 | `cerbos/.../compte_local.yaml` | Action joker | Actions limitées à `read`, `create`, `update` ; test : `delete` refusé au superadmin. | corrigé |
| C8 | `core/auth/locale.py` (`authenticate`) | Profil résolu deux fois par requête | `profil_par_id` une seule fois, réutilisé. | corrigé |
| C9 | `management/commands/compte_technique.py` | Id réservé déjà porté | La commande refuse si `equipe.technique` est déjà l'id d'un autre compte. | corrigé |
| C10 | Docstrings `comptes.py`, `identity.py`, `locale.py`, `comptes_admin.py` | Documentation périmée | Réécrites : origine, transactions, absence de suppression. | corrigé |
| C11 | `ComptesLocaux.jsx` (`MotDePasseUnique`) | Annonce d'accessibilité inadaptée | `role="alert"` retiré ; le nouveau mot de passe est annoncé par la zone `status`. | corrigé |
| C12 | `ComptesLocaux.jsx` (colonne Rôles) | État sans affichage | Les rôles hors écran sont affichés et signalés « conservés » en édition. | corrigé |

Preuves : `test_comptes_admin.py` (52 tests, dont 14 de cette revue), suite API 703 verts (3 échecs
préexistants liés à Python 3.14), vitest 340 verts, build vert. Tests Cerbos : en CI (CLI absente du poste).

## Passe 2 (contre-revue ciblée)

Verdict : conforme avec réserves. C1 à C12 sont clos ; la contre-revue a relevé dix écarts dans le
diff de la passe 1, traités ci-dessous. Plafond de deux passes atteint : pas de troisième passe.

| N° | Emplacement | Classe d'erreur | Correction | Statut |
|----|-------------|-----------------|------------|--------|
| N1 | `comptes_admin.py` (`patch`) | Écriture fondée sur une lecture périmée | Le contrôle relu dans la transaction refuse (409, « rechargez la page ») si le profil ou l'état du compte a changé depuis la lecture : une modification simultanée n'est plus effacée. | corrigé |
| N2 | `identity.py` (`_fusion`), `comptes_admin.py` (`patch`) | Retouche qui survit à sa source (suite de C1) | Une retouche porte `base`, l'empreinte de la ligne du fichier qu'elle retouche ; elle ne vaut que tant que cette ligne est identique. Remis dans le fichier autrement, le compte perd l'ancienne retouche. L'état `actif` vaut toujours (sens sûr). Remis à l'identique, le compte retrouve sa retouche : rien ne le distingue d'un compte jamais retiré. | corrigé |
| N3 | `comptes_admin.py` (`_empeche`) | Fichier illisible pris pour un fichier vide | Création, modification et nouveau mot de passe refusés (503) tant que `PROFILS_LOCAUX` n'est pas une liste JSON lisible. | corrigé |
| N4 | `comptes.py` (`verifier`) | Réponse plus rapide qui trahit un état | Une ligne sans mot de passe (compte retouché) coûte le même calcul qu'un mauvais mot de passe. | corrigé |
| N5 | commandes `compte_technique`, `comptes_referentiel`, `mot_de_passe` | Écriture sans sa trace (suite de C4) | Les mots de passe posés par commande sont tracés, auteur « commande ». | corrigé |
| N6 | `core/auth/locale.py` (session) | Session qui survit à un nouveau mot de passe | Le cookie ne signe que l'id du compte : un nouveau mot de passe ou une désactivation ne ferme pas les sessions ouvertes. Correction : jeton de session versionné, chantier à part. Noté dans `PASSATION.md`. | différé |
| N7 | `comptes.py` (`_base`) | Mise à niveau concurrente entre processus | L'ajout de la colonne `actif` déjà fait par un autre processus est reconnu au lieu d'échouer. | corrigé |
| N8 | `comptes_admin.py` (`RESERVES`) | Id réservé non protégé (suite de C2) | `anonymous` et `demo-user`, ids de repli de l'authentification, sont réservés. | corrigé |
| N9 | `tests/conftest.py` (double Cerbos) | Double de test plus permissif que la politique | Le double n'accorde au superadmin que `read`, `create`, `update`, comme la politique. | corrigé |
| N10 | `identity.py` (`_fusion`) | Id porté par deux comptes | Un compte de l'écran qui reprend l'id d'un compte du fichier est écarté et signalé au journal. | corrigé |

Preuves : `test_comptes_admin.py` (62 tests, dont 11 de cette passe), suite API 713 verts (les 3 mêmes échecs préexistants liés à Python 3.14).
