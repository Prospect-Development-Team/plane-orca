#!/usr/bin/env bash
# Run any branch of Plane Orca on this computer, with a copy of the production data if you have a
# backup. Nothing leaves the computer. See README.md beside this file.
set -euo pipefail

usage="Usage: preview.sh up [branch, tag or commit] [backup folder] | preview.sh down"
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
name=orca-preview
registry=ghcr.io/prospect-development-team/plane-orca
export MSYS_NO_PATHCONV=1 TAG=preview PREVIEW_PORT="${PREVIEW_PORT:-8095}"
export SERVICE_URL_PROXY="http://localhost:$PREVIEW_PORT" SERVICE_FQDN_PROXY=localhost NUM_PROXIES=1
cd "$repo"

compose() { docker compose -p "$name" -f docker-compose-orca.yml -f tools/preview/compose.yml "$@"; }

down() {
  compose --profile never down -v --remove-orphans > /dev/null 2>&1 || true
  # Left when a start was interrupted between creating a volume and using it.
  docker volume ls -q --filter "label=com.docker.compose.project=$name" | xargs -r docker volume rm > /dev/null
}

# The images are built as in a release, from the committed files. Taking them from git also keeps
# links and line endings intact on Windows.
build() {
  local service="$1" file="$2" folder="${3:-}"
  git -c core.autocrlf=false archive "$commit${folder:+:$folder}" |
    docker build -q -t "$registry/$service:preview" --build-arg "APP_VERSION=preview" -f "$file" - > /dev/null ||
    { echo "The $service image did not build" >&2; return 1; }
  echo "  $service"
}

build_all() {
  local jobs=() job failed=0
  # Three at a time: the web builds need a lot of memory.
  build api Dockerfile.api apps/api & jobs+=($!)
  build proxy Dockerfile.ce apps/proxy & jobs+=($!)
  build live apps/live/Dockerfile.live & jobs+=($!)
  for job in "${jobs[@]}"; do wait "$job" || failed=1; done
  jobs=()
  build web apps/web/Dockerfile.web & jobs+=($!)
  build admin apps/admin/Dockerfile.admin & jobs+=($!)
  build space apps/space/Dockerfile.space & jobs+=($!)
  for job in "${jobs[@]}"; do wait "$job" || failed=1; done
  return "$failed"
}

wait_for_db() {
  for _ in $(seq 60); do
    # Over the network: the first start of an empty database only answers locally.
    compose exec -T plane-db pg_isready -q -h 127.0.0.1 > /dev/null 2>&1 && return
    sleep 1
  done
  echo "The database did not start" >&2
  return 1
}

unpack() { docker run --rm -i -v "${name}_$1:/to" alpine:3 tar -C /to -xzf - < "$2"; }

restore() {
  local dump="$backup/database.dump" pgdata uploads
  uploads="$(ls "$backup"/uploads.tar.gz "$backup"/*uploads*.tar.gz 2> /dev/null | tail -1 || true)"
  pgdata="$(ls "$backup"/*pgdata*.tar.gz 2> /dev/null | tail -1 || true)"
  [ -n "$uploads" ] || { echo "No uploads archive in $backup" >&2; return 1; }
  [ -f "$dump" ] || [ -n "$pgdata" ] || { echo "No database.dump or pgdata archive in $backup" >&2; return 1; }
  if [ ! -f "$dump" ]; then
    # A Coolify archive holds the raw database, with the user name that Coolify made up.
    compose create plane-db plane-minio > /dev/null 2>&1
    unpack pgdata "$pgdata"
    SERVICE_USER_DATABASE="${DB_USER:-$(docker run --rm -v "${name}_pgdata:/pg:ro" alpine:3 \
      sh -c "strings /pg/global/1260 | grep -E '^[A-Za-z0-9]{16}\$' | head -1")}"
    [ -n "$SERVICE_USER_DATABASE" ] || { echo "Set DB_USER to SERVICE_USER_DATABASE from Coolify" >&2; return 1; }
    export SERVICE_USER_DATABASE
  fi
  compose up -d plane-db > /dev/null 2>&1
  wait_for_db
  if [ -f "$dump" ]; then
    compose create plane-minio > /dev/null 2>&1
    compose exec -T plane-db pg_restore -U plane -d plane --no-owner --no-privileges --exit-on-error < "$dump"
  else
    compose exec -T plane-db psql -q -U "$SERVICE_USER_DATABASE" -d plane \
      -c "alter role \"$SERVICE_USER_DATABASE\" password 'plane'" > /dev/null
  fi
  unpack uploads "$uploads"
}

case "${1:-}" in
  down)
    down
    for service in web admin space live api proxy; do docker rmi "$registry/$service:preview" > /dev/null 2>&1 || true; done
    echo "The preview and its data are removed."
    ;;
  up)
    ref="${2:-HEAD}"
    commit="$(git rev-parse --verify -q "$ref^{commit}")" || { echo "Unknown branch or commit: $ref" >&2; exit 1; }
    backup=""
    [ -z "${3:-}" ] || backup="$(cd "$3" && pwd)"
    secret() { head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
    SERVICE_HEX_64_DJANGO="$(secret)" SERVICE_HEX_64_LIVE="$(secret)"
    export SERVICE_HEX_64_DJANGO SERVICE_HEX_64_LIVE

    echo "1/3 Building $ref ($(git log -1 --format=%h "$commit")); the first time takes several minutes"
    build_all
    echo "2/3 Preparing the data: ${backup:-an empty installation}"
    down
    [ -z "$backup" ] || restore
    echo "3/3 Starting"
    compose up -d > /dev/null 2>&1 || { compose ps -a; exit 1; }
    for _ in $(seq 90); do
      if curl -fs -o /dev/null "$SERVICE_URL_PROXY/api/instances/" 2> /dev/null; then
        echo "Ready: $SERVICE_URL_PROXY"
        exit 0
      fi
      sleep 2
    done
    echo "The app did not answer. Look at: docker logs $name-api-1" >&2
    exit 1
    ;;
  *)
    echo "$usage" >&2
    exit 1
    ;;
esac
