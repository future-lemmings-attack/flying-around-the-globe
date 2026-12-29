# Other GitHub workflows

The main workflow and the deployment are described in [Continuous Integration](ci.md).
This document covers the others in `.github/workflows/`.

| File                      | Runs on                              | Purpose                                  |
| ------------------------- | ------------------------------------ | ---------------------------------------- |
| `pr-title.yml`            | Pull request to `develop`            | The title follows Conventional Commits   |
| `protect-main.yml`        | Pull request to `main`               | Only `develop` can be merged into `main` |
| `release.yml`             | Push of a tag that starts with `v`   | Publishes a GitHub release               |
| `codeql.yml`              | Push to `main`; Mondays at 03:17 UTC | Security checks                          |
| `startup-performance.yml` | Started by hand                      | Measures the startup                     |

A failed check blocks merging only if the ruleset of the target branch in the GitHub
settings requires it.

## Pull request title: `pr-title.yml`

With squash merge the title becomes the commit message on `develop`. The check also runs
when the title is edited, so after a failure correct the title; no new commit is needed.
The allowed types are in the workflow and in the [README](../README.md#commit-messages).
Keep the list the same as in Commitlint.

## Protecting `main`: `protect-main.yml`

The `check-source-branch` job fails unless the source branch is `develop` in this
repository. A branch named `develop` in a fork is rejected too. If it fails, open the pull
request to `develop` instead.

## Release: `release.yml`

The steps for the maintainer are in the [README](../README.md#releases). The workflow:

1. `scripts/validate-release-tag.mjs` checks the tag. It must have the form `vX.Y.Z` and
   match `version` in `package.json`.
2. It installs, tests and builds the tagged commit.
3. It creates the release with generated notes and `dist.zip`.

The release does not deploy anything; a push to `main` does that. Its build also does not
get the variables of the [Earth release switch](ci.md#earth-release-switch), so `dist.zip`
always has the `local` Earth source.

| Message                                          | What to do                                                                  |
| ------------------------------------------------ | --------------------------------------------------------------------------- |
| `Invalid release tag …`                          | Use the form `v1.2.3`, without leading zeros or a suffix.                   |
| `Release tag … does not match package version …` | Tag the commit that has the right version, or correct `package.json` first. |

## Security checks: `codeql.yml`

- **`codeql`** analyses the code on every push to `main` and weekly. The findings are on
  the **Security** tab of the repository.
- **`npm-audit`** runs only on the weekly schedule. It runs `npm audit --omit=dev`, so it
  covers only production dependencies. The report is in the run summary, and the job fails
  if there is a vulnerability.

Fix a vulnerable dependency in a pull request to `develop`. [Dependabot](ci.md#dependabot)
often opens one.

## Startup measurement: `startup-performance.yml`

Start it on the **Actions** tab with **Run workflow**; GitHub offers this only when the file
is on the default branch. It runs `npm run test:perf` with the sample package. The reports are in
the log of the last step, see [Startup performance](startup-performance.md).
