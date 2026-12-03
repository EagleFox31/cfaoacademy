# Mission : vues du centre dans les comptes rendus

**Profils concernés :** directeur du centre, coordonnateur de formation, assistante de direction.
**Module :** `cfao-comptes-rendus` (web, api, règles Cerbos `cerbos/policies/resource_policies/comptes_rendus/`).
**Premier jet attendu : mercredi 09/12/2026.** Au minimum la conception (voir § 5). Le code n'est pas exigé pour cette date.

---

## 1. Pourquoi

Aujourd'hui, les comptes rendus ne servent qu'au formateur : il prépare son rapport après une
formation ou une certification, le complète page par page, puis le produit en PowerPoint ou PDF.

Le centre ne voit rien de ce travail. Le directeur est admis dans l'application, mais il n'y
trouve qu'un écran « en construction » : la règle Cerbos lui refuse toute donnée, et c'est voulu
tant que sa vue n'est pas définie. Le coordonnateur et l'assistante n'ont aucun accès.

Le but : donner à chacun de ces trois profils l'écran qui répond à **sa** question, sans lui
montrer celle des autres.

## 2. Les trois profils et leur question

Les rôles existent déjà dans le realm `cfao` et dans Cerbos (`center_director`,
`training_coordinator`, `center_assistant`, voir `cerbos/policies/derived_roles/planning.yaml`).

| Profil | Ce qu'il fait au quotidien | La question qu'il pose à l'écran (hypothèse à valider) |
|---|---|---|
| **Directeur du centre** | Pilote l'activité, rend des comptes à la direction et aux filiales | « Les formations sont-elles bien suivies d'un compte rendu, et que disent les résultats ? » |
| **Coordonnateur de formation** | Organise les sessions, suit les formateurs, relance | « Quels comptes rendus manquent ou sont en retard, et qui dois-je relancer ? » |
| **Assistante de direction** | Diffuse, classe, prépare les envois | « Quels comptes rendus sont prêts à envoyer, et à qui ? » |

Principe déjà validé sur le portail, à reprendre ici :

- **le directeur observe**. Il lit un état d'ensemble et n'a pas de liste de tâches. Les points
  à traiter vont dans la vue du coordonnateur, pas dans la sienne ;
- **le coordonnateur agit**. Sa vue part de ce qui est à traiter ;
- **l'assistante exécute**. Sa vue part de ce qui est prêt et de ce qui reste à envoyer.

Si la conception remet en cause ce partage, le dire explicitement dans le premier jet.

## 3. Pistes de contenu (point de départ, pas une commande)

### Directeur

- Grands chiffres : formations terminées, comptes rendus produits, comptes rendus manquants, délai moyen entre la fin de la formation et le rapport.
- Répartition par filiale et par marque. Une filiale sans donnée apparaît en gris, sans être retirée du tableau.
- Résultats : réussite moyenne par formation ou par marque, avis des stagiaires.
- Ouverture d'un rapport terminé en lecture seule (PDF).

### Coordonnateur

- « À traiter » en tête : formations terminées sans compte rendu, comptes rendus commencés mais pas finis depuis X jours.
- Pour chaque ligne : la formation, le formateur, la date de fin, depuis combien de temps on attend.
- Action possible : relancer le formateur, par notification **dans l'application**, pas par mail.
- Question à trancher : le coordonnateur relit-il ou valide-il un compte rendu avant diffusion ?

### Assistante de direction

- Comptes rendus terminés, prêts à envoyer, avec leur destinataire (filiale, responsable).
- Téléchargement du PDF ou du PowerPoint, et suivi « envoyé / pas encore envoyé ».
- Question à trancher : qui marque un rapport comme envoyé, et cela doit-il se voir chez le coordonnateur ?

## 4. Ce qui existe déjà (à lire avant de concevoir)

Chercher l'existant avant de construire (méthode RAIDER, `AGENTS.md` § 6) :

- `docs/MODULE_RAPPORTS_FORMATEUR.md` : parcours du formateur, données d'un brouillon, notion de rapport **terminé**, API.
- `cfao-comptes-rendus/README.md` : modes d'authentification (`standalone`, `local`, `integrated`).
- Règles Cerbos des comptes rendus : default-deny. Seuls les formateurs (`trainer`, `ki`, `pic`) et `superadmin` ont des droits, et un formateur ne voit que ce qui lui appartient (`ownerId`).
- Les sessions viennent pour l'instant de données de démonstration, pas encore du planning. Une vue centre qui compte les « formations terminées sans compte rendu » dépend de vraies sessions : le signaler dans la conception et proposer comment s'en passer au début.
- Portail : les écrans du directeur, du coordonnateur et de l'assistante sur les besoins en formation et le planning. Les reprendre (cartes de chiffres, tableaux, loader) plutôt que d'en créer de nouveaux.

## 5. Livrable du mercredi 09/12

Un dossier dans `docs/missions/cr-vues-centre/`, sur une branche à part, contenant :

1. **Parcours** : pour chaque profil, ce qu'il voit en arrivant et les deux ou trois choses qu'il fait ensuite.
2. **Maquettes basse fidélité** : croquis, schéma ou capture annotée, un écran par profil. Le visuel fin n'est pas attendu.
3. **Libellés proposés** : titre, cartes, colonnes, boutons, messages vides, en français et en anglais (voir § 6).
4. **Données nécessaires** : ce qui existe déjà, ce qui manque, d'où ça viendrait (planning, comptes rendus, référentiel des personnes et des filiales).
5. **Droits** : un tableau profil × action (voir, télécharger, relancer, marquer envoyé) × périmètre (tout le centre, ses filiales). Il servira de base aux règles Cerbos et à leurs tests.
6. **Questions ouvertes** : ce qui attend une décision, formulé pour qu'on puisse y répondre par oui ou non.
7. **Découpage** : les étapes de réalisation après validation, de la plus utile à la moins utile.

Le premier jet sera relu avec l'utilisatrice, et rien n'est codé avant cette validation.

## 6. Exigences de wording (non négociables)

Le wording compte autant que la fonction (`AGENTS.md` § 6b) :

- **Zéro friction de lecture.** Si quelqu'un se demande ce qu'un mot veut dire, ce mot change.
- **Les mots du métier**, jamais ceux du code ou du modèle de données : pas de « brouillon » si le profil dit « rapport pas fini », pas de « statut », « scope », « owner », « session_id », sigles internes.
- **Le lecteur est pressé.** Chaque titre, carte ou chiffre se comprend en une lecture, sans contexte : une question qu'il se pose, une réponse directe.
- **Un libellé qui demande une explication se remplace**, on n'y ajoute pas d'explication.
- Pas de phrase sous un chiffre clé : une infobulle « i » à côté du libellé si une précision est vraiment utile.
- Libellés complets : « Comptes rendus en retard de plus de 7 jours », pas « En retard ».
- Messages vides utiles : dire ce que ça signifie et quoi faire (« Aucun compte rendu en attente : tous les formateurs sont à jour »).
- **Bilingue dès le départ** : tout texte passe par les fichiers de traduction, jamais de texte en dur dans le JSX.
- Test avant de livrer : relire chaque libellé à la place du directeur, puis du coordonnateur, puis de l'assistante.

## 7. Autres exigences d'écran

- Jamais d'identifiant technique à l'écran (UUID, code interne) : le nom de la personne, ou « — ».
- Partout où une marque apparaît, son logo (`cfao-needs/web/public/assets/brands/`, etc.).
- Chiffres clés grands et regroupés par sens. Tout montant affiche sa devise (FCFA).
- Une filiale sans donnée reste dans le tableau, en gris.
- Même écran de chargement que les autres modules (`PortalLoader`, moteur miniature).
- « Notifier » veut dire dans l'application. Un mail seulement si c'est demandé explicitement.
- Pas de dark mode.
- Une correction demandée sur un écran s'applique aussi aux écrans semblables des deux autres profils.

## 8. Exigences techniques (pour la suite, après validation)

- **Sécurité par défaut** : Cerbos reste default-deny. Chaque nouvel accès est une règle explicite, avec ses tests (`cerbos compile` et tests de politique). Attention : dans une règle Cerbos, `roles` et `derivedRoles` se combinent en **OU**.
- **Périmètre** : le directeur, le coordonnateur et l'assistante voient tout le centre. Rien ne doit ouvrir les rapports d'un formateur à un autre formateur.
- **Lecture seule** pour le directeur : aucune action de modification ou de suppression.
- **Chiffres calculés et enregistrés** en base, puis mis à jour au fil des données, jamais recalculés à chaque affichage.
- **Base** : migrations automatiques, idempotentes, sans écraser de données existantes (`AGENTS.md` § 7).
- **Tout dans Docker**, rien lancé directement sur le poste. Tests sur la recette locale (8088) d'abord, jamais en prod.
- **Dépôt public** : aucun nom réel de personne, aucune adresse, aucun mot de passe dans le code, les tests ou la documentation. Utiliser des pseudonymes.
- **Tests** : unitaires (API), règles Cerbos, puis un parcours de bout en bout par profil.

## 9. Questions déjà identifiées

1. Le coordonnateur valide-t-il un compte rendu avant qu'il parte en filiale ?
2. Qui envoie les comptes rendus aux filiales aujourd'hui, et par quel moyen ?
3. Au bout de combien de jours un compte rendu est-il « en retard » ?
4. Le directeur doit-il voir les résultats individuels des stagiaires, ou seulement des moyennes ?
5. Les filiales (DPS, RH) auront-elles un jour accès aux comptes rendus qui les concernent ? Si oui, la conception doit le permettre sans le construire maintenant.
