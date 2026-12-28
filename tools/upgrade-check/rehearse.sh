#!/usr/bin/env bash
# Upgrade a restored copy of a backup and prove that nothing was lost. Uses its own throwaway
# containers (plane-rehearsal-*), so the live ones are never touched. See README.md beside this file.
set -euo pipefail

backup="$(cd "${1:?Usage: rehearse.sh <backup folder> <new api image>}" && pwd)"
image="${2:?Usage: rehearse.sh <backup folder> <new api image>}"
here="$(cd "$(dirname "$0")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
name=plane-rehearsal
storage_image="$(sed -n 's/^ *image: *\(docker.io\/pgsty\/silo:.*\)$/\1/p' "$repo/docker-compose-orca.yml" | head -1)"
db_image="$(sed -n 's/^ *image: *\(postgres:.*\)$/\1/p' "$repo/docker-compose-orca.yml" | head -1)"
export MSYS_NO_PATHCONV=1

clean() {
  docker rm -f "$name-db" "$name-storage" > /dev/null 2>&1 || true
  docker volume rm "$name-uploads" > /dev/null 2>&1 || true
  docker network rm "$name" > /dev/null 2>&1 || true
}
trap clean EXIT
clean

(cd "$backup" && sha256sum -c --quiet SHA256SUMS)
docker network create "$name" > /dev/null
docker volume create "$name-uploads" > /dev/null
docker run -d --name "$name-db" --network "$name" -e POSTGRES_USER=plane -e POSTGRES_PASSWORD=plane "$db_image" > /dev/null
docker run --rm -i -v "$name-uploads:/export" alpine:3 tar -C /export -xzf - < "$backup/uploads.tar.gz"
docker run -d --name "$name-storage" --network "$name" -e MINIO_ROOT_USER=rehearsal -e MINIO_ROOT_PASSWORD=rehearsal-only \
  -v "$name-uploads:/export" "$storage_image" server /export > /dev/null
for _ in $(seq 60); do
  docker exec "$name-db" psql -h 127.0.0.1 -U plane -c 'select 1' > /dev/null 2>&1 && break
  sleep 1
done

echo "Restoring the backup twice: one copy stays as it is, the other is upgraded"
for db in before after; do
  docker exec "$name-db" createdb -U plane "$db"
  docker exec -i "$name-db" pg_restore -U plane -d "$db" --no-owner --no-privileges --exit-on-error < "$backup/database.dump"
done

run() {
  docker run --rm -i --network "$name" -e SECRET_KEY=rehearsal -e REDIS_URL=redis://unused:6379/0 -e USE_MINIO=1 \
    -e DATABASE_URL="postgres://plane:plane@$name-db:5432/after" \
    -e BEFORE_URL="postgres://plane:plane@$name-db:5432/before" \
    -e AWS_ACCESS_KEY_ID=rehearsal -e AWS_SECRET_ACCESS_KEY=rehearsal-only \
    -e AWS_S3_ENDPOINT_URL="http://$name-storage:9000" -e AWS_S3_BUCKET_NAME="${AWS_S3_BUCKET_NAME:-uploads}" \
    --entrypoint python "$image" "$@"
}

echo "Upgrading the copy"
run manage.py migrate --noinput
run manage.py migrate --check

echo "Comparing every table and reading every file"
run - < "$here/compare.py"
