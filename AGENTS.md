# Agent Development Guide

## Commands

- `pnpm dev` - Start all dev servers (web:3000, admin:3001, space:3002, live:3100); the API runs in Docker via `docker-compose-local.yml` on :8000
- `pnpm build` - Build all packages and apps
- `pnpm check` - Run all checks (format, lint, types)
- `pnpm check:lint` - OxLint across all packages
- `pnpm check:types` - TypeScript type checking
- `pnpm fix` - Auto-fix format and lint issues
- `pnpm turbo run <command> --filter=<package>` - Target specific package/app

## Code Style

- **Imports**: Use `workspace:*` for internal packages, `catalog:` for external deps
- **TypeScript**: Strict mode enabled, all files must be typed
- **Formatting**: oxfmt, run `pnpm fix:format` (Frontend); Ruff is configured for Python formatting (`line-length = 120`, double quotes).
- **Linting**: OxLint with shared `.oxlintrc.json` config (Frontend); Ruff is used for Python linting (`E`, `F` rules) under `apps/api/`.
  - _Weighing Suppressions vs. Fixes_: Always prioritize fixing the root cause of lint warnings/errors (e.g. converting `div role="button"` to semantic `<button>` elements, or writing proper typescript types).
  - _Suppression Escape Hatch_: Use `eslint-disable` (specifically inline `eslint-disable-next-line` along with standard accessibility helpers) only as a last resort if resolving the root issue introduces high regression risks (such as breaking CSS layouts) or if changing HTML tag structures increases the surface area for merge conflicts when syncing with the upstream repository. Never use file-wide disables when a line-specific override suffices.
- **Naming**: camelCase for variables/functions, PascalCase for components/types
- **Error Handling**: Use try-catch with proper error types, log errors appropriately
- **State Management**: MobX stores live in each app's `store/` folder (`apps/web/store`, `apps/space/store`, `apps/admin/store`); stores shared across apps go in `packages/shared-state`
- **Testing**: All features require unit tests, use existing test framework per package
- **Components**: Build shared components in `@plane/blocks` with unit tests beside them; take primitives from `@makeplane/propel`
- **Copyright Headers**: All new Python/TS/TSX files must include the standard copyright header via `addlicense` (see [COPYRIGHT_CHECK.md](./COPYRIGHT_CHECK.md)).
- **Documentation & Comments**: Write clear, easy-to-understand JSDoc comments or docstrings for all modifications. Ensure they match existing codebase formats (e.g. using `@description`, `@param`, `@returns` structures). Never delete or omit existing JSDoc comments/docstrings when refactoring or modifying code. Always comment custom overrides, sidecar functions, and parallel cycle changes clearly to guide subsequent developers and AI agents.

## Fork & Customization Strategy

All changes must follow the upstream compatibility model detailed in [FORK.md](./FORK.md):

- **Upstream Syncing**: Never commit custom logic or branding changes directly to the `upstream` branch. As an agent, always read and explicitly verify [FORK.md](./FORK.md) before implementing changes.

- **Non-Destructive Branding**: Do not rewrite React component imports for logos/assets. Instead, use asset overrides or inject custom CSS.
  - Logo SVG react components are located in [packages/blocks/src/icons/brand](./packages/blocks/src/icons/brand) (`plane-logo.tsx`, `plane-lockup.tsx`).
  - Public branding assets are located in [apps/web/public/plane-logos](./apps/web/public/plane-logos).
  - _Design Cohesion_: As much as possible, reuse existing components, styles, and themes (from `@makeplane/propel` and `@plane/blocks`) to align with the repository's current structure. Avoid creating separate or ad-hoc custom designs that disrupt theme consistency.

- **Wrapper Architecture**: Implement large/complex custom features as external sidecars/services, communicating with Plane via REST APIs and Webhooks.
- **Feature Toggles**: Disable unwanted core features using config or `.env` flags instead of deleting code blocks. Note that the frontend is a Vite-based react app, and env variables must be prefixed with `VITE_`.
  - _UI_: Hide unwanted elements using CSS or React display conditions.
  - _Backend_: NEVER delete database migration files or drop core tables directly to disable a feature.
- **Database Schema**: Do not modify core database tables. Prefer storing metadata in JSON fields or creating a separate relational sidecar model (as `ProjectCustomSettings` does) to avoid migration conflicts.
- **Custom API Routes**: Register custom endpoints in `apps/api/plane/app/urls/orca.py` under the `orca/` prefix rather than modifying standard Plane route registries directly.
- **Versioning**: Release Please sets the version, tag and changelog of the fork (`package.json`, `v1.6.0`); never tag by hand. The Plane version the fork is on is named in section 1 of FORK.md (`package.json` files can lag behind upstream's tag).
- **Commit Prefixes**: Use standard Conventional Commit prefixes with `orca` scoping to enable accurate release-please version bumping and changelog grouping:
  - `feat(orca): [short description]` — Custom features, integrations, or sidecars. (Minor bump)
  - `fix(orca): [short description]` — Bug fixes for custom code. (Patch bump)
  - `style(orca-ui): [short description]` — Branding, logo, or color changes.
  - `style(orca): [short description]` — Custom UI spacing or style improvements.
  - `docs(orca): [short description]` — Documentation updates.
  - `chore(orca): [short description]` — Development setup and dependency management.
  - `refactor(orca): [short description]` — Code refactoring or cleanup.
- **Atomic Commits**: Keep edits small and write semantic, isolated commits to make merging upstream updates easier.

## Token Efficiency & Command Guidelines

- **Always Prefer Local Execution**: To conserve token usage and maintain developer control, **never** run commands that generate large volumes of terminal output or perform heavy processing (e.g., `pnpm check`, `pnpm check:types`, `pnpm build`, full tests, or django database migrations) directly through the agent context or as background tasks.
- **Provide Actionable Commands**: Instead, the agent must list the exact commands and instructions clearly for the developer to run locally.
- **Database Migrations**: When database schema updates are made, always remind the developer of the exact commands needed to generate and apply them. They must run `makemigrations` first to build the files, then `migrate` to apply them (e.g., `docker compose exec api python manage.py makemigrations && docker compose exec api python manage.py migrate` or `python3 apps/api/manage.py makemigrations && python3 apps/api/manage.py migrate`).
- **Components**: Primitives come from the published `@makeplane/propel` npm package (`@makeplane/propel/components/*`, `elements/*`, `icons`); composite/Plane-specific components live in `@plane/blocks` (`packages/blocks`, subpath imports only, e.g. `@plane/blocks/toast`)

## Backend dependencies (uv)

`apps/api` dependencies are managed with [uv](https://docs.astral.sh/uv/): declared in `apps/api/pyproject.toml`, pinned in `apps/api/uv.lock` (commit both). Groups: `dev` and `test` (installed by default; they use `psycopg-binary`), `production` (gunicorn + the source-built `psycopg-c`; production image and migration-check only). Lint config lives in `apps/api/ruff.toml`.

- uv must be exactly the `required-version` in `apps/api/pyproject.toml` (`uv self update <version>`); bump it together with the uv image in both Dockerfiles
- Set up a local env: `cd apps/api && uv sync`
- Inside the dev/test containers, always pass `--inexact` (`uv sync --inexact`): uv targets the image's system Python there, and an exact sync would uninstall pip
- Add/upgrade a dependency: `uv add <pkg>==<version>` (or `--group test`/`--group dev`), or edit `pyproject.toml` and run `uv lock`
- Run tools: `uv run python manage.py ...`, `uv run ruff check .`

## Migrations

- Generate migrations with `uv run python manage.py makemigrations <app> -n <name>`. The command also rewrites `apps/api/migrations_lockfile.txt`; commit it with the migration and never edit it by hand
- A merge conflict in the lockfile means another PR added a migration to the same app first: merge `main`, delete your migration, and run `makemigrations` again
- CI of this fork does not check the lockfile against the migration graph: check it before you open the PR

## Backend tests (Docker)

The Django/pytest suite for `apps/api` runs in an isolated stack defined by `docker-compose-test.yml` at the repo root.

Prereq (once): `./setup.sh` — generates `apps/api/.env` from `.env.example`.

- Full suite: `docker compose -f docker-compose-test.yml up --build --abort-on-container-exit --exit-code-from api-tests`
- Subset: `docker compose -f docker-compose-test.yml run --rm --build api-tests pytest -m unit`
- Teardown: `docker compose -f docker-compose-test.yml down -v`

See `apps/api/tests/RUNNING_TESTS.md` for the full walkthrough and troubleshooting; see `apps/api/plane/tests/TESTING_GUIDE.md` for test conventions and fixtures.

## Translations

Strings live in `packages/i18n/src/locales/<lang>/<namespace>.json`; `en` is the source of truth and every locale must have the same keys. Use the `translate` skill when changing locale files, and run `pnpm --filter=@plane/i18n sync:check` (CI of this fork does not).

### Hardcoded strings

`pnpm --filter=@plane/i18n check:hardcoded` (run it yourself, CI of this fork does not) fails on user-facing strings bypassing `t()` in `apps/web`, `apps/admin`, `apps/space` or `packages/*` (JSX text, attributes such as `placeholder`/`title`/`label`, and object props such as `title`/`message`/`description`). It compares the PR's changed files, taken together, with their versions on the base branch, so existing strings, moved or renamed files and removed strings never fail it. Rewording an existing hardcoded string counts as adding one.

- For a string that must not be translated (a standalone product name such as `Wiki` or `Argus`, code samples), add `// i18n-ignore: <reason>` on the same line or on a comment-only line directly above (inside JSX children use `{/* i18n-ignore: <reason> */}`: a bare `//` there is text that renders on screen, and the check does not honour it). A marker covers one string: on a line with several, it covers none, so put each string that must not be translated on its own line. A product name inside a sentence still goes through `t()`; keep it untranslated via the Do-Not-Translate glossary in the `translate` skill. The reason is required: a marker without one is not honoured.
- For a string that should be translated but cannot be in this PR (a hotfix, copy that is not final), a maintainer adds the `i18n-hardcoded-ok` label. The check then lists the new strings as a warning and passes. Do not use `i18n-ignore` for this: it hides the string from the cleanup report.
- `pnpm --filter=@plane/i18n hardcoded:check` prints the remaining hardcoded strings by package.

## Pull requests

Open PRs against `main`, with a Conventional Commit title. Squash and merge them, except upstream syncs, which need a merge commit. Merging into `main` deploys nothing; merging the release PR deploys production (see [FORK.md](./FORK.md), section 4). When a change adds or changes a customization, update section 1 of FORK.md in the same PR. New `.py`, `.ts` and `.tsx` files need the `COPYRIGHT.txt` header (checked in CI, see `COPYRIGHT_CHECK.md`).
