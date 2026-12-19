"""Tests du découpage des passations : accents, sections non chronologiques, contrôle, reprise."""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import decouper_passation as dp  # noqa: E402

REMPLI = "é à « ç » ê — détail répété pour grossir la section. " * 12

SOURCE = "\n".join([
    "# Passation — session essai",
    "",
    "> Règles : français, concis.",
    "",
    "## Objectif en cours (26/11) — écran Besoins",
    REMPLI,
    "### Sous-partie (reste dans sa section)",
    REMPLI,
    "## Pièges (sans date, suit le 26/11)",
    REMPLI,
    "## 18/11 — début du chantier",
    REMPLI,
    "## Reste à faire",
    REMPLI,
    "## 27/11 — reprise",
    REMPLI,
    "",
])


def ecrire_source(tmp_path, nom="PASSATION-essai.md", texte=SOURCE):
    p = tmp_path / nom
    p.write_bytes(texte.encode("utf-8"))
    return p


def lancer(p, tmp_path, *extra):
    return dp.main([str(p), "--seuil-ko", "0", "--cible-ko", "1",
                    "--sauvegarde", str(tmp_path / "sauve"), *extra])


def archives(tmp_path):
    return sorted(tmp_path.glob("PASSATION-essai-v*.md"), key=lambda p: int(p.stem.rsplit("v", 1)[1]))


def test_apercu_n_ecrit_rien(tmp_path, capsys):
    p = ecrire_source(tmp_path)
    assert lancer(p, tmp_path) == 0
    assert p.read_bytes() == SOURCE.encode("utf-8")
    assert not archives(tmp_path) and not (tmp_path / "sauve").exists()
    assert "Aperçu seul" in capsys.readouterr().out


def test_dates_non_chronologiques_et_heritage():
    _, sections = dp.decouper(SOURCE.splitlines())
    dp.dater(sections)
    assert [s.date for s in sections] == [(11, 26), (11, 26), (11, 18), (11, 18), (11, 27)]
    assert "### Sous-partie" in "\n".join(sections[0].lignes)


def test_grosse_section_coupee_aux_paragraphes_dates():
    s = dp.Section(["## Objectif en cours", "**26/11 — lot 2**", REMPLI, "- **Décision 25/11** : puce, pas un bloc",
                    "~~**24/11 — abandonné**~~", REMPLI, "### Sous-titre", REMPLI])
    morceaux = dp.fractionner(s, 1024)
    assert [m.lignes[0] for m in morceaux] == ["## Objectif en cours", "**26/11 — lot 2**",
                                                "~~**24/11 — abandonné**~~", "### Sous-titre"]
    assert sum(len(m.lignes) for m in morceaux) == len(s.lignes)
    dp.dater(morceaux)
    assert [m.date for m in morceaux] == [(11, 26), (11, 26), (11, 24), (11, 24)]
    assert dp.fractionner(s, 10**6) == [s]


def test_section_de_tete_sans_date_prend_la_suivante():
    _, sections = dp.decouper(["## Reprise", "x", "## 25/11 — suite", "y"])
    dp.dater(sections)
    assert [s.date for s in sections] == [(11, 25), (11, 25)]


def test_appliquer_conserve_tout_en_utf8_sans_bom(tmp_path):
    p = ecrire_source(tmp_path)
    assert lancer(p, tmp_path, "--appliquer") == 0
    arch = archives(tmp_path)
    assert [a.name for a in arch] == ["PASSATION-essai-v1.md", "PASSATION-essai-v2.md", "PASSATION-essai-v3.md"]
    # ordre chronologique : 18/11 puis 26/11 puis 27/11
    assert "18/11" in arch[0].read_text("utf-8").splitlines()[0]
    assert "Pièges" in arch[1].read_text("utf-8")
    for f in arch + [p]:
        brut = f.read_bytes()
        assert not brut.startswith(b"\xef\xbb\xbf")
        brut.decode("utf-8")  # strict
    corps = [l for a in arch for l in dp.lire(a)[4:]]
    entete, _ = dp.decouper(SOURCE.splitlines())
    assert sorted(corps + entete) == sorted(SOURCE.splitlines())
    index = p.read_text("utf-8")
    assert index.startswith(dp.MARQUEUR) and "INDEX" in index and "Tenue du fichier" in index
    assert "[v3](PASSATION-essai-v3.md)" in index and "« ç »" not in index
    assert len(list((tmp_path / "sauve").iterdir())) == 1


def test_reprise_sur_index_continue_la_numerotation(tmp_path):
    p = ecrire_source(tmp_path)
    lancer(p, tmp_path, "--appliquer")
    texte = p.read_text("utf-8") + "\n## Prochaine action\n- garder ici\n## 28/11 — nouveau jour\n" + REMPLI + "\n"
    p.write_bytes(texte.encode("utf-8"))
    assert lancer(p, tmp_path, "--appliquer") == 0
    assert archives(tmp_path)[-1].name == "PASSATION-essai-v4.md"
    index = p.read_text("utf-8")
    assert "[v1](" in index and "[v4](" in index
    assert "- garder ici" in index and "## 28/11 — nouveau jour" not in index
    assert index.count(dp.MARQUEUR) == 1 and index.count("Tenue du fichier") == 1
    assert len(list((tmp_path / "sauve").iterdir())) == 2  # une sauvegarde par passage


def test_echec_restaure_l_origine(tmp_path, monkeypatch):
    p = ecrire_source(tmp_path)
    vrai = dp.ecrire

    def ecrire_qui_casse(chemin, lignes):
        if chemin == p.resolve():
            raise OSError("disque plein")
        vrai(chemin, lignes)

    monkeypatch.setattr(dp, "ecrire", ecrire_qui_casse)
    with pytest.raises(SystemExit, match="restaurée"):
        lancer(p, tmp_path, "--appliquer")
    assert p.read_bytes() == SOURCE.encode("utf-8") and not archives(tmp_path)


@pytest.mark.parametrize("nom", ["PASSATION-essai-v2.md", "NOTES.md"])
def test_refuse_archive_ou_autre_fichier(tmp_path, nom):
    p = ecrire_source(tmp_path, nom)
    with pytest.raises(SystemExit, match="Refus"):
        lancer(p, tmp_path)


def test_sous_le_seuil_rien_a_faire(tmp_path, capsys):
    p = ecrire_source(tmp_path)
    assert dp.main([str(p)]) == 0
    assert "rien à faire" in capsys.readouterr().out and not archives(tmp_path)
