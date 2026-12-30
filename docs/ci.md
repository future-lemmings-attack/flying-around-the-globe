# Continuous Integration

This document describes the GitHub Actions CI workflow defined in `.github/workflows/ci.yml`.

## Overview

The main job is `checks`. It installs dependencies, runs code-quality checks, runs the tests, builds the project and uploads the build output as an artifact. For pull requests to `develop` or `main`, `browser-smoke` then runs the Playwright tests in [four shards](#browser-test-shards). The `deploy` job is described under [Cloudflare deployment](#cloudflare-deployment).

> **The job name `checks` must not be changed.** The GitHub ruleset that protects `main` references it as a required status check. Renaming the job would make the check appear as "missing" and block merging.

## Browser test shards

The `smoke` job is a matrix of four runners. Their checks are called `browser-smoke (1)`
to `browser-smoke (4)`, and each runs `npm run test:smoke -- --shard=<n>/4`.
`fullyParallel` in `playwright.config.ts` lets Playwright share the single tests between
the shards, not whole files.

- The number after the slash must match the size of the matrix, or tests are left out
  without any error. `tests/deployment-workflow.test.ts` checks this.
- `fail-fast: false`: a failed shard does not cancel the others, so one run shows all failures.
- A shard is stopped after 30 minutes (`timeout-minutes`), the installation included.
- `deploy` needs every shard to succeed.
- No ruleset requires the browser checks, so there is no job that sums them up. If one
  becomes required, it has to be listed by its name with the shard number.

## Triggers

| Event          | Branches                  |
| -------------- | ------------------------- |
| `pull_request` | all                       |
| `push`         | `main` and `develop` only |

Pushes to feature and bugfix branches do not start a run on their own. Their CI run comes from the pull request, so an open PR is not checked twice (once for `push`, once for `pull_request`).

## Concurrency

```yaml
concurrency:
  group: ci-${{ github.workflow }}-${{ github.event.pull_request.number || github.ref }}
  cancel-in-progress: true
```

A new run cancels any older run of the same group, so only the latest commit of a PR or branch is checked. The group key is the PR number for pull requests and the ref for pushes.

## Permissions and limits

- `permissions: contents: read` gives the workflow read-only access to the repository (least privilege).
- `timeout-minutes` stops a stuck job instead of letting it use runner minutes: 10 for `checks`, 30 minutes for each browser test shard.
- `HUSKY: 0` is set at workflow level. It disables the Husky Git hooks in CI, because the workflow runs the checks as dedicated steps.

## Steps

| #   | Step                               | Command                              | Purpose                                                           |
| --- | ---------------------------------- | ------------------------------------ | ----------------------------------------------------------------- |
| 1   | Checkout                           | `actions/checkout`                   | Fetch the repository                                              |
| 2   | Set up Node.js                     | `actions/setup-node`                 | Node version from `.nvmrc`, npm cache enabled                     |
| 3   | Install dependencies               | `npm ci`                             | Reproducible install from `package-lock.json`                     |
| 4   | Earth lock check                   | `npm run check:earth:lock`           | Format of `earth-assets.lock.json`; the package is not downloaded |
| 5   | Lint                               | `npm run lint`                       | ESLint                                                            |
| 6   | Format check                       | `npm run format:check`               | `prettier --check .`; fails if a file is unformatted              |
| 7   | Test                               | `npm test`                           | Vitest                                                            |
| 8   | Select the production Earth assets | shell step with a condition          | Runs only in the [enabled release](#earth-release-switch)         |
| 9   | Build                              | `npm run build`                      | Type check (`tsc --noEmit`) and `vite build`                      |
| 10  | Upload artifact                    | `actions/upload-artifact`            | Publishes `dist/` as the `dist` artifact                          |
| 11  | Coverage                           | `npm run test:coverage`              | Writes the logic coverage to the run summary                      |
| 12  | Coverage ratchet                   | `scripts/check-coverage-ratchet.mjs` | Fails if a coverage threshold was lowered                         |

A failing step fails the job, and the later steps do not run.

### Node.js version and caching

`setup-node` uses `node-version-file: .nvmrc`, so the Node version is defined in one place for local development and CI. `cache: npm` caches the npm download cache based on `package-lock.json`.

### Format check and `.prettierignore`

`npm run format:check` runs `prettier --check .`. The `.prettierignore` file excludes folders that are generated or managed by tooling: `node_modules`, `dist`, `coverage`, `graphify-out`, `package-lock.json`, `.specify`, `.claude`, `.github/agents`, `.github/skills`, `.vscode`, `specs` and `CLAUDE.md`.

To fix formatting problems locally:

```bash
npx prettier --write <file>
```

## Running the checks locally

```bash
npm ci
npm run check:earth:lock
npm run lint
npm run format:check
npm test
npm run build
```

## Artifact

After a successful build, `dist/` is uploaded as an artifact named `dist`. It can be downloaded from the run summary page in GitHub.

## Cloudflare deployment

The site is a [Cloudflare Worker](https://developers.cloudflare.com/workers/static-assets/) that serves the static game and, on `/earth/*`, the private [Earth package](#earth-package-route), at `https://flying-around-the-globe.<subdomain>.workers.dev`. `<subdomain>` is the `workers.dev` subdomain of the Cloudflare account.

The CI workflow calls `.github/workflows/deploy.yml`, which publishes the `dist` artifact that `checks` produced in the same run. It does not build again.

| Event                                                 | Required jobs             | Result                                                     |
| ----------------------------------------------------- | ------------------------- | ---------------------------------------------------------- |
| Push to `main`                                        | `checks`                  | `wrangler deploy`: production                              |
| Pull request from this repository to `develop`/`main` | `checks`, `browser-smoke` | `wrangler preview`: a preview named `pr-<number>`          |
| Pull request from a fork or Dependabot, other push    | -                         | No deployment, because secrets are unavailable or unwanted |

- One shared API token deploys, so the commit author does not need a Cloudflare account.
- The preview URL stays the same for the whole pull request. It is posted as one comment that later runs update. Preview URLs are public.
- A deployment failure fails the deploy job and leaves the previous production version online. The deploy job is not a required check, so it does not block merging.
- Previews are not deleted when a pull request closes. Cloudflare removes the least recently updated one when the plan's limit is reached.
- The comment step edits the last comment of the `github-actions` bot. If another workflow starts commenting on pull requests, give the preview comment its own marker.

`wrangler.jsonc` configures the Worker. The Wrangler version is pinned in `WRANGLER_VERSION` in `deploy.yml` and is not a project dependency, so Dependabot does not update it.

### Earth package route

`worker/index.ts` reads the private R2 bucket `flying-around-the-globe-assets`. It only
reads; uploading belongs to the assets project. `run_worker_first` sends `/earth/*` to the
Worker; it passes every other request to the static files (`ASSETS`).

The checks of a `/earth/*` request run in this order:

| Condition                                     | Answer                              |
| --------------------------------------------- | ----------------------------------- |
| Method other than `GET` and `HEAD`            | 405 with `Allow: GET, HEAD`         |
| `Sec-Fetch-Site` missing or not `same-origin` | 403                                 |
| Too many requests of the IP address           | 429 with `Retry-After: 60`          |
| Path not on the list, or no bucket binding    | 404, without reading the bucket     |
| Object missing                                | 404                                 |
| Object found                                  | 200, without a body for `HEAD`      |
| The limiter or the bucket fails               | 503; details only in the Worker log |

- **Success** keeps the stored `Content-Type` and sends
  `Cache-Control: public, max-age=31536000, immutable`. Errors send `no-store`.
- **Allowed files:** `ALLOWED_KEY` in `worker/index.ts` lists them, in any `vX.Y.Z` folder.
  **A new file name in the package needs a change there.** The game chooses the version
  with `earth-assets.lock.json`, so a new version or a rollback needs no Worker change,
  but the folder must stay in the bucket.
- **Request limit:** 300 requests in 60 seconds for one IP address, from the
  [measured requests](performance-baseline.md#request-limit). Cloudflare counts per
  location and only approximately. A change needs both blocks of `wrangler.jsonc` and
  `LIMIT_PERIOD` if the period changes.
- **Bindings:** `EARTH_BUCKET` exists only in production. Bindings are not inherited by
  `previews`, so it has its own `RATE_LIMITER` with another `namespace_id`, and every
  Earth request of a preview that passes the checks gets 404.
- **Limits of the protection:** `Sec-Fetch-Site` can be forged outside a browser, and a
  player can save downloaded files. Browsers that do not send it (for example Safari
  before 16.4) get 403.

Tests: `tests/earth-worker.test.ts`, with replaced bindings and without Cloudflare access.
To check the configuration without deploying, run `npm run build`, then
`npx wrangler@<WRANGLER_VERSION> deploy --dry-run`.

### Build and deploy responsibilities

- **Build (`checks` job):** checks the code, selects the Earth asset source and
  creates one `dist` package per run. It gets no Cloudflare or R2 credentials, and
  neither do the tests.
- **Deploy (`deploy.yml`):** publishes the `dist` package of the same run. It does not
  build and does not select a source. Only this job gets the Cloudflare credentials.

If `checks` fails, for example because of an invalid Earth lock, nothing is deployed.

### Earth release switch

The GitHub Actions repository variable `EARTH_RELEASE_ENABLED` allows the production
Earth assets. **Keep it off until the Worker has been tested in production:** the
`/earth` route must already serve the package. A missing variable means off.

| Event             | Switch                | Asset source of the build                          |
| ----------------- | --------------------- | -------------------------------------------------- |
| Push to `develop` | any                   | `local`                                            |
| Pull request      | any                   | `local`; the smoke test uses `e2e/fixtures/earth/` |
| Push to `main`    | missing or not `true` | `local`; the game keeps `earth.png`                |
| Push to `main`    | `true`                | `remote`                                           |

Only the build step gets these variables:

| Variable                    | Enabled release | Every other run |
| --------------------------- | --------------- | --------------- |
| `VITE_EARTH_ASSET_SOURCE`   | `remote`        | `local`         |
| `VITE_EARTH_ASSET_BASE_URL` | `/earth`        | empty           |
| `VITE_EARTH_RESOLUTION`     | `4k`            | empty           |
| `VITE_EARTH_DEBUG`          | `false`         | empty (off)     |

- **`VITE_EARTH_DEBUG` has no effect on a build:** even `true` leaves the diagnostics out,
  see [Startup performance](startup-performance.md#before-you-change-it).
- **Two checks:** `ci.yml` selects the values, and `checkSource()` in
  `scripts/earth-server.ts` checks the event, the ref and the switch again before the
  build. Change both together. See [Asset source](earth-assets.md#asset-source).
- **Exact value:** use lowercase `true`. GitHub expressions ignore case, but
  `checkSource()` does not, so `TRUE` stops the build and nothing is deployed.
- **Changing the switch does not start a build.** The next push to `main`, or a re-run
  of a `main` run, uses the new value.
- **The game reads the source at startup:** only a `remote` build requests the five
  package files, and it does not start without them. A deployed `local` build requests
  only `earth.png`. See [Loading screen](loading-screen.md#the-earth-package).

### One-time administrator setup

1. Create a Cloudflare account and choose a `workers.dev` subdomain under **Workers & Pages**. Do not connect the Git repository there: it would deploy independently of CI.
2. On the **Account API tokens** page, create a token with the **Edit Cloudflare Workers** permissions, limited to this account.
3. In **Settings → Secrets and variables → Actions** on GitHub, add the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

Everyone with write access to the repository can use these secrets through a modified workflow.

### Runtime secrets

Everything in `dist/` is public, including the values of `VITE_` variables that the code uses. Never put secrets in them. Local `.env` files are ignored by Git, so CI never sees them.

The site has no server-side code yet. A feature that needs a secret API key must call it from Worker code: add a `main` entry to `wrangler.jsonc` with an `/api/...` route, and store the key in Cloudflare under the Worker's **Settings → Variables and Secrets**. Previews do not inherit production secrets; set them separately.

### Verify

- Check the configuration locally, without credentials: `npm run build`, then `npx wrangler deploy --dry-run`.
- Open a pull request to `develop` and open the URL in the preview comment. Repeat with a commit from another team member.
- After a push to `main`, open the URL printed by the deploy job.

`tests/deployment-workflow.test.ts` evaluates the deployment conditions, simulates the build variables for each event and switch value, and runs the workflow's shell steps with fake commands. `tests/build-env.test.ts` checks that `.env` values do not reach the build.

## Dependabot

`.github/dependabot.yml` checks the root npm dependencies and GitHub Actions weekly.
Version-update PRs target `develop` and use the `chore` Conventional Commits
prefix. npm version updates are limited to direct dependencies; `three` and
`vite` have separate groups. Transitive dependencies may change in the lockfile
when a direct dependency is updated.

Dependabot PRs use the existing CI and PR-title workflows and receive no
automatic merge or ruleset bypass. The `develop` ruleset must require at least
one approving review and the intended checks, including for Dependabot. The
current GitHub ruleset has zero required approving reviews; a repository
administrator must update it.

Dependabot security updates are a separate GitHub feature and must be enabled
in repository settings. They can update vulnerable transitive dependencies and
target the default branch rather than the configured version-update branch.
When `main` is the default branch, the existing `Protect main` workflow
accepts only PRs from `develop`, so a security fix must be carried through
`develop` rather than bypassing that protection. The non-default target
configuration does not customize security-update PR messages.

GitHub reads the Dependabot configuration from the default branch. The
configuration therefore takes effect after it reaches that branch; inspect
Dependabot's update logs and an actual PR to verify operation.

## Related files

- `.github/workflows/ci.yml`: the workflow
- `.github/dependabot.yml`: dependency update settings
- `.nvmrc`: Node.js version
- `.prettierignore`: files excluded from the format check
- [Other GitHub workflows](workflows.md): release, branch rules and security checks
- `docs/ideas/01-cicd-github-actions.md`: the original idea (Hungarian)
