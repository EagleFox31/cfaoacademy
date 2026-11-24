"""Assiduité des stagiaires, calculée à la volée d'après les appels validés (lot L5).

Seuls les appels validés comptent. Pour chaque inscription :
`{"jours", "presences", "retards", "absences", "excusees"}` ; `jours` est le
nombre d'appels validés où elle a un statut effectif (voir `statut_effectif`),
`presences` compte présent et retard, `absences` compte absent et absent excusé ;
`maj` (ISO) est la dernière modification des appels validés de la session : l'écran
ne remplace une assiduité que par une plus récente. Seuls comptent les appels des
jours que la session retient encore (`jours_d_appel`), même après un réimport.
Une inscription sans aucun jour relevé n'apparaît pas dans le résultat.

Aucun taux ni ordre entre stagiaires : des effectifs, jamais une comparaison.
"""
from collections import defaultdict

from .models import Appel, Inscription, Presence, Session


def statut_effectif(statut, inscription):
    """Le statut que l'ecran montre : une ligne vide d'un stagiaire absent de la session vaut « absent »."""
    return statut or (Presence.ABSENT if inscription.absent else "")


def _ids(sessions_ou_ids):
    return {getattr(s, "pk", s) for s in sessions_ou_ids}


def assiduites(sessions_ou_ids):
    """{session_id: {inscription_id: assiduité}} pour des sessions (ou leurs identifiants).

    Quatre requêtes (sessions, appels validés, présences, inscriptions), quel que soit le nombre de sessions :
    un inscrit absent de la session sans ligne sur un appel validé compte « absent » ce jour-là ;
    un inscrit présent sans ligne (ajouté après la validation) n'est pas relevé."""
    ids = _ids(sessions_ou_ids)
    resultat = {i: {} for i in ids}
    if not ids:
        return resultat
    from .appel import jours_d_appel  # import local : appel importe ce module
    retenus = {x.pk: set(jours_d_appel(x)) for x in Session.objects.filter(pk__in=ids)}
    appels, maj = {}, {}
    for appel_id, session_id, jour, modifie_le in Appel.objects.filter(
            etat=Appel.VALIDE, session_id__in=ids).values_list("pk", "session_id", "jour", "modifie_le"):
        if jour not in retenus.get(session_id, ()):
            continue
        appels[appel_id] = session_id
        maj[session_id] = max(maj.get(session_id, modifie_le), modifie_le)
    lignes = defaultdict(dict)
    for appel_id, inscription_id, statut in Presence.objects.filter(appel_id__in=list(appels)) \
            .values_list("appel_id", "inscription_id", "statut"):
        lignes[appel_id][inscription_id] = statut
    par_session = defaultdict(list)
    for appel_id, session_id in appels.items():
        par_session[session_id].append(appel_id)
    for inscription in Inscription.objects.filter(session_id__in=ids):
        cumul = {"jours": 0, "presences": 0, "retards": 0, "absences": 0, "excusees": 0}
        for appel_id in par_session.get(inscription.session_id, []):
            statut = statut_effectif(lignes[appel_id].get(inscription.pk), inscription)
            if not statut:
                continue
            cumul["jours"] += 1
            if statut in (Presence.PRESENT, Presence.RETARD):
                cumul["presences"] += 1
            if statut == Presence.RETARD:
                cumul["retards"] += 1
            if statut in (Presence.ABSENT, Presence.ABSENT_EXCUSE):
                cumul["absences"] += 1
            if statut == Presence.ABSENT_EXCUSE:
                cumul["excusees"] += 1
        if cumul["jours"]:
            cumul["maj"] = maj[inscription.session_id].isoformat()
            resultat[inscription.session_id][inscription.pk] = cumul
    return resultat


def assiduite_session(session):
    """{inscription_id: assiduité} d'une session."""
    return assiduites([session])[session.pk]
