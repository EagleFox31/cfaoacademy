"""Corps des réponses analytics de la clé de répartition, et leur snapshot versionné.

Les vues (lecture à la demande) et le relais vers cfao-planning (copie poussée)
construisent les mêmes corps : une seule définition, donc une seule vérité.

La version est tenue par un trigger SQL (migration `analytics.0002`) : toute
transaction qui touche une donnée lue ici l'incrémente une fois, à son commit.
Le snapshot lit la version AVANT les données, dans une même photographie de la
base (REPEATABLE READ) : une copie marquée `v` contient au moins tout ce qui a
été validé jusqu'à `v`.
"""
from __future__ import annotations

from django.db import connection, transaction
from django.db.models import F, Sum
from django.utils import timezone

from campaigns.models import BranchBrandQuota, Campaign, CatalogLine, NeedLine, Place, Submission
from referential.models import CatalogFamily

from .models import NeedsState

# Pôle du contrat → pôle des quotas importés (clé de répartition) et pôle du
# catalogue (le code catalogue de Motors reste `MOBILITY`, referential.Pole).
QUOTA_POLE = {"motors": "MOTORS", "equipment": "EQUIPMENT"}
# La carrosserie (toutes marques) compte dans Motors ; le portail la distingue à la lecture seulement.
CATALOG_POLE = {"motors": ("MOBILITY", "CARROSSERIE"), "equipment": ("EQUIPMENT",)}
POLES = ("motors", "equipment", "all")

# Même ordre en lecture et en écriture : la ligne affichée est celle qui fait foi.
LEVEL_ORDER = ("brand__label", "sort_order", "code")


def validated_lines(year: int, pole: str):
    lines = NeedLine.objects.filter(
        submission__campaign__year=year, submission__status=Submission.Status.VALIDATED,
    )
    if pole != "all":
        lines = lines.filter(catalog_line__family__pole__in=CATALOG_POLE[pole])
    return lines


def needs_by_branch_brand_body(year: int, pole: str) -> dict:
    quotas = BranchBrandQuota.objects.filter(campaign__year=year)
    if pole != "all":
        quotas = quotas.filter(pole=QUOTA_POLE[pole])
    rows: dict[tuple[str, str], dict] = {}
    for q in quotas:
        row = rows.setdefault((q.country, q.brand), {
            "country": q.country, "brand": q.brand, "needs": 0, "technicians": 0})
        row["needs"] += q.requested_needs
        row["technicians"] += q.brand_tech_count

    submitted = (
        validated_lines(year, pole)
        .values("submission__country", "catalog_line__brand__label", "catalog_line__family__key",
                "catalog_line__family__activity")
        .annotate(total=Sum(F("q1") + F("q2") + F("q3") + F("q4")))
    )
    source = "none"
    if submitted:
        source = "submissions"
        for row in rows.values():
            row["needs"] = 0
            row["activities"] = {}
        for s in submitted:
            key = (s["submission__country"], s["catalog_line__brand__label"])
            row = rows.setdefault(key, {"country": key[0], "brand": key[1], "needs": 0,
                                        "technicians": None, "activities": {}})
            total = int(s["total"] or 0)
            row["needs"] += total
            activity = activity_of(s["catalog_line__family__key"], s["catalog_line__family__activity"])
            row["activities"][activity] = row["activities"].get(activity, 0) + total
    elif rows:
        source = "quota_import"

    return {
        "year": year, "pole": pole, "source": source,
        "activities": _activities(year, pole),
        "rows": sorted(rows.values(), key=lambda r: (r["country"], r["brand"] or "")),
        "postponed": _places_by_module(year, pole, "postponed"),
        "unassigned": _places_by_module(year, pole, "unassigned"),
        "assigned": _assigned_by_module(year, pole),
    }


# Activité (filtre du portail) = regroupement des familles du catalogue, tous pôles confondus,
# porté par la famille (`CatalogFamily.activity`). Une famille sans activité reste sa propre
# activité (clé et libellé de la famille) : aucune place ne se perd.
ACTIVITIES = tuple(CatalogFamily.Activity.choices)


def activity_of(family_key: str, activity: str) -> str:
    return activity or family_key


def _activities(year: int, pole: str) -> list[dict]:
    """Activités présentes au catalogue de l'année et du pôle (clé, libellé), dans l'ordre
    d'ACTIVITIES puis celui du référentiel : les valeurs du filtre « Activité ». Les familles
    masquées n'y sont pas."""
    catalog = CatalogLine.objects.filter(campaign__year=year).exclude(family__status="HIDDEN")
    if pole != "all":
        catalog = catalog.filter(family__pole__in=CATALOG_POLE[pole])
    seen = (catalog.values_list("family__key", "family__activity", "family__label")
            .order_by("family__sort_order", "family__label").distinct())
    present = {activity_of(k, a): label for k, a, label in seen}
    known = [{"key": k, "label": label} for k, label in ACTIVITIES if k in present]
    return known + [{"key": k, "label": label} for k, label in present.items()
                    if k not in dict(ACTIVITIES)]


# Lieu d'une ligne de besoin → site des places attribuées.
SITE_BY_PLACE = {Place.CFR: "academy", Place.FILIALE: "subsidiary", Place.DISTANCE: "distance"}


def _assigned_by_module(year: int, pole: str) -> list[dict]:
    """Places attribuées sur la fiche (case verte ou bleue) par pays, marque, module et site :
    besoins exprimés moins les places reportées (rouge) et sans couleur. Le site est le lieu
    des trimestres demandés ; ils ont un même lieu par ligne dans les fiches 2027, sinon le
    premier trimestre demandé l'emporte."""
    totals: dict[tuple, int] = {}
    lines = (validated_lines(year, pole)
             .values_list("submission__country", "catalog_line__brand__label", "catalog_line__code",
                          "q1", "q2", "q3", "q4", "place_q1", "place_q2", "place_q3", "place_q4",
                          "postponed", "unassigned"))
    for country, brand, code, *rest in lines:
        quantities, places, (postponed, unassigned) = rest[:4], rest[4:8], rest[8:]
        assigned = sum(q or 0 for q in quantities) - (postponed or 0) - (unassigned or 0)
        if assigned <= 0:
            continue
        place = next(p for q, p in zip(quantities, places) if q)
        key = (country, brand, code, SITE_BY_PLACE.get(place, "academy"))
        totals[key] = totals.get(key, 0) + assigned
    return [{"country": c, "brand": b, "code": m, "site": s, "places": n}
            for (c, b, m, s), n in sorted(totals.items(), key=lambda t: (t[0][0], t[0][1] or "", t[0][2], t[0][3]))]


def _places_by_module(year: int, pole: str, column: str) -> list[dict]:
    """Places d'un compteur de ligne (`postponed`, `unassigned`) par pays, marque et module."""
    lines = (
        validated_lines(year, pole).filter(**{f"{column}__gt": 0})
        .values("submission__country", "catalog_line__brand__label", "catalog_line__code")
        .annotate(places=Sum(column))
        .order_by("submission__country", "catalog_line__brand__label", "catalog_line__code")
    )
    return [
        {"country": p["submission__country"], "brand": p["catalog_line__brand__label"],
         "code": p["catalog_line__code"], "places": p["places"]}
        for p in lines
    ]


def unchosen_modules_body(year: int, pole: str) -> dict:
    catalog = CatalogLine.objects.filter(campaign__year=year).select_related("family", "brand")
    if pole != "all":
        catalog = catalog.filter(family__pole__in=CATALOG_POLE[pole])
    chosen = (
        validated_lines(year, pole)
        .annotate(total=F("q1") + F("q2") + F("q3") + F("q4"))
        .filter(total__gt=0).values_list("catalog_line_id", flat=True)
    )
    modules = catalog.exclude(pk__in=chosen).order_by("family__pole", "brand__label", "sort_order",
                                                      "code")
    return {
        "year": year, "pole": pole, "catalog_available": catalog.exists(),
        "modules": [
            {"pole": m.family.pole, "brand": m.brand.label if m.brand else None,
             "tier": m.tier or None, "code": m.code, "title": m.title}
            for m in modules
        ],
    }


def catalog_levels_body(year: int) -> dict:
    """Modules du catalogue de l'année, y compris « toutes marques » (`brand: null`, sans niveau
    de barème côté planning), avec l'activité de leur famille (filtre « Activité »)."""
    lines = (CatalogLine.objects.filter(campaign__year=year)
             .select_related("brand", "family").order_by(*LEVEL_ORDER))
    return {
        "year": year, "catalog_available": lines.exists(),
        "lines": [
            {"id": str(line.pk), "brand": line.brand.label if line.brand else None, "code": line.code,
             "family": line.family.key, "activity": activity_of(line.family.key, line.family.activity),
             "title": line.title, "level_label": line.level_label, "tier": line.tier or None, "sort_order": line.sort_order}
            for line in lines
        ],
    }


def current_version() -> int:
    """0 tant qu'aucune modification n'a été comptée (base neuve ou antérieure au trigger)."""
    return NeedsState.objects.filter(pk=1).values_list("version", flat=True).first() or 0


def build_snapshot() -> dict:
    """Toutes les années de campagne, chaque pôle : ce que cfao-planning lit de cfao-needs."""
    outermost = not connection.in_atomic_block  # sinon la transaction englobante est déjà ouverte
    with transaction.atomic():
        if outermost and connection.vendor == "postgresql":
            with connection.cursor() as cursor:
                cursor.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        version = current_version()  # en premier : voir la docstring du module
        years = {}
        for year in Campaign.objects.order_by("year").values_list("year", flat=True):
            years[str(year)] = {
                "needs_by_branch_brand": {p: needs_by_branch_brand_body(year, p) for p in POLES},
                "unchosen_modules": {p: unchosen_modules_body(year, p) for p in POLES},
                "catalog_levels": catalog_levels_body(year),
            }
    return {"version": version, "generated_at": timezone.now().isoformat(), "years": years}
