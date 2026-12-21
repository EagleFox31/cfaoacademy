#!/usr/bin/env bash
# Recharge en base les classeurs du partage quand ils changent.
#
# Cron de l'utilisateur academy, sans root :
#   */10 * * * * $HOME/bin/cfao-import-classeurs.sh >> $HOME/cfao-imports/cron.log 2>&1
#
# - planning : calendrier formateurs, clé de répartition (donc devis), participants
#   (load_workbooks, idempotent par empreinte de fichier) ;
# - needs : fiches besoins validées dans le classeur de suivi (import_need_workbooks
#   --validated-by, rejouable, n'écrase jamais).
# Rien n'est lancé si les classeurs n'ont pas changé depuis le dernier import réussi,
# ni pendant qu'une copie arrive (fichier modifié il y a moins de STABLE_MIN minutes).
# Réglages facultatifs dans $HOME/cfao-imports/config.env (mêmes noms que ci-dessous).
#
# Événements pour la supervision : $BASE/evenements/imports-AAAA-MM-JJ.jsonl (UTC),
# une ligne JSON (format v1, <= 4 Ko) par module et par passage, « inchange » compris :
#   v, ts, run, module, status (ok|echec|inchange), duree_s, code,
#   fichiers [{nom, sha256, type, status, lignes}], compteurs {...}, erreur, sync_age_s
# sync_age_s = âge de $STATUS_DIR/.sync_ok, touché par le poste à chaque copie réussie.
set -uo pipefail

BASE="${CFAO_IMPORTS_DIR:-$HOME/cfao-imports}"
[ -f "$BASE/config.env" ] && . "$BASE/config.env"
SHARE="${SHARE:-/srv/partage/users/academy}"
PLANNING_DIR="${PLANNING_DIR:-/srv/apps/cfao-planning}"
NEEDS_DIR="${NEEDS_DIR:-/srv/apps/cfao-needs}"
NEEDS_YEAR="${NEEDS_YEAR:-2027}"
NEEDS_SUBDIR="${NEEDS_SUBDIR:-Gestion Administrative/1.1  Suivi formation/$NEEDS_YEAR/Beosins en formation $NEEDS_YEAR}"
NEEDS_SUIVI="${NEEDS_SUIVI:-Suivi $NEEDS_YEAR.xlsx}"
STABLE_MIN="${STABLE_MIN:-3}"
# État lisible depuis le poste (\\serveur\partage\users\academy\_imports).
STATUS_DIR="${STATUS_DIR:-$SHARE/_imports}"

EVENTS="$BASE/evenements"
mkdir -p "$BASE/etat" "$BASE/journal" "$EVENTS" "$STATUS_DIR"
exec 9>"$BASE/.lock"
flock -n 9 || exit 0

LOG="$BASE/journal/$(date +%F).log"
RUN="$(date -u +%Y%m%dT%H%M%SZ)-$$"
log() { echo "$(date '+%F %T') $*" >>"$LOG"; }
status() { echo "$(date '+%F %T') $*" >>"$STATUS_DIR/etat_import.txt"; }

json_str() {  # chaîne JSON : 300 caractères au plus, \ et " échappés, contrôles retirés
  local LC_ALL=C.UTF-8 s="${1:0:300}"
  s="${s//\\/\\\\}"; s="${s//\"/\\\"}"
  printf '"%s"' "$(printf '%s' "$s" | tr -d '\000-\037')"
}

sync_age() {
  local m
  m="$(stat -c %Y "$STATUS_DIR/.sync_ok" 2>/dev/null)" || { echo null; return; }
  echo $(( $(date +%s) - m ))
}

BUDGET=3000  # octets pour la liste des fichiers : la ligne complète reste sous 4 Ko

# Détail planning tiré de la sortie de load_workbooks (image en service, sans --json) :
# « <type> <fichier> : <STATUT> (<n> lignes écrites) » ou « <type> <fichier> : illisible (…) ».
# Empreinte recalculée ici sur le fichier du partage. Fichiers déjà vus = absents.
planning_detail() {
  local items="" total=0 omis=0 l kind rest name st lignes path sha item
  while IFS= read -r l; do
    case "$l" in calendar_grid\ *|seat_allocations\ *|attendance_list\ *) ;; *) continue ;; esac
    kind="${l%% *}"; rest="${l#* }"; name="${rest%% : *}"; st="${rest#* : }"
    case "$st" in
      illisible*) st=rejected; lignes=0 ;;
      *) lignes="$(printf '%s' "$st" | sed -n 's/.*(\([0-9]*\) lignes.*/\1/p')"
         st="$(printf '%s' "${st%% *}" | tr 'A-Z' 'a-z')" ;;
    esac
    lignes="${lignes:-0}"; total=$(( total + lignes ))
    path="$(find "$SHARE" "$PLANNING_DIR/classeurs" -type f \
              -name "$(printf '%s' "$name" | sed 's/[][*?\\]/\\&/g')" \
              ! -ipath '*/historique/*' -print -quit 2>/dev/null)"
    sha=""; [ -n "$path" ] && sha="$(sha256sum "$path" | cut -d' ' -f1)"
    item="{\"nom\":$(json_str "$name"),\"sha256\":\"$sha\",\"type\":\"$kind\",\"status\":\"$st\",\"lignes\":$lignes}"
    if [ $(( ${#items} + ${#item} + 1 )) -gt "$BUDGET" ]; then omis=$(( omis + 1 )); continue; fi
    items="${items:+$items,}$item"
  done <<<"$1"
  printf '{"fichiers":[%s],"compteurs":{"lignes_ecrites":%s%s}}' "$items" "$total" \
    "$([ "$omis" -gt 0 ] && printf ',"fichiers_omis":%s' "$omis")"
}

# Détail d'un module : ligne « JSON {...} » de la commande (needs --json), sinon planning.
detail_of() {  # $1 module, $2 sortie
  local d
  d="$(printf '%s\n' "$2" | sed -n 's/^JSON //p' | tail -n 1)"
  [ -z "$d" ] && [ "$1" = planning ] && d="$(planning_detail "$2")"
  printf '%s' "$d"
}

# $1 module, $2 ok|echec|inchange, $3 durée (s), $4 code,
# $5 détail {"fichiers":[…],"compteurs":{…}} (vide = listes vides), $6 erreur (vide = null)
event() {
  local detail="${5:-}" err=null line
  case "$detail" in '{"fichiers":'*'}') ;; *) detail='{"fichiers":[],"compteurs":{}}' ;; esac
  # Jamais de chemin dans « erreur » : /a/b/fichier.xlsx -> fichier.xlsx (journal complet : $LOG).
  [ -n "${6:-}" ] && err="$(json_str "$(printf '%s' "$6" | sed -E 's#(^|[ "(=])/([^/]*/)+#\1#g')")"
  mk() {
    printf '{"v":1,"ts":"%s","run":"%s","module":"%s","status":"%s","duree_s":%s,"code":%s,%s,"erreur":%s,"sync_age_s":%s}' \
      "$(date -u +%FT%TZ)" "$RUN" "$1" "$2" "$3" "$4" "$5" "$err" "$(sync_age)"
  }
  line="$(mk "$1" "$2" "$3" "$4" "$(printf '%s' "${detail#\{}" | sed 's/}$//')")"
  if [ "$(printf '%s' "$line" | wc -c)" -gt 4096 ]; then
    line="$(mk "$1" "$2" "$3" "$4" '"fichiers":[],"compteurs":{}')"
  fi
  printf '%s\n' "$line" >>"$EVENTS/imports-$(date -u +%F).jsonl"
}

NEEDS_PATH="$SHARE/$NEEDS_SUBDIR"

classeurs() {  # classeurs sous $1, hors fichiers de verrou Excel ; $2 = chemin à exclure
  find "$1" ${2:+-path "$2" -prune -o} -type f \( -iname '*.xlsx' -o -iname '*.xlsm' \) \
    ! -name '~$*' -printf '%P %s %T@\n' 2>/dev/null
}

empreinte() { sort | sha256sum | cut -d' ' -f1; }

if [ ! -d "$SHARE" ] || [ -z "$(classeurs "$SHARE" | head -n 1)" ]; then
  log "partage absent ou vide : $SHARE"
  status "ECHEC partage absent ou vide"
  for m in planning needs; do event "$m" echec 0 1 "" "partage absent ou vide"; done
  exit 1
fi

if [ -n "$(find "$SHARE" -type f \( -iname '*.xlsx' -o -iname '*.xlsm' \) -mmin "-$STABLE_MIN" -print -quit 2>/dev/null)" ]; then
  log "copie en cours, reprise au passage suivant"
  for m in planning needs; do event "$m" inchange 0 0 ""; done
  exit 0
fi

# $1 module, $2 empreinte, $3 dossier compose, $4 service, reste = commande
importer() {
  local module="$1" sum="$2" dir="$3" service="$4"; shift 4
  local state="$BASE/etat/$module.empreinte" out rc start
  if [ "$(cat "$state" 2>/dev/null)" = "$sum" ]; then
    event "$module" inchange 0 0 ""
    return 0
  fi
  log "$module : classeurs changés, import"
  start=$(date +%s)
  out="$(cd "$dir" && docker compose -f docker-compose.prod.yml --profile import \
           run --rm --no-deps -T "$service" "$@" 2>&1)"
  rc=$?
  printf '%s\n' "$out" >>"$LOG"
  # Un dossier ou un classeur illisible n'arrête pas load_workbooks : c'est un échec ici.
  if [ $rc -eq 0 ] && printf '%s\n' "$out" | grep -q "illisible"; then rc=2; fi
  if [ $rc -eq 0 ]; then
    echo "$sum" >"$state"
    status "OK $module $(printf '%s\n' "$out" | grep -v '^JSON ' | grep -E 'Places ajoutées|APPLIED|lignes écrites' | grep -v ' (0 lignes' | wc -l) changement(s)"
    event "$module" ok $(( $(date +%s) - start )) 0 "$(detail_of "$module" "$out")"
  else
    status "ECHEC $module (code $rc), nouvel essai au passage suivant ; journal $LOG"
    event "$module" echec $(( $(date +%s) - start )) "$rc" "$(detail_of "$module" "$out")" \
      "$(printf '%s\n' "$out" | grep -v '^JSON ' | grep -m1 'illisible' || printf '%s\n' "$out" | grep -v '^JSON ' | grep -v '^\s*$' | tail -n 1)"
  fi
  return $rc
}

rc_all=0
planning_sum="$(classeurs "$SHARE" "$NEEDS_PATH" | empreinte)"
importer planning "$planning_sum" "$PLANNING_DIR" planning-import || rc_all=1

if [ -f "$NEEDS_PATH/$NEEDS_SUIVI" ]; then
  needs_sum="$(classeurs "$NEEDS_PATH" | empreinte)"
  in="/classeurs/partage/$NEEDS_SUBDIR"
  importer needs "$needs_sum" "$NEEDS_DIR" needs-import \
    python manage.py import_need_workbooks "$in" --year "$NEEDS_YEAR" \
    --validated-by "$in/$NEEDS_SUIVI" --json || rc_all=1
else
  log "needs : classeur de suivi absent ($NEEDS_SUIVI), fiches non importées"
  event needs echec 0 1 "" "classeur de suivi absent : $NEEDS_SUIVI"
fi

find "$BASE/journal" -name '*.log' -mtime +30 -delete 2>/dev/null
find "$EVENTS" -name '*.jsonl' -mtime +30 -delete 2>/dev/null
# Fichier d'état : 500 dernières lignes.
tail -n 500 "$STATUS_DIR/etat_import.txt" >"$STATUS_DIR/.etat.tmp" 2>/dev/null \
  && mv "$STATUS_DIR/.etat.tmp" "$STATUS_DIR/etat_import.txt"
exit $rc_all
