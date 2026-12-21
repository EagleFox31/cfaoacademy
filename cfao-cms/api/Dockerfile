# Module cfao-cms : admin Wagtail + API publique en lecture seule (ADR 0003).
# Contexte de build : ce dossier (api/).

# -- Dependances, construites a part : l'image finale n'a ni pip ni cache.
FROM python:3.12-slim AS dependances
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
RUN python -m venv /opt/venv
COPY requirements.txt requirements-dev.txt /tmp/
ARG AVEC_TESTS=0
RUN if [ "$AVEC_TESTS" = "1" ]; then /opt/venv/bin/pip install -r /tmp/requirements-dev.txt; \
    else /opt/venv/bin/pip install -r /tmp/requirements.txt; fi

# -- Image d'execution, utilisateur sans privilege.
FROM python:3.12-slim
RUN useradd --create-home --uid 10001 cms \
 && mkdir -p /donnees/medias && chown -R cms:cms /donnees
COPY --from=dependances /opt/venv /opt/venv
WORKDIR /app
COPY --chown=cms:cms . /app/
ENV PATH=/opt/venv/bin:$PATH \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    CMS_MEDIA_ROOT=/donnees/medias
# Fichiers statiques de l'admin figes dans l'image (cle factice, jamais conservee).
RUN CMS_SECRET_KEY=build DATABASE_URL=sqlite:////tmp/b.db python manage.py collectstatic --noinput -v0 \
 && chown -R cms:cms /app/staticfiles
USER cms
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health',timeout=2).status==200 else 1)"
CMD ["gunicorn", "config.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "2", "--access-logfile", "-"]
