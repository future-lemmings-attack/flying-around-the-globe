# Security Checks: Verification and Operations

## Prerequisites

- GitHub Actions and CodeQL code scanning must be available and enabled for the repository. Configure CodeQL advanced setup rather than a conflicting default setup.
- A maintainer must be able to inspect workflow runs, security results, and repository rulesets.

## Validate

1. Inspect `.github/workflows/codeql.yml`: the main push and weekly schedule start CodeQL; the schedule also starts the production dependency audit.
2. Push to main and confirm the CodeQL job completes and its results are visible under Security > Code scanning.
3. After the weekly scheduled run, open the audit job summary and confirm it shows the audit output and exit status. A nonzero status can indicate findings or an execution error; inspect the output rather than interpreting it as clean.
4. Confirm the audit command uses `npm audit --omit=dev` and the lockfile is present. The audit includes production transitive dependencies, not development-only dependencies.
5. Inspect all applicable repository and organization rulesets and branch protection rules: neither security job is a required status check. Existing rulesets are managed separately from the workflow.
6. Confirm existing CI and dependency update automation continue as before.

GitHub may delay scheduled runs. A hosted run, repository configuration, and actual security publication cannot be proven from local checks alone.
