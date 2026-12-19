"""Production : derriere Caddy (HTTPS) -> edge -> cms-web. Tout ce qui varie reste dans l'environnement."""
from .base import *  # noqa: F401,F403
from .base import env

DEBUG = False
# Caddy termine le TLS ; edge transmet X-Forwarded-Proto. HSTS reste a Caddy.
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
USE_X_FORWARDED_HOST = True
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_HTTPONLY = True
SECURE_REFERRER_POLICY = "same-origin"
# Videos et images servies par nginx (cms-web) depuis le volume, en lecture seule.
WAGTAILDOCS_SERVE_METHOD = env("CMS_DOCS_SERVE", default="direct")

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": "WARNING"},
    "loggers": {"cms": {"level": "INFO"}},
}
