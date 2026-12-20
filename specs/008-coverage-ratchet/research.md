# Research: Logic Coverage Ratchet

## Coverage provider

- **Decision**: Use the Vitest V8 coverage provider matching the locked Vitest release and explicitly include the two logic files.
- **Rationale**: Vitest owns the current tests and its provider enforces the desired per-metric coverage thresholds.
- **Alternatives considered**: Node.js 24 exposes `--experimental-test-coverage` and `--test-coverage-lines` / `--test-coverage-branches` for its built-in test runner, but the project runs Vitest rather than `node --test`; those flags do not replace the required Vitest provider.

## Baseline and ratchet

- **Decision**: Record whole-percentage floors from the first actual aggregate line and branch measurements. Compare the proposed threshold file to the pull request base commit or the previous main commit.
- **Rationale**: This preserves measured coverage and rejects lowering either threshold. Full Git history allows comparison without a mutable external service.
- **Alternatives considered**: Documentation alone would not reject decreases; comparing to the immediately preceding feature-branch commit would allow a decrease made in an earlier commit to go undetected.
- **Bootstrap**: If the baseline commit exists but does not contain a threshold file, this is the first introduction and establishes the baseline. Missing or inaccessible commits and malformed threshold files fail explicitly.

## Reporting

- **Decision**: Append coverage output to the Actions job summary while preserving the original coverage command's exit status.
- **Rationale**: Both passing and failing threshold runs produce a report without an external service.
- **Alternatives considered**: Running a summary only after success would hide failing reports.
