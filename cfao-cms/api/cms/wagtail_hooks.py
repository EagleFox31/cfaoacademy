"""Bouton « Apercu sur le site » : jeton signe pour la derniere revision, ouvert dans le front."""
from urllib.parse import urlencode

from django.conf import settings
from django.http import HttpResponseForbidden, HttpResponseRedirect
from django.shortcuts import get_object_or_404
from django.urls import path, reverse
from wagtail import hooks
from wagtail.admin.action_menu import ActionMenuItem
from wagtail.models import Page

from . import api
from .models import ArticlePage


def ouvrir_apercu(request, page_id):
    page = get_object_or_404(Page, pk=page_id).specific
    if not isinstance(page, ArticlePage):
        return HttpResponseForbidden("Apercu reserve aux articles.")
    if not page.permissions_for_user(request.user).can_edit():
        return HttpResponseForbidden("Vous ne pouvez pas modifier cet article.")
    requete = urlencode({"jeton": api.jeton_apercu(page)})
    return HttpResponseRedirect(f"{settings.CMS_APERCU_FRONT_URL}?{requete}")


@hooks.register("register_admin_urls")
def urls_apercu():
    return [path("cms/apercu/<int:page_id>/", ouvrir_apercu, name="cms_apercu")]


class ApercuSurLeSite(ActionMenuItem):
    name = "action-apercu-site"
    label = "Aperçu sur le site"
    icon_name = "view"
    order = 90

    def is_shown(self, context):
        page = context.get("page")
        return bool(page and page.pk and isinstance(page.specific, ArticlePage) and context.get("view") == "edit")

    def get_url(self, context):
        return reverse("cms_apercu", args=[context["page"].pk])


@hooks.register("register_page_action_menu_item")
def menu_apercu():
    return ApercuSurLeSite()
