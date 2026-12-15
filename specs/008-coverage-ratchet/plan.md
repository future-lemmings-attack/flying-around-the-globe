# Implementation Plan: Logic Coverage Ratchet

**Branch**: `feature/KAN-20-test-coverage-thresholds` | **Date**: 2026-12-15 | **Spec**: [spec.md](spec.md)

## Summary

Measure the two selected logic files with Vitest's V8 provider, derive integer minimums from the first measurement, enforce them in the existing CI job, and compare proposed minimums with the Git baseline. Publish the report even when coverage fails.

## Technical Context

**Language/Version**: TypeScript, Node.js 24, GitHub Actions YAML.
**Primary Dependencies**: Vitest and its matching V8 coverage provider.
**Storage**: Version-controlled thresholds and GitHub job summaries.
**Testing**: Vitest, targeted regression tests, local coverage and CI script simulations.
**Target Platform**: GitHub-hosted Ubuntu and local Node.js 24.
**Project Type**: Existing TypeScript application.
**Performance Goals**: Coverage measured on each existing CI run.
**Constraints**: Scope limited to flight and trail; thresholds cannot decrease; no external coverage service.
**Scale/Scope**: Two logic modules and two coverage dimensions.

## Constitution Check

The constitution is an unfilled template; no actionable principles apply. This remains true after design.

## Project Structure

```text
.github/workflows/ci.yml
coverage-thresholds.json
vitest.config.ts
scripts/check-coverage-ratchet.mjs
tests/
docs/
specs/008-coverage-ratchet/
```

**Structure Decision**: Use one explicit coverage configuration and a small CI ratchet checker. Preserve the existing test and build steps and document the new workflow separately.
