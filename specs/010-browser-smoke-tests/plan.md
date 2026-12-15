# Implementation Plan: Browser Smoke Tests

**Branch**: `feature/KAN-22-playwright-smoke-tests` | **Date**: 2026-12-15 | **Spec**: [spec.md](spec.md)

## Summary

Add a Playwright Chromium smoke suite that starts the application in an explicit smoke mode, verifies SwiftShader WebGL rendering, catches browser errors, and exercises W/A/D flight behavior. Run it in a separate PR-only CI job after the existing check, without renaming its visible status.

## Technical Context

**Language/Version**: TypeScript, Node.js 24, GitHub Actions YAML.
**Primary Dependencies**: Playwright, Chromium, Vite, existing Vitest and Three.js.
**Storage**: CI job results and optional failure artifacts.
**Testing**: Playwright browser smoke tests, existing Vitest suite, build, lint, and workflow condition validation.
**Target Platform**: GitHub-hosted Ubuntu and local supported Chromium environments.
**Project Type**: Existing Vite/TypeScript WebGL application.
**Performance Goals**: Small smoke suite; no performance benchmarking.
**Constraints**: `needs: checks`; PRs to `main` and `develop` only; no screenshots or Lighthouse; preserve existing check name.
**Scale/Scope**: One browser project and basic startup/keyboard behavior.

## Constitution Check

The constitution contains only unfilled placeholders. No actionable gates apply before or after design.

## Project Structure

```text
.github/workflows/ci.yml
src/main.ts
e2e/smoke.e2e.ts
playwright.config.ts
package.json
CONTRIBUTING.md
specs/010-browser-smoke-tests/
```

**Structure Decision**: Use a separate Playwright test filename pattern so Vitest does not discover the browser suite. Gate read-only flight observation behind explicit Vite smoke mode; production builds and normal development retain their existing behavior.
