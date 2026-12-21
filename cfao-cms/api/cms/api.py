"""API publique en lecture seule (ADR 0003) et apercu signe des brouillons.

Public : seules les pages en ligne et publiques sortent, avec un cache public court.
Apercu : le brouillon d'UNE revision, par jeton signe et date, jamais mis en cache.
Le format reprend celui des fichiers JSON du front (frontend/src/data/articles/_schema.json),
pour que normalize() du front le lise sans changement. Contrat : cfao-cms/api/contrat/articles.v1.json.
"""
import html as html_lib
import math

from django.conf import settings
from django.core import signing
from django.http import JsonResponse
from django.utils.html import strip_tags
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_safe
from wagtail.models import Locale, Revision
from wagtail.rich_text import expand_db_html

from .models import ArticlePage

LANGUES = ("fr", "en", "pt")
SEL_APERCU = "cms-apercu-v1"
CATEGORIES_FRONT = {
    "evenement": "Evènements", "formation": "Formation",
    "certification": "Certification", "nouveaute": "Nouveauté",
}
EXTENSIONS_VIDEO = (".mp4", ".webm")
CACHE_PUBLIC = "public, max-age=60, stale-while-revalidate=300"
CACHE_APERCU = "no-store, private, max-age=0"


def _reponse(donnees, statut=200, apercu=False):
    r = JsonResponse(donnees, status=statut, json_dumps_params={"ensure_ascii": False})
    if apercu or statut >= 400:
        r["Cache-Control"] = CACHE_APERCU
        r["X-Robots-Tag"] = "noindex, nofollow"
    else:
        r["Cache-Control"] = CACHE_PUBLIC
    return r


def _langue(request):
    lang = request.GET.get("lang", "fr")
    return lang if lang in LANGUES else None


def _url_fichier(fichier):
    try:
        return fichier.url if fichier else None
    except Exception:  # stockage injoignable : le reste de l'article sort quand meme
        return None


def _corps(page):
    blocs, textes, photos, videos, fichiers = [], [], [], [], []
    for bloc in page.corps or []:
        if bloc.block_type == "paragraphe":
            html = expand_db_html(bloc.value.source)
            blocs.append({"type": "paragraphe", "html": html})
            # Texte brut pour le front (React l'echappe a l'affichage) : entites decodees.
            texte = html_lib.unescape(strip_tags(html)).strip()
            if texte:
                textes.append(texte)
        elif bloc.block_type == "image" and bloc.value:
            url = _url_fichier(bloc.value.file)
            if url:
                photos.append(url)
                blocs.append({"type": "image", "url": url, "alt": bloc.value.title})
        elif bloc.block_type == "video_youtube" and bloc.value:
            videos.append(str(bloc.value))
            blocs.append({"type": "video", "url": str(bloc.value)})
        elif bloc.block_type == "fichier" and bloc.value:
            doc = bloc.value
            if doc.file.name.lower().endswith(EXTENSIONS_VIDEO):
                videos.append(doc.url)
                blocs.append({"type": "video", "url": doc.url})
            else:
                fichiers.append({"titre": doc.title, "url": doc.url})
                blocs.append({"type": "fichier", "titre": doc.title, "url": doc.url})
    return blocs, "\n\n".join(textes), photos, videos, fichiers


def serialiser(page, lang, fallback, slug_source):
    blocs, contenu, photos, videos, fichiers = _corps(page)
    mots = len((page.resume + " " + contenu).split())
    couverture = _url_fichier(page.couverture.file) if page.couverture_id else None
    date = page.date_publication or (page.first_published_at.date() if page.first_published_at else None)
    return {
        "id": slug_source,
        "lang": lang,
        "fallback": fallback,
        "cat": CATEGORIES_FRONT.get(page.categorie, page.categorie),
        "date": date.isoformat() if date else None,
        "brand": page.marque or None,
        "tone": page.tonalite,
        "titre": page.title,
        "resume": page.resume,
        "readtime": f"{max(1, math.ceil(mots / 200))} min",
        "views": 0,
        "contenu": contenu,
        "corps": blocs,
        "cover": couverture,
        "photos": {"count": len(photos), "urls": photos},
        "videos": {"count": len(videos), "urls": videos},
        "fichiers": fichiers,
        "seo": {
            "titre": page.seo_title or page.title,
            "description": page.search_description or page.resume,
            "image": couverture,
            "url": f"{settings.CMS_SITE_PUBLIC_URL.rstrip('/')}/actualites/{slug_source}",
        },
    }


def _sources():
    """Articles francais en ligne et publics : la langue source fait foi pour la liste."""
    return (ArticlePage.objects.live().public().filter(locale=Locale.get_default())
            .select_related("couverture"))


def _version(source, lang):
    """La traduction en ligne si elle existe, sinon le francais avec fallback=True."""
    if lang == Locale.get_default().language_code:
        return source, False
    trad = (ArticlePage.objects.live().public()
            .filter(translation_key=source.translation_key, locale__language_code=lang).first())
    return (trad, False) if trad else (source, True)


@csrf_exempt
@require_safe
def liste(request):
    lang = _langue(request)
    if lang is None:
        return _reponse({"erreur": "langue inconnue", "langues": list(LANGUES)}, 400)
    articles = []
    for source in _sources():
        page, fallback = _version(source, lang)
        articles.append(serialiser(page, lang, fallback, source.slug))
    articles.sort(key=lambda a: a["date"] or "", reverse=True)
    return _reponse({"lang": lang, "count": len(articles), "articles": articles})


@csrf_exempt
@require_safe
def detail(request, slug):
    lang = _langue(request)
    if lang is None:
        return _reponse({"erreur": "langue inconnue", "langues": list(LANGUES)}, 400)
    source = _sources().filter(slug=slug).first()
    if source is None:
        return _reponse({"erreur": "article introuvable"}, 404)
    page, fallback = _version(source, lang)
    return _reponse(serialiser(page, lang, fallback, source.slug))


# -- Apercu signe -------------------------------------------------------------------------

def jeton_apercu(page) -> str:
    """Jeton pour la DERNIERE revision de la page (brouillon compris), signe par SECRET_KEY."""
    revision = page.get_latest_revision()
    return signing.dumps({"p": page.pk, "r": revision.pk}, salt=SEL_APERCU, compress=True)


@csrf_exempt
@require_safe
def apercu(request):
    try:
        charge = signing.loads(request.GET.get("jeton", ""), salt=SEL_APERCU,
                               max_age=settings.CMS_APERCU_TTL_S)
        revision = Revision.page_revisions.get(pk=int(charge["r"]), object_id=str(int(charge["p"])))
    except signing.SignatureExpired:
        return _reponse({"erreur": "apercu expire, relancez-le depuis l'admin"}, 410, apercu=True)
    except (signing.BadSignature, Revision.DoesNotExist, KeyError, TypeError, ValueError):
        return _reponse({"erreur": "jeton d'apercu invalide"}, 403, apercu=True)
    page = revision.as_object()
    if not isinstance(page, ArticlePage):
        return _reponse({"erreur": "jeton d'apercu invalide"}, 403, apercu=True)
    donnees = serialiser(page, page.locale.language_code, False, page.slug)
    donnees["apercu"] = True
    return _reponse(donnees, apercu=True)
