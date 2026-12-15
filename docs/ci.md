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

## Vercel deployment

The CI workflow calls `.github/workflows/deploy.yml` only after `checks` succeeds. Internal pull requests to `main` or `develop` must also pass `browser-smoke`; a successful deployment receives a preview URL comment. A `develop` to `main` preview is the release review environment. Fork previews and a separate staging environment are not supported. Successful pushes to `main` deploy to production; other pushes do not deploy.

The deployment uses the same revision checked by CI. If a pull request changes or closes before the comment is posted, the stale comment is skipped. Deployment and comment failures fail the job. Vercel's Git deployments are disabled in `vercel.json`; ensure no separately configured Git integration or other automation deploys independently of CI.

### One-time administrator setup

1. Create or link a Vercel project and set its Node.js version to **24.x** in the project settings. The repository uses `.nvmrc` for CI and requires Node.js `>=24` in `package.json`.
2. Set the Vercel framework preset to Vite, build command to `npm run build`, and output directory to `dist` (also recorded in `vercel.json`).
3. Add repository Actions secrets named `VERCEL_TOKEN`, `VERCEL_ORG_ID`, and `VERCEL_PROJECT_ID`. Obtain the token from Vercel and the IDs from the project settings or the local `.vercel/project.json` created by `vercel link`. Never commit these values or `.vercel/`.
4. Confirm Vercel Git auto-deployment is disabled. A Hobby plan is suitable only when the project and its usage meet Vercel's non-commercial plan terms.

The checkout does not include ignored local `.env` files; `.vercelignore` also excludes `.env` and `.env.*` from deployment uploads. Do not commit environment files or embed their values into source or public assets. The workflow does not download Vercel environment files. Configure any separately required build-time environment values in Vercel, not in the repository; public client-side values must not contain secrets.

### Verify

- Open internal PRs against both target branches; after both checks pass, open the URL in each PR comment.
- Fail or cancel a required check and confirm that no deployment job starts.
- Push to `main`, confirm `checks` succeeds and verify the corresponding production deployment. Do not use a destructive test against production.
- Confirm Node.js 24.x and the three secret names in the respective service settings; secret values cannot be read back from GitHub.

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
