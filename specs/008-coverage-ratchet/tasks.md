# Tasks: Logic Coverage Ratchet

**Input**: Design documents in `specs/008-coverage-ratchet/`.

## Phase 1: Setup

- [x] T001 Review existing CI, Vitest, logic tests, and Node 24 coverage flags in `.github/workflows/ci.yml` and `package.json`.

## Phase 2: Foundational

- [x] T002 Add the matching V8 provider to `package.json` and `package-lock.json`.
- [x] T003 Configure and measure only the two logic modules in `vitest.config.ts`; record the first results and finalize `coverage-thresholds.json`.

## Phase 3: User Story 1 - Prevent coverage regressions (P1)

**Independent test**: Run coverage with actual thresholds and with a deliberately excessive threshold.

- [x] T004 [US1] Enforce measured line and branch minimums and expose a coverage command in `vitest.config.ts` and `package.json`.
- [x] T005 [US1] Integrate the coverage command while preserving existing checks in `.github/workflows/ci.yml`.

## Phase 4: User Story 2 - Review coverage and preserve delivery (P1)

**Independent test**: Confirm passing and failing coverage results reach a job summary.

- [x] T006 [US2] Publish coverage output on success and threshold failure in `.github/workflows/ci.yml`.

## Phase 5: User Story 3 - Ratchet and extend coverage (P2)

**Independent test**: Check equal, raised, lowered, malformed, missing, and inaccessible baseline cases.

- [x] T007 [US3] Implement comparison with the PR base or previous main commit in `scripts/check-coverage-ratchet.mjs` and wire it into `.github/workflows/ci.yml`.
- [x] T008 [US3] Add focused ratchet regression tests in `tests/coverage-ratchet.test.ts`.
- [x] T009 [US3] Document scope, baseline, ratchet, and adding logic modules in `docs/COVERAGE.md`.

## Phase 6: Validation

- [x] T010 Run coverage, targeted tests, and relevant CI checks; verify report scope and failures in `specs/008-coverage-ratchet/quickstart.md`.
- [x] T011 Refresh the project graph after implementation.

## Dependencies and Execution Strategy

- T002 precedes T003 and T004. T003 precedes T005 and T007.
- T005 precedes T006; T007 and T008 can be developed together. T009 can follow the finalized baseline.
- T010 follows implementation; T011 follows code changes.
- MVP: coverage measurement and enforcement (T002-T005); reporting and the ratchet complete the full request.
