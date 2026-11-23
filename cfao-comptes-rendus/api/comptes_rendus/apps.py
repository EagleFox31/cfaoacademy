from django.apps import AppConfig


class ComptesRendusConfig(AppConfig):
    name = "comptes_rendus"
    verbose_name = "Comptes rendus formateur"

    def ready(self):
        from . import appel  # noqa: F401 — enregistre le signal qui libere les justificatifs
