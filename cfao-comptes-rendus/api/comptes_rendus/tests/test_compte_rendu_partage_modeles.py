"""Lot L2.1 : modeles du compte rendu partage (lien a la session, verrou, historique en ajout seul)."""
from datetime import date

import pytest
from django.core.management import call_command
from django.db import IntegrityError, connection, transaction
from django.db.migrations.executor import MigrationExecutor
from django.utils import timezone

from comptes_rendus.models import (
    Animation, Brouillon, HistoriqueCompteRendu, HistoriqueEnAjoutSeul, Session, Verrou,
)

pytestmark = pytest.mark.django_db


def _session(numero="ESSAI-2601"):
    return Session.objects.create(numero=numero, debut=date(2026, 1, 5), fin=date(2026, 1, 7))


def _brouillon(owner="f-a", ident="cr-1", session=None):
    return Brouillon.objects.create(owner=owner, ident=ident, contenu={}, modifie_le="2026-01-05T10:00:00Z",
                                    session=session)


def _trace(brouillon, revision=1):
    return HistoriqueCompteRendu.objects.create(brouillon=brouillon, ident=brouillon.ident, revision=revision,
                                                auteur="f-a", changements=[{"rubrique": "bilan"}])


# ── Un compte rendu par session ────────────────────────────────────────

def test_une_session_na_quun_compte_rendu():
    s = _session()
    _brouillon(session=s)
    with pytest.raises(IntegrityError), transaction.atomic():
        _brouillon(owner="f-b", ident="cr-2", session=s)


def test_les_brouillons_non_lies_restent_libres():
    _brouillon(ident="cr-1")
    _brouillon(ident="cr-2")
    assert Brouillon.objects.filter(session__isnull=True).count() == 2


def test_supprimer_la_session_garde_le_compte_rendu():
    s = _session()
    b = _brouillon(session=s)
    s.delete()
    b.refresh_from_db()
    assert b.session is None


def test_animation_interne_par_defaut():
    a = Animation.objects.create(session=_session(), nom_fichier="Formateur Essai")
    assert a.externe is False


# ── Verrou ─────────────────────────────────────────────────────────────

def test_un_seul_verrou_par_compte_rendu_et_supprime_avec_lui():
    b = _brouillon(session=_session())
    t = timezone.now()
    Verrou.objects.create(brouillon=b, detenteur="f-a", pris_le=t, signe_de_vie=t, derniere_saisie=t)
    with pytest.raises(IntegrityError), transaction.atomic():
        Verrou.objects.create(brouillon=b, detenteur="f-b", pris_le=t, signe_de_vie=t, derniere_saisie=t)
    b.delete()
    assert not Verrou.objects.exists()


# ── Historique en ajout seul ───────────────────────────────────────────

def test_historique_ne_se_modifie_pas():
    h = _trace(_brouillon())
    h.auteur = "f-b"
    with pytest.raises(HistoriqueEnAjoutSeul):
        h.save()
    with pytest.raises(HistoriqueEnAjoutSeul):
        HistoriqueCompteRendu.objects.filter(pk=h.pk).update(auteur="f-b")
    assert HistoriqueCompteRendu.objects.get(pk=h.pk).auteur == "f-a"


def test_historique_ne_se_supprime_pas():
    h = _trace(_brouillon())
    with pytest.raises(HistoriqueEnAjoutSeul):
        h.delete()
    with pytest.raises(HistoriqueEnAjoutSeul):
        HistoriqueCompteRendu.objects.all().delete()
    assert HistoriqueCompteRendu.objects.count() == 1


def test_historique_survit_au_compte_rendu_supprime():
    b = _brouillon(session=_session())
    _trace(b, 1)
    _trace(b, 2)
    b.delete()
    restes = list(HistoriqueCompteRendu.objects.all())
    assert [h.revision for h in restes] == [2, 1]
    assert all(h.brouillon is None and h.ident == "cr-1" for h in restes)


def test_historique_absent_de_ladmin():
    from pathlib import Path
    import comptes_rendus
    source = (Path(comptes_rendus.__file__).parent / "admin.py").read_text(encoding="utf-8")
    assert "Historique" not in source


# ── Migration reversible ───────────────────────────────────────────────

@pytest.mark.django_db(transaction=True)
def test_migration_0005_reversible():
    call_command("migrate", "comptes_rendus", "0004", verbosity=0)
    tables = connection.introspection.table_names()
    assert "comptes_rendus_verrou" not in tables and "comptes_rendus_historiquecompterendu" not in tables
    call_command("migrate", "comptes_rendus", verbosity=0)
    assert "comptes_rendus_verrou" in connection.introspection.table_names()
    assert not MigrationExecutor(connection).migration_plan(
        MigrationExecutor(connection).loader.graph.leaf_nodes())
