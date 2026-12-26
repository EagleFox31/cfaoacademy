"""Build the read model from the versioned backlog, never from a guessed mapping."""
import base64
import re
import zipfile

from traceability_v1.catalog import extract
from traceability_v1.observation import project

from . import github, traceability_delivery, traceability_qualification, traceability_runtime


def calculer(depot, snapshot, digest):
    prefix = f"/repos/{depot.proprietaire}/{depot.nom}"
    branche = depot.branche_par_defaut
    if not branche:
        raise ValueError("Branche par defaut inconnue")
    commits = github._get(depot, prefix + "/commits", {"sha": branche, "per_page": 1}).json()
    revision = commits[0]["sha"]
    if not re.fullmatch(r"[a-f0-9]{40}", revision):
        raise ValueError("Revision invalide")
    fichier = github._get(depot, prefix + "/contents/backlog.md", {"ref": revision}).json()
    if fichier.get("type") != "file" or fichier.get("encoding") != "base64" or fichier.get("size", 0) > 1000000:
        raise ValueError("Catalogue non pris en charge")
    encoded = "".join(fichier["content"].split())
    if len(encoded) > 1400000:
        raise ValueError("Catalogue trop volumineux")
    texte = base64.b64decode(encoded, validate=True).decode("utf-8")
    catalogue = extract(texte)
    result = project(catalogue, snapshot, depot.plein_nom)
    descriptions = {x["id"]: x for x in catalogue["features"]}
    try:
        qualification = traceability_qualification.lire(depot, revision, set(descriptions))
    except (github.ErreurGitHub, ValueError, KeyError, TypeError, AttributeError, zipfile.BadZipFile, RuntimeError, OSError):
        qualification = {"etat": "indisponible", "criteria": []}
    return {
        "version": 1, "repository": result["repository"], "revision_catalogue": revision,
        "digest_observation": digest, "coverage": result["coverage"],
        "applications": catalogue["applications"], "qualification": qualification,
        "deploiement": traceability_runtime.lire(depot, revision),
        "livraison_github": traceability_delivery.lire(depot, revision),
        "features": [{**row, "description": descriptions[row["id"]]["description"],
                      "application": descriptions[row["id"]]["application"]} for row in result["features"]],
    }
