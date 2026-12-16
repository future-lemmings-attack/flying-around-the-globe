# Git hooks and Husky

This guide describes the repository's existing local Git checks. They help catch
problems early, but can be bypassed and do not replace server-side branch
protection or CI.

## Setup

Use Git, Bash, Node.js 24 and npm. Graphify must also be available on the
`PATH` seen by Git hooks; see the [README](../README.md) for its installation.
From the repository root, install the dependencies, including development
dependencies:

```sh
npm install
```

The `prepare` script runs `husky`, configuring Git to use Husky's hook
dispatchers. The project keeps its hook scripts in `.husky/`. To check the
installation, run:

```sh
git config --get core.hooksPath
npm run prepare
git config --get core.hooksPath
```

After preparation, the hook path should be `.husky/_`. If it is not, check the
installation output and Git configuration. If hooks do not run, make sure
`HUSKY=0` is not set in the hook environment, and run `npm run prepare` again.
Graphify's `graphify --help` checks that the command is available in your
current shell; a Git client started in a different environment may have a
different `PATH`.

## Hook overview

| Hook            | When                                                       | Checks and failure effect                                                                                                                        |
| --------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pre-commit`    | Before a commit                                            | Checks the branch, runs staged-file checks, then lints the project. A failure blocks the commit.                                                 |
| `commit-msg`    | After the message is prepared, before the commit completes | Commitlint checks the message. A failure blocks the commit.                                                                                      |
| `post-checkout` | After checkout                                             | On branch checkout, refreshes the Graphify graph. A failure returns an error, but checkout has already happened. File checkout does not refresh. |
| `pre-push`      | Before a push                                              | Runs tests, then type checking. A failure blocks the push.                                                                                       |

## Branch names

Commits are allowed only on branches beginning with `feature/` or `bugfix/`
followed by a non-empty name. Git's own branch-name restrictions also apply;
the hook does not impose a ticket format or a lowercase-only suffix. Direct
commits on `main` and `develop`, other prefixes, and detached HEAD are blocked
before the quality checks run.

| Accepted                      | Rejected                                       |
| ----------------------------- | ---------------------------------------------- |
| `feature/user-authentication` | `main`                                         |
| `feature/PROJ-123-login`      | `develop`                                      |
| `bugfix/invalid-api-response` | `hotfix/api-error`                             |
| `bugfix/PROJ-456-validation`  | `fix/login`                                    |
|                               | `feature/` (empty suffix; also invalid to Git) |

Check `git branch --show-current` if a commit is blocked. Switch to an existing
allowed branch or create one, for example `git switch -c feature/my-change`,
then retry. An empty result can indicate detached HEAD.

## Commit messages

The `commit-msg` hook runs `npx --no-install commitlint --edit "$1"` against the
message file using the conventional Commitlint configuration. The header uses
the [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/)
format:

```text
<type>(<optional scope>): <description>
```

Allowed types are `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`,
`refactor`, `revert`, `style`, and `test`. The type must be lowercase; the
description must be non-empty, must not end in a period, and must not use
sentence-case, start-case, PascalCase, or uppercase. The header is limited to
100 characters. Body and footer lines are limited to 100 characters; a missing
blank line before either produces a warning. A breaking change can be marked
with `!` after the type or scope, or with a `BREAKING CHANGE:` footer.

Accepted examples:

```text
feat(auth): implement login functionality
fix(api): handle invalid response
chore: configure husky and commitlint
feat(api)!: update response structure
```

Rejected examples:

```text
feature: add login
fix:
Fix: correct behavior
fix: Correct behavior
fix: correct behavior.
Merge branch 'example'
```

Default Commitlint ignores are disabled, so generated merge and revert messages
are checked too. If a message is rejected, read the reported rule, edit the
message, and retry the commit. To check a proposed single-line message without
committing:

```sh
printf '%s\n' 'feat: add a feature' | npx --no-install commitlint
```

## Commit checks: staged files and lint

On an allowed branch, `pre-commit` first runs `npx lint-staged`. For staged
JavaScript and TypeScript files, it runs `eslint --fix` and then
`prettier --write`; for staged JSON, Markdown, and CSS files, it runs
`prettier --write`. These commands can modify the staged content. Review the
result with `git diff --cached`.

Only if staged checks succeed, the hook runs `npm run lint` (`eslint .`) over
the project, so an error in an unstaged file can also block a commit. Read the
reported errors, fix them, stage the intended changes, and retry. Run
`npm run lint` separately to diagnose whole-project lint failures. If
lint-staged itself fails, inspect its output and correct the affected files
before retrying.

The hook prints a `pre-commit:` line before each step (branch check,
lint-staged, project lint) and `pre-commit: all checks passed.` at the end, so
the terminal shows which check is running or failed.

## Push checks: tests and types

`pre-push` runs `npm test` (`vitest run`) first. If tests fail, it reports the
failure and does not run the next check or push. Otherwise it runs
`npm run typecheck` (`tsc --noEmit`); a type-check failure also blocks the push.
Run the failing command separately, fix the reported errors, and retry the
push. A successful test run alone does not mean type checking passed.

The hook prints `pre-push: running tests (npm test)...` and
`pre-push: running typecheck (npm run typecheck)...` before each step, and
`pre-push: all checks passed, pushing.` on success. A failed type check reports
`Push blocked: typecheck failed.`

## Graphify on checkout

For a branch checkout, including `git switch`, creating a branch, or switching
between branches at the same commit, `post-checkout` runs:

```sh
graphify update . --force
```

The hook prints progress and success or failure messages. It skips file-only
checkout. The update rebuilds the local code graph from the current working
tree; `--force` permits saving a smaller graph after source files are removed.
Semantic reprocessing of documents and images requires a separate Graphify
update.

If Graphify is missing, install it as described in the README and ensure it is
on the hook's `PATH`. If the update fails, inspect the error and fix its cause.
In either case, the branch switch has **already occurred**, even if Git reports
an error. Confirm with `git branch --show-current`, then rerun
`graphify update . --force` from the repository root.
