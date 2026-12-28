# Fork Guidelines & Upstream Syncing Strategy

This repository is a [Plane CE](https://github.com/makeplane/plane) fork tailored for Prospect Development Team (PDT). To ensure that we can easily merge upstream updates from the main Plane repository with minimal merge conflicts, all developers and AI agents must adhere to the following principles.

---

## 1. What We Customized

Everything this fork adds to or changes in Plane. **Update this list in the same pull request** that adds, changes or removes a customization: it is what gets checked after every upstream sync.

The fork is on Plane **v1.5.3**. To see every changed file, compare with it: `git diff --stat v1.5.3 main` (get the tags with `git fetch https://github.com/makeplane/plane.git --tags`).

### Cycles

| Feature                        | What it does                                                                                                                    | Where                                                                                                    |
| :----------------------------- | :------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------- |
| Parallel cycles                | A project setting allows several active cycles at once and skips the date overlap check                                         | `ProjectCustomSettings.parallel_cycles`, `app/views/cycle/base.py`, project settings > Features > Cycles |
| Start and complete by hand     | Buttons in the cycle list and sidebar, with options to move unstarted work to In Progress and mark incomplete work as Completed | `components/cycles/cycle-start-stop-modal.tsx`, `app/serializers/cycle.py`                               |
| Auto-complete                  | A project automation ends cycles on their end date; without it a cycle stays current until someone completes it                 | `ProjectCustomSettings.cycle_auto_complete`, `components/automation/auto-cycle-complete-automation.tsx`  |
| Completed cycles stay editable | Only archived cycles are locked, in the app and in the public API                                                               | `app/views/cycle/`, `api/views/cycle.py`, the cycle layouts in `components/issues/issue-layouts/`        |
| Transfer work items            | Active cycles can be chosen as the target                                                                                       | `components/cycles/transfer-issues-modal.tsx`                                                            |
| Create from the dropdown       | A new cycle can be made while choosing one, and completed cycles are listed                                                     | `components/dropdowns/cycle/`, `packages/blocks/src/property-select/`                                    |

### Work items

| Feature                        | What it does                                                                                                                | Where                                                                                               |
| :----------------------------- | :-------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------- |
| Bulk operations                | Change state, priority, assignees, labels, cycle, modules, dates and subscription of many items, or archive and delete them | `components/issues/bulk-operations/`, `app/views/issue/bulk_operations.py`                          |
| Conventional commit labels     | A project automation sets the label from a title prefix such as `feat:` or `fix:`, also for existing items                  | `utils/conventional_commits.py`, `components/automation/auto-conventional-commit-automation.tsx`    |
| Default assignees              | A new item gets the assignees of your last item in that project                                                             | `app/serializers/issue.py`, `api/serializers/issue.py`                                              |
| Copy details                   | Copies the title and the plain-text description from every work item menu                                                   | `components/issues/issue-layouts/quick-action-dropdowns/helper.tsx`, `packages/utils/src/string.ts` |
| "Create more" keeps the values | The form stays filled in for the next work or intake item                                                                   | `components/issues/issue-modal/form.tsx`, `components/inbox/modals/create-modal/`                   |
| Dropdown text                  | Shows "Name +2" for several members or modules                                                                              | `components/dropdowns/member/`, `packages/blocks/src/property-select/`                              |

### Workspace states and labels for projects

| Feature                           | What it does                                                                                                                   | Where                                                                                                                     |
| :-------------------------------- | :----------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------ |
| Project states and project labels | Workspace settings pages that define them once for all projects. Everyone can read them, only workspace admins can change them | `app/urls/orca.py`, `app/views/project_state.py`, `app/views/project_label.py`, `store/project/custom-project-*.store.ts` |
| Shown and grouped                 | State and labels appear on the project cards, and projects can be grouped by label                                             | `components/project/`                                                                                                     |

### Branding and privacy

| Change                                                                       | Where                                                                                                      |
| :--------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------- |
| Prospect Development Team badge in the sidebar in place of the edition badge | `components/workspace/edition-badge.tsx`, `apps/web/public/plane-logos/pdt-logo.svg`                       |
| Billing page hidden                                                          | `components/settings/workspace/sidebar/`, `packages/constants/src/settings/workspace.ts`                   |
| No telemetry, and no star, sales, forum, customer logo or legal links        | `license/models/instance.py`, `apps/web/app/root.tsx`, `apps/admin/`, `components/auth-screens/footer.tsx` |

### Database

All custom tables are separate from Plane's own: `ProjectCustomSettings`, `ProjectState`, `WorkspaceProjectStateSettings`, `ProjectStateProperty`, and the matching project label tables, in `db/models/project_custom_settings.py`, `project_state.py` and `project_label.py`. Their migrations are `db` 0122 to 0129 and `license` 0007; 0130 joins them with upstream's.

### Operations

| Part                                             | Where                                                                                                                                   |
| :----------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- |
| Production setup for Coolify                     | [`docker-compose-orca.yml`](./docker-compose-orca.yml); settings in the [README](./README.md)                                           |
| Checks, releases and deployment                  | `.github/workflows/ci.yml`, `release.yml`, `pr-title.yml`, `copyright-check.yml`. Upstream's own workflows are removed and stay removed |
| Local preview of any branch                      | [`tools/preview`](./tools/preview/README.md)                                                                                            |
| Backup, and proof that an upgrade keeps all data | [`tools/upgrade-check`](./tools/upgrade-check/README.md)                                                                                |
| Moving a workspace between Plane installations   | [`tools/migration`](./tools/migration/README.md)                                                                                        |

Paths starting with `components/` or `store/` are in `apps/web/`; `app/`, `api/`, `db/`, `license/` and `utils/` are in `apps/api/plane/`. The tests are `test_orca_features_app.py`, `test_cycle_write_fields_app.py` and `test_cycle_patch_completed_api.py` in `apps/api/plane/tests/contract/`, and the tests beside the dropdowns in `packages/blocks`.

---

## 2. Customization Architecture Guidelines

### A. Non-Destructive Branding (CSS/Asset Overrides)

Instead of deleting or rewriting imports in Plane's core React files:

- **Brand Icon Components**: Main branding SVG assets are compiled as React components in:
  - `packages/blocks/src/icons/brand/plane-logo.tsx` (Contains the main logo `PlaneLogo`)
  - `packages/blocks/src/icons/brand/plane-lockup.tsx`
    _Guidelines_: Do not edit the imports in core layouts. To change a logo, change the SVG inside these two files. They are still upstream's today.
- **Public Assets & Icons**: Public files and favicons are stored in:
  - `apps/web/public/plane-logos/`
  - `apps/web/public/icons/`
  - `apps/web/public/favicon/`
- **Styling overrides**: Target default CSS rules in `apps/web/styles/` or inject custom classes.
- **Design Cohesion**: Always reuse existing UI components (primitives from `@makeplane/propel`, composites from `@plane/blocks`), layouts, utility classes, and styling themes. Avoid writing separate or ad-hoc custom designs/stylesheets that deviate from the repository's current structure.

### B. "Wrapper" Architecture for Extra Features (The Sidecar Approach)

Rather than hacking core Django APIs or the React Router layouts:

- **UI Customization**: Keep shared components focused in `@plane/blocks` (`packages/blocks`) with unit tests beside them.
- **External Sidecar Services**: Develop new logic (e.g., custom automation, notifications, AI schedulers) as separate microservices.
- **API & Webhooks Integration**: Integrate sidecars with Plane strictly using Plane's REST APIs (handled via `apps/api/`) and Webhooks (configured in-app or via settings).
- **Loose Coupling**: Keep `apps/api/plane` and `apps/web` as close to upstream as possible.

### C. Feature Toggles & Feature Deactivation

The golden rule of customizing a platform fork: **Disable, don't destroy.**

- **Backend Settings**: Managed in `apps/api/plane/settings/common.py`.
- **Frontend Env Variables**: Frontend apps (e.g., `apps/web`, `apps/admin`) use Vite, so environment variables are prefixed with `VITE_` (see `apps/web/.env.example`).
- **UI Elements**: If you want to remove a feature (like default "Plane AI" or "Analytics"), hide it by modifying CSS/Tailwind rules or setting React display conditions instead of deleting component files.
- **Backend & DB Schemas**: Never delete database migration files (django migrations) or drop tables from the database to remove a feature. Doing so will permanently corrupt the database schema mapping, preventing you from running future database migrations when upgrading upstream Plane versions.

### D. Database Schema & Migration Safety

Modifying core database tables directly leads to catastrophic migration conflicts during upstream syncs:

- **JSON Metadata Fields**: If a core model (like `Issue` or `Workspace`) supports custom metadata/extra fields via a JSON field, utilize that first.
- **Relational Sidecar Tables**: If schema changes are required, design a new table/model linked via a one-to-one or foreign key relation (as `ProjectCustomSettings` does) rather than modifying the core models directly.
- **Namespace Migrations**: Ensure custom Django migrations do not conflict with upstream numbering.

### E. API Endpoint Routing & Custom Namespaces

- **Routing Namespace**: Register custom routes in `apps/api/plane/app/urls/orca.py`, under the `orca/` prefix (`/api/orca/workspaces/...`), so they never collide with new upstream endpoints.

### F. Docker & Compose Overrides

- **Override Configurations**: Use `docker-compose.override.yml` for adding custom local services, environment setups, or mapping volumes. Avoid committing changes to the primary `docker-compose.yml` unless the core architecture itself changes.

---

## 3. Monorepo & Tooling Standards

### A. Monorepo Dependency Management (PNPM Catalogs)

To avoid dependency hell and package mismatches:

- **Internal Packages**: Reference monorepo-internal packages using `workspace:*` (e.g., `@plane/blocks`, `@plane/types`).
- **External Dependencies**: Use PNPM Catalogs syntax (`catalog:`) for shared external packages (defined in `pnpm-workspace.yaml`), ensuring all monorepo workspaces resolve to the exact same version.

### B. Formatting & Linting

All custom code must pass validation before commits or merges:

- **Frontend**: Format using `oxfmt` (`pnpm fix:format`) and lint using `oxlint` with shared config (`.oxlintrc.json`). Avoid introducing lint bypasses unless strictly justified.
- **Backend (Python)**: Format and lint using `ruff` (configured in `apps/api/ruff.toml` with `line-length = 120` and double quotes).
- **Token Efficiency (Agents)**: Agents must **never** run heavy validation commands (e.g. full workspace type-checks, builds, or database migrations) directly in the workspace. They must provide the commands for developers to run locally.

### C. License & Copyright Header Compliance

The Plane codebase enforces copyright headers. When creating new Python, TS, or TSX files, verify/apply headers:

- **Python files**:
  ```bash
  addlicense -v -f COPYRIGHT.txt -ignore "**/migrations/**" $(git ls-files '*.py')
  ```
- **TypeScript files** (run on a specific package folder to avoid crashing OS processes):
  ```bash
  addlicense -v -f COPYRIGHT.txt -ignore "**/*.config.ts" -ignore "**/*.d.ts" $(git ls-files 'packages/<package-name>/*.ts')
  ```

### D. Documentation & Comments

To maintain a clean and maintainable codebase:

- **JSDoc/Docstring Formats**: Write clear, easy-to-understand JSDoc comments or docstrings for all modifications. Ensure they match existing codebase formats (e.g. using `@description`, `@param`, `@returns` structures).
- **Preserve Existing Documentation**: Never delete or omit existing JSDoc comments/docstrings when refactoring or modifying code.
- **Guidance for Agents & Users**: Clearly comment custom overrides, sidecar functions, and parallel cycle changes to guide subsequent developers and AI agents on what was done and why.

---

## 4. Git, Release & Deployment Workflow

There is one long-lived branch, **`main`**. Merging into it deploys nothing. Production changes only when the release pull request is merged.

| Step           | What you do                                                                         | What happens by itself                                                                                                                                 |
| :------------- | :---------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Work**    | Branch off `main`, commit, open a pull request into `main`                          | Title, format, lint and license header checks                                                                                                          |
| **2. Merge**   | Squash and merge                                                                    | The images of the changed apps are built as a check. Release Please adds a change users notice to the open **release PR** `chore(main): release X.Y.Z` |
| **3. Preview** | Run `main` on your computer with a copy of the production data and click through it |                                                                                                                                                        |
| **4. Release** | Merge the release PR                                                                | The version is tagged, its images are built and published, and Coolify deploys production                                                              |

`upstream` is an untouched copy of the official Plane code. Never commit to it.

### Step 1: Work on a branch

```bash
git switch main && git pull
git switch -c feature/your-custom-feature
```

Keep commits small. Commits and pull request titles follow [Conventional Commits](https://www.conventionalcommits.org): `type(orca): summary`, in lower case, as an instruction ("add", not "added"), without a full stop, up to 72 characters.

The title of the pull request decides the next version, so **choose the type by what changes for the people who use Orca**, not by how much work it was:

| Type       | Use when                                                                                  | Next version           |
| :--------- | :---------------------------------------------------------------------------------------- | :--------------------- |
| `feat`     | Users can do something new, or an upstream version is merged                              | Minor (1.6.0 to 1.7.0) |
| `fix`      | Something in the running app was wrong or unsafe and now works, security updates included | Patch (1.6.0 to 1.6.1) |
| `perf`     | The same, but faster or lighter                                                           | Patch                  |
| `style`    | Only the look changes; use `style(orca-ui)` for branding                                  | Patch                  |
| `revert`   | An earlier change is taken back                                                           | Patch                  |
| `refactor` | The code changes, the behavior does not                                                   | None                   |
| `docs`     | Only documentation                                                                        | None                   |
| `test`     | Only tests                                                                                | None                   |
| `ci`       | Workflows, releases and deployment                                                        | None                   |
| `build`    | Dockerfiles and dependencies, without a fix users need                                    | None                   |
| `chore`    | Everything else: tools, scripts and housekeeping                                          | None                   |

- **None** means that it does not ask for a release and is not in the changelog. It goes live with the next one. The highest type since the last release decides the version.
- **Breaking change:** add `!`, as in `feat(orca)!: ...`, when someone has to do something for the new version to work, such as a new required setting. This gives a major version (1.6.0 to 2.0.0).
- **Several kinds in one pull request:** split it, or use the type highest in the table.
- **Wrong type already merged:** add this to the description of that merged pull request. Release Please corrects the version on the next merge into `main`:
  ```text
  BEGIN_COMMIT_OVERRIDE
  ci(orca): the corrected title
  END_COMMIT_OVERRIDE
  ```

`pr-title.yml` checks the form, and that `feat`, `fix`, `perf` and `style` really change the running app.

### Step 2: Open and merge the pull request

Give it a title with a prefix from the table and fill in the template. When the checks are green, use **Squash and merge**. Upstream syncs are the exception (see below).

### Step 3: Preview before a release

```bash
git fetch && bash tools/preview/preview.sh up origin/main <backup folder>
```

Open <http://localhost:8095>, look at what changed, then run `bash tools/preview/preview.sh down`. The same command shows any other branch. See [`tools/preview`](./tools/preview/README.md).

If the release has database migrations, also run the rehearsal in [`tools/upgrade-check`](./tools/upgrade-check/README.md), and take a fresh backup just before you release.

### Step 4: Release

Merge the open release PR with **Squash and merge**. `release.yml` then:

1. tags the version and creates the GitHub release;
2. builds the six images from that tag and publishes them as `:latest`, `:vX.Y.Z` and `:X.Y.Z`;
3. tells Coolify to deploy production, and waits until it has finished.

To deploy a released version again, run the **Release** workflow by hand and enter its version, such as `v1.6.0`. Going back to an older version does not undo its database migrations: restore the backup as [`tools/upgrade-check`](./tools/upgrade-check/README.md) describes.

**Coolify settings of the production app:** branch `main`, compose file `docker-compose-orca.yml`, `TAG` set to `latest`, and automatic deployment **off**, so only a release deploys.

---

## 5. Upstream Syncing

Syncs are done by hand, whenever a new official Plane version is worth taking.

1. Get the new version and start a branch from `main`:
   ```bash
   git remote add upstream https://github.com/makeplane/plane.git # only the first time
   git fetch upstream --tags
   git switch main && git pull
   git switch -c sync/upstream-vX.Y.Z
   git merge vX.Y.Z
   ```
2. Resolve the conflicts. Keep every customization of [section 1](#1-what-we-customized), and keep upstream's workflows deleted. If both sides added migrations, add a merge migration (`makemigrations --merge`).
3. Go through section 1 and check each customization. Run the type check, builds and API tests.
4. Rehearse the upgrade with a backup (`tools/upgrade-check`) and look at it in a preview (`tools/preview`).
5. Open a pull request into `main` titled `feat(orca): sync upstream vX.Y.Z`, and merge it with **Create a merge commit**. Never squash a sync: that drops upstream's history, and the next sync would bring back every conflict.
6. Update the Plane version in section 1, and the untouched copy: `git push origin "vX.Y.Z^{commit}:refs/heads/upstream"`.
