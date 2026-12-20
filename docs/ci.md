# Continuous Integration

This document describes the GitHub Actions CI workflow defined in `.github/workflows/ci.yml`.

## Overview

The workflow runs a single job named `checks`. It installs dependencies, runs code-quality checks, runs the tests, builds the project and uploads the build output as an artifact.

> **The job name `checks` must not be changed.** The GitHub ruleset that protects `main` references it as a required status check. Renaming the job would make the check appear as "missing" and block merging.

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
- `timeout-minutes: 10` stops a stuck job instead of letting it use runner minutes.
- `HUSKY: 0` is set at workflow level. It disables the Husky Git hooks in CI, because the workflow runs the checks as dedicated steps.

## Steps

| #   | Step                 | Command                      | Purpose                                              |
| --- | -------------------- | ---------------------------- | ---------------------------------------------------- |
| 1   | Checkout             | `actions/checkout@v4`        | Fetch the repository                                 |
| 2   | Set up Node.js       | `actions/setup-node@v4`      | Node version from `.nvmrc`, npm cache enabled        |
| 3   | Install dependencies | `npm ci`                     | Reproducible install from `package-lock.json`        |
| 4   | Lint                 | `npm run lint`               | ESLint                                               |
| 5   | Format check         | `npm run format:check`       | `prettier --check .`; fails if a file is unformatted |
| 6   | Test                 | `npm test`                   | Vitest                                               |
| 7   | Build                | `npm run build`              | Type check (`tsc --noEmit`) and `vite build`         |
| 8   | Upload artifact      | `actions/upload-artifact@v4` | Publishes `dist/` as the `dist` artifact             |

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
npm run lint
npm run format:check
npm test
npm run build
```

## Artifact

After a successful build, `dist/` is uploaded as an artifact named `dist`. It can be downloaded from the run summary page in GitHub.

## Cloudflare deployment

The site is a [Cloudflare Worker](https://developers.cloudflare.com/workers/static-assets/) that only serves static files, at `https://flying-around-the-globe.<subdomain>.workers.dev`. `<subdomain>` is the `workers.dev` subdomain of the Cloudflare account.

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

`tests/deployment-workflow.test.ts` evaluates the deployment conditions and runs the workflow's shell steps with fake commands. `tests/build-env.test.ts` checks that `.env` values do not reach the build.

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
- `docs/stories/01-ci-finomitas.md`: the story behind this workflow
- `docs/ideas/01-cicd-github-actions.md`: the original idea (Hungarian)
