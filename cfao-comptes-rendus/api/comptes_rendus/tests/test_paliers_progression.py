"""Paliers de progression recales sur l'ecart en points du bareme (D8)."""
import pytest

from lexique_session import PALIERS_PROGRESSION, palier


@pytest.mark.parametrize('ecart, attendu', [
    (50, 'exceptionnelle'), (40, 'exceptionnelle'), (33.3, 'forte'), (25, 'forte'),
    (19, 'nette'), (10, 'nette'), (5, 'mesuree'), (3, 'mesuree'),
    (1, 'stable'), (0, 'stable'), (-16.7, 'recul'),
])
def test_palier_session_sur_l_ecart_en_points(ecart, attendu):
    assert palier(ecart, PALIERS_PROGRESSION) == attendu
