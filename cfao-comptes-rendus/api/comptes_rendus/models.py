"""Les donnees propres au service des comptes rendus (base du service seule).

Chaque ligne porte son proprietaire (`owner` : `sub` Keycloak, ou id du
profil local en mode autonome) et, pour l'autorisation Cerbos, son
perimetre (`scope_node`, `brand`).
"""
from django.db import models


class Brouillon(models.Model):
    """Un compte rendu en cours : document JSON opaque, tel que le portail l'envoie."""
    owner = models.CharField(max_length=128)
    ident = models.CharField(max_length=80)
    contenu = models.JSONField()
    # Chaine ISO du navigateur, gardee telle quelle : « la plus recente
    # l'emporte » se decide par comparaison de chaines, comme avant.
    modifie_le = models.CharField(max_length=40, db_index=True)
    scope_node = models.CharField(max_length=64, blank=True, default="",
                                  help_text="Code agence ou filiale, ex: CMR ou CIV-ABJ")
    brand = models.CharField(max_length=64, blank=True, default="", help_text="Marque, ex: TOYOTA")
    # Le compte rendu partage d'une session du referentiel : un seul par
    # session. Vide pour les anciens brouillons et les formations hors
    # catalogue (un seul auteur, pas de verrou).
    session = models.OneToOneField("Session", null=True, blank=True, on_delete=models.SET_NULL,
                                   related_name="compte_rendu")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["owner", "ident"], name="brouillon_unique")]

    def __str__(self):
        return f"{self.ident} ({self.owner})"


class Suppression(models.Model):
    """Un brouillon supprime : sans elle, un poste qui en garde une copie le ferait revenir."""
    owner = models.CharField(max_length=128)
    ident = models.CharField(max_length=80)
    le = models.CharField(max_length=40)
    # La derniere revision du brouillon supprime ; inconnue (None) pour
    # une suppression anterieure aux revisions : seule la date departage.
    revision = models.PositiveIntegerField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["owner", "ident"], name="suppression_unique")]


class Photo(models.Model):
    """Une photo envoyee ; le fichier reste sur disque (`rendu/photos.py`)."""
    owner = models.CharField(max_length=128)
    ident = models.CharField(max_length=32)
    scope_node = models.CharField(max_length=64, blank=True, default="")
    brand = models.CharField(max_length=64, blank=True, default="")
    cree_le = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["owner", "ident"], name="photo_unique")]


class TacheRapport(models.Model):
    """La production d'un rapport complet, suivie par le portail."""
    id = models.CharField(max_length=32, primary_key=True)
    owner = models.CharField(max_length=128)
    format = models.CharField(max_length=4)
    etat = models.CharField(max_length=10, default="en_cours")
    chemin = models.CharField(max_length=500, blank=True, default="")
    erreur = models.TextField(blank=True, default="")
    debut = models.FloatField()


class Erreur(models.Model):
    """Une erreur survenue chez un formateur, consultable par l'equipe technique.

    `origine` : « service » (rendu, rapport, route en echec) ou « portail »
    (ce que le navigateur a constate : delai, coupure, reponse en erreur).
    """
    le = models.DateTimeField(auto_now_add=True, db_index=True)
    origine = models.CharField(max_length=10)
    owner = models.CharField(max_length=128, blank=True, default="")
    nom = models.CharField(max_length=160, blank=True, default="")
    action = models.CharField(max_length=120)
    message = models.TextField(blank=True, default="")
    detail = models.TextField(blank=True, default="")
    contexte = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-le"]


# ── Referentiel des formations ─────────────────────────────────────────
# Alimente par l'import du fichier « Liste des participants » (voir
# `import_referentiel.py`). Le code d'une formation appartient au
# referentiel : seul l'administrateur le cree ou le corrige.

class Formation(models.Model):
    """Une formation du catalogue, reperee par son code (la « Reference » du fichier)."""
    code = models.CharField(max_length=40, unique=True)
    libelle = models.CharField(max_length=300, blank=True, default="")
    marque = models.CharField(max_length=80, blank=True, default="")
    type = models.CharField(max_length=40, blank=True, default="")
    seuil = models.PositiveSmallIntegerField(default=70)

    def __str__(self):
        return self.code


class Session(models.Model):
    """Une session : un numero du fichier (ex. M116-2026) a une date de debut donnee.

    `formation` reste vide tant que la Reference manque au fichier : la
    session est alors « a completer » et `libelle_fichier` garde la
    designation lue.
    """
    formation = models.ForeignKey(Formation, null=True, blank=True, on_delete=models.PROTECT,
                                  related_name="sessions")
    numero = models.CharField(max_length=40)
    debut = models.DateField()
    fin = models.DateField()
    lieu = models.CharField(max_length=200, blank=True, default="")
    pays = models.CharField(max_length=80, blank=True, default="")
    libelle_fichier = models.CharField(max_length=300, blank=True, default="")
    # Copie du planning (contrat `cr-sessions`, voir `planning.py`) : pour une
    # session venue du planning, il fait foi sur la formation, les dates, le
    # lieu, le pays et les animateurs ; le fichier n'y ajoute que des stagiaires.
    FICHIER, PLANNING = "fichier", "planning"
    source = models.CharField(max_length=10, default=FICHIER)
    planning_id = models.UUIDField(null=True, blank=True, unique=True)
    planning_revision = models.CharField(max_length=40, blank=True, default="")
    cree_le = models.DateTimeField(auto_now_add=True)
    modifie_le = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["numero", "debut"], name="session_unique")]
        ordering = ["-debut", "numero"]

    @property
    def jours(self):
        """Nombre de jours, bornes comprises. Plus de 5 : anomalie d'import, pas erreur de modele."""
        return (self.fin - self.debut).days + 1

    def __str__(self):
        return f"{self.numero} ({self.debut})"


class Stagiaire(models.Model):
    """Un stagiaire, reconnu par nom + prenom + pays normalises (`cle`)."""
    nom = models.CharField(max_length=120)
    prenom = models.CharField(max_length=120, blank=True, default="")
    pays = models.CharField(max_length=80, blank=True, default="")
    cle = models.CharField(max_length=320, unique=True)

    def __str__(self):
        return f"{self.nom} {self.prenom}".strip()


class Inscription(models.Model):
    """Un stagiaire dans une session. Jamais supprimee par l'import : on la marque absente."""
    session = models.ForeignKey(Session, on_delete=models.CASCADE, related_name="inscriptions")
    stagiaire = models.ForeignKey(Stagiaire, on_delete=models.PROTECT, related_name="inscriptions")
    absent = models.BooleanField(default=False)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["session", "stagiaire"], name="inscription_unique")]


class Animation(models.Model):
    """Un animateur d'une session, tel que nomme dans le fichier.

    `formateur_id` est l'id du compte (`request.user.id`) quand le nom
    correspond a un profil ; vide sinon, l'administrateur rattache.
    """
    session = models.ForeignKey(Session, on_delete=models.CASCADE, related_name="animations")
    nom_fichier = models.CharField(max_length=160)
    formateur_id = models.CharField(max_length=128, blank=True, default="")
    # Hors du centre de formation (autre ville, constructeur, tolerie-peinture...).
    # Fixe a l'import, corrige par l'administrateur ; sans effet sur le rapport.
    externe = models.BooleanField(default=False)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["session", "nom_fichier"], name="animation_unique")]


class ImportReferentiel(models.Model):
    """La trace d'un import (essai ou application) et son rapport."""
    ESSAI, APPLIQUE = "essai", "applique"

    le = models.DateTimeField(auto_now_add=True)
    auteur = models.CharField(max_length=128, blank=True, default="")
    nom_fichier = models.CharField(max_length=255, blank=True, default="")
    etat = models.CharField(max_length=10, default=ESSAI)
    rapport = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ["-le"]


# ── Compte rendu partage (lot L2) ──────────────────────────────────────

class Verrou(models.Model):
    """Le formateur qui modifie le compte rendu partage d'une session.

    Libre apres un delai sans signe de vie ou sans saisie (reglages du
    serveur) : le serveur n'attend jamais un poste en veille ou coupe.
    """
    brouillon = models.OneToOneField(Brouillon, on_delete=models.CASCADE, related_name="verrou")
    detenteur = models.CharField(max_length=128)
    detenteur_nom = models.CharField(max_length=160, blank=True, default="")
    pris_le = models.DateTimeField()
    signe_de_vie = models.DateTimeField()
    derniere_saisie = models.DateTimeField()


class HistoriqueEnAjoutSeul(Exception):
    """Une ligne d'historique ne se modifie ni ne se supprime."""


class _HistoriqueQuerySet(models.QuerySet):
    def update(self, **kwargs):
        raise HistoriqueEnAjoutSeul("historique en ajout seul")

    def delete(self):
        raise HistoriqueEnAjoutSeul("historique en ajout seul")


class HistoriqueCompteRendu(models.Model):
    """Un enregistrement accepte d'un compte rendu : qui, quand, quels changements.

    Ajout seul. `ident` est recopie : la trace survit a la suppression du
    compte rendu (le lien passe alors a vide).
    `changements` : [{"rubrique", "avant", "apres"}], textes tronques,
    photos par identifiant.
    """
    brouillon = models.ForeignKey(Brouillon, null=True, blank=True, on_delete=models.SET_NULL,
                                  related_name="historique")
    ident = models.CharField(max_length=80)
    revision = models.PositiveIntegerField()
    auteur = models.CharField(max_length=128)
    auteur_nom = models.CharField(max_length=160, blank=True, default="")
    le = models.DateTimeField(auto_now_add=True, db_index=True)
    changements = models.JSONField(default=list, blank=True)

    objects = _HistoriqueQuerySet.as_manager()

    class Meta:
        ordering = ["-le", "-id"]

    def save(self, *args, **kwargs):
        if self.pk is not None:
            raise HistoriqueEnAjoutSeul("historique en ajout seul")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise HistoriqueEnAjoutSeul("historique en ajout seul")


class CorrectionSession(models.Model):
    """Une correction a la main d'une session par l'administration : qui, quand, quoi.

    Ajout seul. `numero` est recopie : la trace survit a la session.
    `changements` : [{"champ", "avant", "apres"}].
    """
    session = models.ForeignKey(Session, null=True, blank=True, on_delete=models.SET_NULL,
                                related_name="corrections")
    numero = models.CharField(max_length=40)
    auteur = models.CharField(max_length=128)
    auteur_nom = models.CharField(max_length=160, blank=True, default="")
    le = models.DateTimeField(auto_now_add=True, db_index=True)
    changements = models.JSONField(default=list, blank=True)

    objects = _HistoriqueQuerySet.as_manager()

    class Meta:
        ordering = ["-le", "-id"]

    def save(self, *args, **kwargs):
        if self.pk is not None:
            raise HistoriqueEnAjoutSeul("historique en ajout seul")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise HistoriqueEnAjoutSeul("historique en ajout seul")


# ── Appel quotidien (lot L3) ───────────────────────────────────────────

class Appel(models.Model):
    """L'appel d'une journee de session : un par jour, enregistre puis valide.

    Independant du compte rendu (ni verrou, ni contenu JSON). `revision`
    croit a chaque enregistrement : une copie perimee est refusee.
    """
    EN_COURS, VALIDE = "en_cours", "valide"

    session = models.ForeignKey(Session, on_delete=models.CASCADE, related_name="appels")
    jour = models.DateField()
    etat = models.CharField(max_length=10, default=EN_COURS)
    revision = models.PositiveIntegerField(default=0)
    cree_le = models.DateTimeField(auto_now_add=True)
    modifie_par = models.CharField(max_length=128, blank=True, default="")
    modifie_par_nom = models.CharField(max_length=160, blank=True, default="")
    modifie_le = models.DateTimeField(auto_now=True)
    valide_par = models.CharField(max_length=128, blank=True, default="")
    valide_par_nom = models.CharField(max_length=160, blank=True, default="")
    valide_le = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["jour"]
        constraints = [models.UniqueConstraint(fields=["session", "jour"], name="appel_unique")]


class Presence(models.Model):
    """Le statut d'un inscrit pour un appel (vide : pas encore saisi)."""
    PRESENT, RETARD, ABSENT, ABSENT_EXCUSE = "present", "retard", "absent", "absent_excuse"
    STATUTS = (PRESENT, RETARD, ABSENT, ABSENT_EXCUSE)

    appel = models.ForeignKey(Appel, on_delete=models.CASCADE, related_name="presences")
    # RESTRICT : une inscription deja appelee ne disparait pas seule ; la
    # suppression de la session emporte tout.
    inscription = models.ForeignKey(Inscription, on_delete=models.RESTRICT, related_name="presences")
    statut = models.CharField(max_length=15, blank=True, default="")
    # Justificatif d'absence ou de retard (lot L4) : identifiant d'une photo du
    # stockage permanent, avec qui l'a depose et quand.
    justificatif = models.CharField(max_length=16, blank=True, default="")
    justificatif_par = models.CharField(max_length=128, blank=True, default="")
    justificatif_par_nom = models.CharField(max_length=160, blank=True, default="")
    justificatif_le = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["appel", "inscription"], name="presence_unique")]


class HistoriqueAppel(models.Model):
    """Une correction d'appel valide ou un depot/retrait de justificatif : qui, quand, pourquoi.

    Ajout seul, comme `HistoriqueCompteRendu` : session et jour sont recopies,
    la trace survit a la suppression de l'appel (le lien passe alors a vide).
    `changements` : [{"inscription", "nom", "avant", "apres"}] pour une correction,
    [{"inscription", "nom", "action"[, "statut"]}] pour un justificatif ("statut" : retire
    parce que le statut enregistre n'est plus un retard ni une absence).
    """
    CORRECTION, JUSTIFICATIF = "correction", "justificatif"

    appel = models.ForeignKey(Appel, null=True, blank=True, on_delete=models.SET_NULL, related_name="historique")
    session_ref = models.CharField(max_length=20)
    jour = models.DateField()
    auteur = models.CharField(max_length=128)
    auteur_nom = models.CharField(max_length=160, blank=True, default="")
    le = models.DateTimeField(auto_now_add=True, db_index=True)
    type = models.CharField(max_length=15)
    motif = models.TextField(blank=True, default="")
    changements = models.JSONField(default=list, blank=True)

    objects = _HistoriqueQuerySet.as_manager()

    class Meta:
        ordering = ["-le", "-id"]

    def save(self, *args, **kwargs):
        if self.pk is not None:
            raise HistoriqueEnAjoutSeul("historique en ajout seul")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise HistoriqueEnAjoutSeul("historique en ajout seul")


def verrouiller_session(pk):
    """Pose un verrou de ligne sur la session (dans une transaction).

    Ordre de prise commun : la session d'abord. La correction a la main
    (sessions_admin) et l'appel (appel.py) se succedent ainsi sans se croiser :
    ni dates changees pendant la creation d'un appel, ni stagiaire retire
    pendant qu'on enregistre sa presence. Sans `select_related` : FOR UPDATE
    refuse une jointure externe sous PostgreSQL. L'import du referentiel
    (import_referentiel) ne le prend pas : un import lance pendant une
    correction peut la croiser (docs/revues/t4-sessions.md, N4).
    """
    return list(Session.objects.select_for_update().filter(pk=pk).values_list("debut", "fin"))
