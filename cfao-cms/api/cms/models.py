from urllib.parse import urlparse

from django.core.exceptions import ValidationError
from django.db import models
from wagtail import blocks
from wagtail.admin.panels import FieldPanel
from wagtail.documents.blocks import DocumentChooserBlock
from wagtail.fields import StreamField
from wagtail.images.blocks import ImageChooserBlock
from wagtail.models import Page

YOUTUBE_HOSTS = {"www.youtube.com", "youtube.com", "youtu.be", "www.youtube-nocookie.com"}


def valider_youtube(valeur):
    """Accepte uniquement des liens https vers YouTube, jamais un hote quelconque."""
    url = urlparse(str(valeur))
    if url.scheme != "https" or url.hostname not in YOUTUBE_HOSTS:
        raise ValidationError("Lien YouTube en https attendu.")


class CorpsArticle(blocks.StreamBlock):
    paragraphe = blocks.RichTextBlock(features=["h2", "h3", "bold", "italic", "ol", "ul", "link"])
    image = ImageChooserBlock()
    video_youtube = blocks.URLBlock(validators=[valider_youtube], label="Vidéo YouTube")
    fichier = DocumentChooserBlock(label="Fichier hébergé")


class ArticleIndexPage(Page):
    """Racine des articles ; une seule par parent, aucune page publique rendue."""

    parent_page_types = ["wagtailcore.Page"]
    subpage_types = ["cms.ArticlePage"]
    max_count_per_parent = 1


class ArticlePage(Page):
    CATEGORIES = [
        ("evenement", "Événement"),
        ("formation", "Formation passée"),
        ("certification", "Certification"),
        ("nouveaute", "Nouveauté"),
    ]

    TONALITES = [("t1", "Teinte 1"), ("t2", "Teinte 2"), ("t3", "Teinte 3"), ("t4", "Teinte 4")]

    parent_page_types = ["cms.ArticleIndexPage"]
    subpage_types = []

    resume = models.TextField(max_length=300)
    categorie = models.CharField(max_length=20, choices=CATEGORIES)
    marque = models.CharField(max_length=40, blank=True, help_text="Code marque en majuscules (TOYOTA, BYD…), vide sinon.")
    tonalite = models.CharField(max_length=2, choices=TONALITES, default="t1")
    date_publication = models.DateField(null=True, blank=True)
    couverture = models.ForeignKey(
        "wagtailimages.Image", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    corps = StreamField(CorpsArticle(), blank=True)

    content_panels = Page.content_panels + [
        FieldPanel("resume"),
        FieldPanel("categorie"),
        FieldPanel("marque"),
        FieldPanel("tonalite"),
        FieldPanel("date_publication"),
        FieldPanel("couverture"),
        FieldPanel("corps"),
    ]
