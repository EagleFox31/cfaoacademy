"""Routes explicites, sans barre finale : celles que le portail appelle deja."""
from django.urls import path, re_path

from . import appel, comptes_admin, referentiel, views

urlpatterns = [
    path("apercu/sante", views.Sante.as_view()),
    path("apercu/page", views.Page.as_view()),
    path("apercu/photo", views.PhotoEnvoi.as_view()),
    path("apercu/document", views.Document.as_view()),
    path("apercu/rapport", views.RapportComplet.as_view()),
    path("apercu/rapports", views.RapportLancer.as_view()),
    path("apercu/rapports/<str:ident>", views.RapportEtat.as_view()),
    path("apercu/rapports/<str:ident>/fichier", views.RapportFichier.as_view()),
    path("apercu/redaction", views.Redaction.as_view()),
    path("cr-donnees/connexion", views.Connexion.as_view()),
    path("cr-donnees/session", views.Session.as_view()),
    path("cr-donnees/deconnexion", views.Deconnexion.as_view()),
    path("cr-donnees/erreurs", views.Erreurs.as_view()),
    path("cr-donnees/brouillons", views.BrouillonsListe.as_view()),
    path("cr-donnees/brouillons/<str:ident>", views.BrouillonDetail.as_view()),
    path("cr-donnees/brouillons/<str:ident>/verrou", views.VerrouDetail.as_view()),
    path("cr-donnees/brouillons/<str:ident>/historique", views.HistoriqueDetail.as_view()),
    path("cr-donnees/administration/comptes", comptes_admin.Comptes.as_view()),
    path("cr-donnees/administration/comptes/<str:identifiant>", comptes_admin.Compte.as_view()),
    path("cr-donnees/administration/comptes/<str:identifiant>/mot-de-passe", comptes_admin.MotDePasse.as_view()),
    path("cr-donnees/administration/comptes-rendus", views.ComptesRendusAdmin.as_view()),
    path("cr-donnees/administration/comptes-rendus/<str:ident>/historique", views.HistoriqueAdmin.as_view()),
    path("cr-donnees/sessions", referentiel.SessionsListe.as_view()),
    path("cr-donnees/sessions/<str:pk>", referentiel.SessionDetail.as_view()),
    path("cr-donnees/sessions/<str:pk>/inscriptions/<str:insc_id>", referentiel.InscriptionAbsence.as_view()),
    path("cr-donnees/sessions/<str:pk>/appels", appel.AppelsListe.as_view()),
    path("cr-donnees/sessions/<str:pk>/appels/<str:jour>", appel.AppelDetail.as_view()),
    path("cr-donnees/sessions/<str:pk>/appels/<str:jour>/validation", appel.AppelValidation.as_view()),
    path("cr-donnees/sessions/<str:pk>/appels/<str:jour>/correction", appel.AppelCorrection.as_view()),
    # La route de l'image (suffixe .jpg) passe avant celle du depot, qui accepterait « 12.jpg ».
    re_path(r"^cr-donnees/sessions/(?P<pk>[^/]+)/appels/(?P<jour>[^/]+)/justificatifs/(?P<insc>[^/]+)\.jpg$",
            appel.AppelJustificatifImage.as_view()),
    path("cr-donnees/sessions/<str:pk>/appels/<str:jour>/justificatifs/<str:insc>", appel.AppelJustificatif.as_view()),
    path("cr-donnees/referentiel/etat", referentiel.ReferentielEtat.as_view()),
    path("cr-donnees/referentiel/import", referentiel.ReferentielImport.as_view()),
    re_path(r"^cr-donnees/photos/(?P<ident>[0-9a-f]{1,32})\.jpg$", views.PhotoServie.as_view()),
]
