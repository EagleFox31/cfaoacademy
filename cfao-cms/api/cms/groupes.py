"""Groupes Wagtail recalcules depuis les decisions Cerbos (jamais saisis a la main)."""
from django.contrib.auth.models import Group, Permission
from wagtail.models import Collection, GroupCollectionPermission, GroupPagePermission, Page

REDACTEURS = "CMS Redacteurs"
PUBLIEURS = "CMS Publieurs"
GEREES = (REDACTEURS, PUBLIEURS)

_PAGES_REDACTEUR = ("add_page", "change_page", "lock_page", "unlock_page")
_PAGES_PUBLIEUR = _PAGES_REDACTEUR + ("publish_page", "bulk_delete_page")
_MEDIAS_REDACTEUR = ("add", "change", "choose")
_MEDIAS_PUBLIEUR = _MEDIAS_REDACTEUR + ("delete",)


def _perm(codename: str, app_label: str) -> Permission:
    return Permission.objects.get(content_type__app_label=app_label, codename=codename)


def _regler(nom: str, pages: tuple, medias: tuple) -> Group:
    """Idempotent : ramene le groupe exactement aux droits voulus."""
    groupe, _ = Group.objects.get_or_create(name=nom)
    groupe.permissions.set([_perm("access_admin", "wagtailadmin")])
    racine = Page.get_first_root_node()
    voulues = [_perm(c, "wagtailcore") for c in pages]
    GroupPagePermission.objects.filter(group=groupe).exclude(permission__in=voulues).delete()
    for p in voulues:
        GroupPagePermission.objects.get_or_create(group=groupe, page=racine, permission=p)
    collection = Collection.get_first_root_node()
    voulues_c = [
        _perm(f"{action}_{modele}", app)
        for action in medias
        for app, modele in (("wagtailimages", "image"), ("wagtaildocs", "document"))
    ]
    GroupCollectionPermission.objects.filter(group=groupe).exclude(permission__in=voulues_c).delete()
    for p in voulues_c:
        GroupCollectionPermission.objects.get_or_create(group=groupe, collection=collection, permission=p)
    return groupe


def assurer_groupes() -> dict[str, Group]:
    return {
        REDACTEURS: _regler(REDACTEURS, _PAGES_REDACTEUR, _MEDIAS_REDACTEUR),
        PUBLIEURS: _regler(PUBLIEURS, _PAGES_PUBLIEUR, _MEDIAS_PUBLIEUR),
    }


def appliquer(user, decisions: dict) -> bool:
    """Place le compte dans le seul groupe que Cerbos justifie. False = acces refuse."""
    if not decisions.get(("cms_admin", "access")):
        user.groups.set([])
        return False
    groupes = assurer_groupes()
    publie = decisions.get(("cms_article", "publish"))
    ecrit = decisions.get(("cms_article", "create"))
    if publie:
        user.groups.set([groupes[PUBLIEURS]])
    elif ecrit:
        user.groups.set([groupes[REDACTEURS]])
    else:
        user.groups.set([])
        return False
    return True
