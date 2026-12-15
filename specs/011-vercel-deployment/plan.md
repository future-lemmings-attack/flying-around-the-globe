# Implementation Plan: CI-Gated Vercel Deployments

**Branch**: `feature/KAN-17-vercel-deployment-integration` | **Date**: 2026-12-15 | **Spec**: [spec.md](spec.md)

## Summary

Call a reusable deployment workflow from the existing CI workflow only after the required checks and applicable browser smoke test succeed. Deploy the checked revision to Vercel and comment on eligible internal pull requests; deploy successful main pushes to production.

## Technical Context

- Node.js 24, Vite, GitHub Actions, Vercel CLI, existing Vitest.
- Existing `checks` status name and branch protection must remain unchanged.
- `.github/workflows/deploy.yml` is called by `.github/workflows/ci.yml`, not independently triggered.
- Vercel credentials and project Node 24.x require repository/service administrator configuration; document and verify externally rather than fabricating completion.
- No fork previews, independent staging environment, checked-in credentials, local `.env`, or native Git deployments.

## Constitution Check

The constitution is an unfilled template; no actionable principles apply before or after design.

## Project Structure

- `.github/workflows/ci.yml`: gated reusable workflow call and minimum job permissions.
- `.github/workflows/deploy.yml`: same-revision preview/production publication and PR comment.
- `vercel.json`, `.vercelignore`, `.gitignore`: build settings and exclusion of sensitive local files.
- `package.json`, `package-lock.json`, `README.md`: Node requirement and documentation.
- `docs/ci.md`: operator setup, external prerequisites, failure behavior and validation.
- `tests/deployment-workflow.test.ts`: focused regression tests for gating and configuration.

## Implementation and Verification

1. Write failing configuration and event-gating tests for both PR targets, main pushes, failed/cancelled checks, fork PRs, and deployment settings.
2. Implement the gate and deployment workflow, ensuring same-event checked revision, explicit least-privilege permissions, and no secret-bearing build steps.
3. Configure the Vite build, ignore local environment files, and document external setup and verification.
4. Run targeted tests, lint, formatting, build, and graph update. Validate live deployment only if authorized credentials and remote access already exist.

## External Dependencies

Repository secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, a Vercel project configured for Node.js 24.x, and disabling any independent dashboard-managed Git deployment require administrator access. The workflow must fail visibly when unavailable.
