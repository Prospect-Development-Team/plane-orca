# Upgrade check

Proves that a new version keeps all data before it goes live: back up the server, upgrade a restored copy, and compare every row and every file.

You need Docker and Bash. `backup.sh` only reads. `rehearse.sh` works in its own `plane-rehearsal-*` containers and removes them at the end, so neither touches the running app.

## 1. Back up the server

On the server that runs Plane Orca, with enough free disk space for a compressed copy of everything:

```bash
bash tools/upgrade-check/backup.sh ~/orca-backup-2026-01-31
```

The folder holds `database.dump`, `uploads.tar.gz` and their checksums. It contains all data: keep it private, never commit it, and copy it off the server.

Avoid uploads and edits while it runs, so the database and the files match. If the containers have other names, set `DB_CONTAINER` or `STORAGE_CONTAINER`. If the storage container is gone, find its volume with `docker volume ls` and set `UPLOADS_VOLUME`.

### From Coolify volume backups

Coolify's own volume archives work too, if the app was stopped when they were made. `uploads` can be used as it is. The database archive holds raw files, so turn it into a dump first. The user name is the value of `SERVICE_USER_DATABASE` in Coolify:

```bash
docker volume create orca-copy
docker run --rm -i -v orca-copy:/pg alpine:3 tar -C /pg -xzf - < volume-...-pgdata-....tar.gz
docker run -d --name orca-copy --network none -v orca-copy:/var/lib/postgresql/data postgres:15.20-alpine
mkdir backup && docker exec orca-copy pg_dump -U <user> -d plane -Fc --no-owner --no-privileges > backup/database.dump
cp volume-...-uploads-....tar.gz backup/uploads.tar.gz
(cd backup && sha256sum database.dump uploads.tar.gz > SHA256SUMS)
docker rm -f orca-copy && docker volume rm orca-copy
```

## 2. Rehearse the upgrade

Anywhere with Docker, from a checkout of the new version:

```bash
docker build -t orca-new -f apps/api/Dockerfile.api apps/api
bash tools/upgrade-check/rehearse.sh ~/orca-backup-2026-01-31 orca-new
```

It ends with `PASSED` or `FAILED`. Deploy only after `PASSED`.

It compares every table over the columns both versions have, and reads every stored file in full through the new storage image. Columns that a version drops on purpose, and tables whose rows it corrects, are listed at the top of `compare.py`: review that list for each new version.

## 3. Go back

Migrations are not undone by deploying the old version. To go back, stop the app, deploy the old version, then load the backup into an **empty** database and an **empty** uploads volume:

```bash
docker exec -i plane-db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges --exit-on-error' < database.dump
docker run --rm -i -v <uploads volume>:/export alpine:3 tar -C /export -xzf - < uploads.tar.gz
```
