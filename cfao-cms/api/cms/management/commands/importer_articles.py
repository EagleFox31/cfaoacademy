"""Importe des articles du front (frontend/src/data/articles/*.json) dans le CMS.

  python manage.py importer_articles <dossier des JSON> --public <dossier public du front> [--publier] id1 id2 ...

Idempotent : un article dont le slug existe deja n'est jamais touche (AGENTS.md §7).
Images reecrites sans EXIF et medias stockes sous un nom aleatoire (cms.medias), comme dans l'admin.
Les champs propres au front (highlights, cast...) restent dans le JSON : le front fusionne.
"""
import html
import json
from pathlib import Path
from urllib.parse import unquote

from django.core.files import File
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from wagtail.documents import get_document_model
from wagtail.images import get_image_model
from wagtail.models import Locale, Page

from cms import medias
from cms.api import CATEGORIES_FRONT
from cms.models import ArticleIndexPage, ArticlePage

CATEGORIES = {v: k for k, v in CATEGORIES_FRONT.items()}


class Command(BaseCommand):
    help = "Importe des articles JSON du front dans le CMS, sans jamais ecraser."

    def add_arguments(self, parser):
        parser.add_argument("dossier")
        parser.add_argument("ids", nargs="+")
        parser.add_argument("--public", required=True, help="Racine des fichiers /assets/... du front")
        parser.add_argument("--publier", action="store_true")

    def handle(self, dossier, ids, public, publier, **_):
        self.public = Path(public)
        articles = {}
        for f in sorted(Path(dossier).glob("article-*.json")):
            d = json.loads(f.read_text("utf-8"))
            articles[d["id"]] = d
        manquants = [i for i in ids if i not in articles]
        if manquants:
            raise CommandError(f"Articles introuvables : {', '.join(manquants)}")
        index = self._index()
        for ident in ids:
            if ArticlePage.objects.filter(slug=ident).exists():
                self.stdout.write(f"= {ident} : deja present, garde tel quel")
                continue
            with transaction.atomic():
                page = self._creer(index, articles[ident], publier)
            self.stdout.write(f"+ {ident} : {'publie' if publier else 'brouillon'} (page {page.pk})")

    def _index(self):
        for code in ("fr", "en", "pt"):
            Locale.objects.get_or_create(language_code=code)
        index = ArticleIndexPage.objects.filter(locale__language_code="fr").first()
        if index is None:
            index = Page.get_first_root_node().add_child(instance=ArticleIndexPage(title="Actualités", slug="actualites"))
            index.save_revision().publish()
        return index

    def _fichier(self, url):
        if not url or url.startswith(("http://", "https://")):
            return None
        chemin = (self.public / unquote(url).lstrip("/")).resolve()
        if self.public.resolve() not in chemin.parents or not chemin.is_file():
            raise CommandError(f"Fichier absent ou hors du dossier public : {url}")
        return chemin

    def _image(self, url, titre):
        chemin = self._fichier(url)
        if chemin is None:
            return None
        with chemin.open("rb") as fh:
            propre = medias.sans_metadonnees(fh, medias.nom_aleatoire(chemin.name))
            if propre is None:
                fh.seek(0)
                propre = File(fh, name=medias.nom_aleatoire(chemin.name))
            image = get_image_model()(title=titre[:255], file=propre)
            image.save()
        return image

    def _video(self, url, titre):
        if url.startswith(("http://", "https://")):
            return ("video_youtube", url)
        chemin = self._fichier(url)
        with chemin.open("rb") as fh:
            medias.verifier_document(fh, chemin.name)
            doc = get_document_model()(title=titre[:255], file=File(fh, name=medias.nom_aleatoire(chemin.name)))
            doc.save()
        return ("fichier", doc)

    def _creer(self, index, d, publier):
        titre = d["titre"]
        corps = [("paragraphe", f"<p>{html.escape(p.strip(), quote=False)}</p>")
                 for p in (d.get("contenu") or "").split("\n\n") if p.strip()]
        videos = [self._video(u, titre) for u in (d.get("videos") or {}).get("urls", [])]
        corps[1:1] = videos  # la video apres le premier paragraphe, comme sur le site
        page = ArticlePage(
            title=titre, slug=d["id"], resume=d.get("resume", ""),
            categorie=CATEGORIES.get(d.get("cat"), "formation"),
            marque=(d.get("brand") or "").upper(), tonalite=d.get("tone") or "t1",
            date_publication=d.get("date"), couverture=self._image(d.get("cover"), titre),
            corps=corps, live=False,
        )
        index.add_child(instance=page)
        revision = page.save_revision()
        if publier:
            revision.publish()
        return page
