# Contributing

## Setup

Use Git, Bash, Node.js 24 and npm. Install dependencies with `npm install`.
The `prepare` script activates the local Husky hooks. Graphify must be
available on the hooks' `PATH`; see [Git hooks and Husky](docs/HUSKY.md) for
setup, details, and troubleshooting.

## Branches and commits

Create a `feature/<name>` or `bugfix/<name>` branch from an up-to-date
`develop`. Open a pull request back to `develop`; do not commit directly to
`develop` or `main`. The local pre-commit hook accepts only those two prefixes
with a non-empty name and also rejects detached HEAD.

Use [Conventional Commits](https://www.conventionalcommits.org/) for commit
messages, for example `feat: add flight controls` or `fix: correct turn rate`.
The local commit-message hook runs Commitlint, including for generated merge
and revert messages. See the [hook guide](docs/HUSKY.md#commit-messages) for
allowed types and formatting rules.

## Pull requests and review

Open a pull request with a short summary and the tests or checks performed.
The default template is for the pull request description; it does not
validate commit messages. Ensure the final squash commit message follows
Conventional Commits as well.

Request review from another maintainer, address review comments, and obtain at
least one independent approval before merging. These are team expectations,
not a claim that GitHub currently enforces an approval count. Follow any
stricter rules configured in the repository or organization.

Use these merge methods:

- `feature/*` -> `develop`: **Squash and merge**. Use the same approach for
  `bugfix/*` -> `develop`.
- `develop` -> `main`: **Create a merge commit**. The existing Protect main
  workflow checks that the source is `develop` in the same repository.

## Checks

Before committing, Husky runs staged-file checks followed by `npm run lint`.
Before pushing, it runs `npm test` and `npm run typecheck`. These local hooks
can be bypassed and do not replace GitHub rules or CI.

The CI workflow runs on pull requests and pushes to `main`. It installs
dependencies, runs tests and the build, uploads the build artifact, measures
logic coverage, and checks that coverage thresholds do not decrease. See
[Logic coverage](docs/COVERAGE.md) for the measured files and thresholds.
Review the CI result and resolve failures before merging.

The main CI job reports the status `checks`, previously named `test-build`.
Coordinate any rulesets that still require `test-build` before changing them.

For pull requests targeting `main` or `develop`, CI also runs a separate
headless Chromium smoke test after the existing checks succeed. It exercises
the locally served application, not a deployment preview. To run it locally:

```bash
npx playwright install chromium
npm run test:smoke
```

On Linux, if system libraries are missing, install them with
`npx playwright install-deps chromium`. The smoke suite supplements the Vitest
unit tests and uses SwiftShader for WebGL; it does not compare screenshots.

The separate security workflow runs CodeQL on `main` pushes and weekly, and
runs a production dependency audit weekly. These checks report findings and
are intended to remain outside required merge checks; verify actual rulesets
in GitHub settings.

## Manual release

There is currently no release automation in this repository. A maintainer can
publish a release manually:

1. Merge the reviewed release changes from `develop` to `main` using a merge
   commit. Verify the resulting `main` CI run succeeded.
2. Choose an unused version tag such as `v1.2.3` and prepare release notes
   summarizing the included changes.
3. In GitHub, open **Releases**, choose **Draft a new release**, and create
   the tag targeting the verified `main` commit.
4. Add the release notes, attach any intended artifacts manually, and publish
   the release. The CI `dist` artifact is not automatically attached to it.

## Code ownership

There is no CODEOWNERS file yet: no responsible users or teams have been
verified for automatic assignment. Revisit this when maintainers can provide
valid owners and agree which paths, such as `.github/`, they should review.
