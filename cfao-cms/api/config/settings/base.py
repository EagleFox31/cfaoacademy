"""Reglages du module cfao-cms. Tout ce qui varie vient de l'environnement."""
from pathlib import Path

import environ

BASE_DIR = Path(__file__).resolve().parent.parent.parent
env = environ.Env()

SECRET_KEY = env("CMS_SECRET_KEY")
DEBUG = env.bool("CMS_DEBUG", default=False)
ALLOWED_HOSTS = env.list("CMS_ALLOWED_HOSTS", default=["localhost", "127.0.0.1"])
WAGTAILADMIN_BASE_URL = env("CMS_ADMIN_BASE_URL", default="http://127.0.0.1:8100")

INSTALLED_APPS = [
    "cms",
    "wagtail.contrib.simple_translation",
    "wagtail.locales",
    "wagtail.users",
    "wagtail.snippets",
    "wagtail.documents",
    "wagtail.images",
    "wagtail.search",
    "wagtail.admin",
    "wagtail",
    "modelcluster",
    "taggit",
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.locale.LocaleMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "cms.middleware.SessionOidcMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ]
        },
    }
]

DATABASES = {"default": env.db("DATABASE_URL")}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# Trois langues ; le francais est la langue source (ADR 0003).
LANGUAGE_CODE = "fr"
LANGUAGES = [("fr", "Français"), ("en", "English"), ("pt", "Português")]
WAGTAIL_I18N_ENABLED = True
WAGTAIL_CONTENT_LANGUAGES = LANGUAGES
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

WAGTAIL_SITE_NAME = "CFAO Academy"

# Envois : pas de SVG (script embarque) ; documents PDF ou video MP4, verifies par leur contenu.
# Images reecrites sans EXIF ; tout fichier stocke sous un nom aleatoire (cms/medias.py).
WAGTAILIMAGES_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "gif"]
WAGTAILDOCS_EXTENSIONS = ["pdf", "mp4"]
WAGTAILIMAGES_IMAGE_FORM_BASE = "cms.medias.FormulaireImage"
WAGTAILDOCS_DOCUMENT_FORM_BASE = "cms.medias.FormulaireDocument"
WAGTAILDOCS_SERVE_METHOD = env("CMS_DOCS_SERVE", default="serve_view")

# Fichiers statiques de l'admin, servis par WhiteNoise.
# Chemins prefixes « cms- » : derriere edge, rien ne heurte les autres modules.
STATIC_URL = "/cms-static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# Medias : disque par defaut, Azure Blob quand CMS_STORAGE=azure (Azurite en test).
MEDIA_URL = "/cms-medias/"
MEDIA_ROOT = env("CMS_MEDIA_ROOT", default=str(BASE_DIR / "medias"))
CMS_STORAGE = env("CMS_STORAGE", default="filesystem")
_default_storage = {"BACKEND": "django.core.files.storage.FileSystemStorage"}
if CMS_STORAGE == "azure":
    _default_storage = {
        "BACKEND": "storages.backends.azure_storage.AzureStorage",
        "OPTIONS": {
            "connection_string": env("AZURE_STORAGE_CONNECTION_STRING"),
            "azure_container": env("AZURE_CONTAINER", default="cms-medias"),
            "overwrite_files": False,
        },
    }
STORAGES = {
    "default": _default_storage,
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
}

# Durcissement HTTP.
SECURE_CONTENT_TYPE_NOSNIFF = True
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SECURE = env.bool("CMS_COOKIE_SECURE", default=False)
CSRF_COOKIE_SECURE = SESSION_COOKIE_SECURE
CSRF_TRUSTED_ORIGINS = env.list("CMS_CSRF_TRUSTED_ORIGINS", default=[])
X_FRAME_OPTIONS = "DENY"

# -- Identite : Keycloak (PKCE) pour l'authentification, Cerbos pour les droits (ADR 0003).
# Aucun mot de passe local : le seul backend est OidcBackend.
AUTHENTICATION_BACKENDS = ["cms.backends.OidcBackend"]
LOGIN_URL = "/cms-admin/login/"
WAGTAIL_PASSWORD_MANAGEMENT_ENABLED = False
WAGTAIL_PASSWORD_RESET_ENABLED = False
WAGTAIL_EMAIL_MANAGEMENT_ENABLED = False
CMS_OIDC_ISSUER = env("CMS_OIDC_ISSUER", default="http://localhost:8088/auth/realms/cfao").rstrip("/")
CMS_OIDC_INTERNAL_BASE = env("CMS_OIDC_INTERNAL_BASE", default=CMS_OIDC_ISSUER)
CMS_OIDC_CLIENT_ID = env("CMS_OIDC_CLIENT_ID", default="cfao-cms")
# Vides : derivees de l'hote de la requete (plusieurs hotes publics en prod).
CMS_OIDC_REDIRECT_URI = env("CMS_OIDC_REDIRECT_URI", default="")
CMS_OIDC_LOGOUT_REDIRECT = env("CMS_OIDC_LOGOUT_REDIRECT", default="")
CERBOS_HTTP = env("CERBOS_HTTP", default="http://cerbos:3592")
# ASVS L2 : 8 h au plus, 30 min d'inactivite ; droits revalides toutes les 5 min.
CMS_SESSION_MAX_S = env.int("CMS_SESSION_MAX_S", default=28800)
CMS_SESSION_IDLE_S = env.int("CMS_SESSION_IDLE_S", default=1800)
CMS_REVERIF_S = env.int("CMS_REVERIF_S", default=300)
SESSION_COOKIE_AGE = CMS_SESSION_MAX_S
# -- API publique en lecture seule et apercu signe (lot 3).
CMS_SITE_PUBLIC_URL = env("CMS_SITE_PUBLIC_URL", default="http://localhost:8088")
CMS_APERCU_FRONT_URL = env("CMS_APERCU_FRONT_URL", default=CMS_SITE_PUBLIC_URL + "/actualites/apercu")
CMS_APERCU_TTL_S = env.int("CMS_APERCU_TTL_S", default=900)
