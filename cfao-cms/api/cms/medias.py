"""Controle des envois : images sans metadonnees (EXIF, GPS), documents verifies par leur contenu.

Branche dans l'admin par WAGTAILIMAGES_IMAGE_FORM_BASE et WAGTAILDOCS_DOCUMENT_FORM_BASE,
et utilise tel quel par la commande d'import.
"""
import io
import secrets

from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from PIL import Image, ImageOps
from wagtail.documents.forms import BaseDocumentForm
from wagtail.images.forms import BaseImageForm

FORMATS_REECRITS = {"JPEG": "JPEG", "MPO": "JPEG", "PNG": "PNG", "WEBP": "WEBP"}


def nom_aleatoire(nom):
    """Nom stocke non devinable : 128 bits aleatoires + extension. Le nom d'origine ne sort jamais.

    Les medias sont servis sans controle de publication (nginx, lecture seule, sans listing) :
    seul ce nom protege le media d'un brouillon.
    """
    ext = nom.rsplit(".", 1)[-1].lower() if "." in nom else "bin"
    return f"{secrets.token_hex(16)}.{ext}"


def sans_metadonnees(fichier, nom):
    """Reecrit l'image pixel par pixel : orientation appliquee, EXIF/XMP/ICC retires.

    Le GIF est laisse tel quel (pas d'EXIF, et la reecriture casserait l'animation).
    """
    fichier.seek(0)
    with Image.open(fichier) as img:
        format_ = FORMATS_REECRITS.get(img.format)
        if format_ is None:
            fichier.seek(0)
            return None
        propre = ImageOps.exif_transpose(img)
        if format_ == "JPEG" and propre.mode not in ("RGB", "L"):
            propre = propre.convert("RGB")
        sortie = io.BytesIO()
        options = {"quality": 90, "optimize": True} if format_ == "JPEG" else {}
        propre.save(sortie, format=format_, **options)  # sans exif= : rien n'est recopie
    return ContentFile(sortie.getvalue(), name=nom)


def verifier_document(fichier, nom):
    """Le contenu doit correspondre a l'extension : PDF ou MP4, rien d'autre."""
    fichier.seek(0)
    tete = fichier.read(12)
    fichier.seek(0)
    ext = nom.rsplit(".", 1)[-1].lower() if "." in nom else ""
    if ext == "pdf" and tete.startswith(b"%PDF-"):
        return
    if ext == "mp4" and tete[4:8] == b"ftyp":
        return
    raise ValidationError("Le contenu du fichier ne correspond pas à un PDF ou une vidéo MP4.")


class FormulaireImage(BaseImageForm):
    def clean_file(self):
        f = self.cleaned_data.get("file")
        if f and hasattr(f, "read"):
            nom = nom_aleatoire(f.name)
            propre = sans_metadonnees(f, nom)
            if propre is not None:
                propre.image = getattr(f, "image", None)
                return propre
            f.name = nom
        return f


class FormulaireDocument(BaseDocumentForm):
    def clean_file(self):
        f = self.cleaned_data.get("file")
        if f and hasattr(f, "read"):
            verifier_document(f, f.name)
            f.name = nom_aleatoire(f.name)
        return f
