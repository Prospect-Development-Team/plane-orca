# Local preview

Look at any branch on your own computer before it goes live: a feature, an upstream update or the next release. It runs the same setup as production (`docker-compose-orca.yml`), from images built like a release.

You need Docker (about 1.5 GB of free memory while it runs, more while it builds) and Bash; on Windows use Git Bash.

```bash
# The next release: what is on main now, with a copy of the production data
git fetch && bash tools/preview/preview.sh up origin/main ~/orca-backup

# Another branch, on an empty installation
bash tools/preview/preview.sh up feature/my-feature

# Remove the preview, its images and its data
bash tools/preview/preview.sh down
```

Then open <http://localhost:8095>. With a backup, sign in with your usual email and password; without one, create the first admin at <http://localhost:8095/god-mode/>.

- **Only committed work** is shown, because the images are built from git.
- **`up` starts over:** it replaces the last preview and its data.
- **It is shut off:** it opens on this computer only, cannot reach the internet and runs no scheduled jobs. So it sends no emails or webhooks, and sign-in through Google or GitHub does not work.
- **Another port:** `PREVIEW_PORT=8100 bash tools/preview/preview.sh up ...`

## The backup folder

Either of these works, and is only read:

- a folder made by [`backup.sh`](../upgrade-check/README.md) (`database.dump` and `uploads.tar.gz`);
- a folder with Coolify's volume archives (`...pgdata....tar.gz` and `...uploads....tar.gz`), made while the app was stopped. With several of each, the last one by name is used. If the database user is not found, set `DB_USER` to the value of `SERVICE_USER_DATABASE` in Coolify.

A backup holds all data: keep it private and never commit it. Run `down` when you are done, because the preview holds a copy.

To prove that an upgrade keeps every row and file, use [`tools/upgrade-check`](../upgrade-check/README.md) as well.
