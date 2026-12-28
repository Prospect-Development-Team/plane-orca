#!/usr/bin/env bash
# Back up a running Plane Orca: the database and the uploaded files. Reads only, changes nothing.
# Run it on the server that holds the containers. See README.md beside this file.
set -euo pipefail

out="${1:?Usage: backup.sh <new folder>}"
db="${DB_CONTAINER:-plane-db}"
storage="${STORAGE_CONTAINER:-plane-minio}"

[ -e "$out" ] && { echo "$out already exists: choose a new folder" >&2; exit 1; }
umask 077
mkdir -p "$out"
out="$(cd "$out" && pwd)"

echo "1/3 database ($db)"
docker exec "$db" sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc --no-owner --no-privileges' > "$out/database.dump"

echo "2/3 uploaded files ($storage)"
# The volume is mounted read-only, and works while the storage container is stopped or cannot start.
volume="$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/export"}}{{.Name}}{{end}}{{end}}' "$storage" 2>/dev/null || true)"
volume="${UPLOADS_VOLUME:-$volume}"
[ -n "$volume" ] || { echo "Volume not found. List them with 'docker volume ls' and set UPLOADS_VOLUME." >&2; exit 1; }
docker volume inspect "$volume" > /dev/null
docker run --rm -v "$volume:/export:ro" alpine:3 tar -C /export -czf - . > "$out/uploads.tar.gz"

echo "3/3 checking that both can be read"
docker exec -i "$db" pg_restore --list < "$out/database.dump" > /dev/null
gzip -t "$out/uploads.tar.gz"
(cd "$out" && sha256sum database.dump uploads.tar.gz > SHA256SUMS)
ls -lh "$out"
echo "Done. Copy this folder off the server; it holds all data, so keep it private."
