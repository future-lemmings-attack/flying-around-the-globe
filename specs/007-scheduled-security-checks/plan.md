# Implementation Plan: Scheduled Security Checks

**Branch**: `KAN-19-scheduled-security-checks` | **Date**: 2026-12-15 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from this directory.

## Summary

Add an independent, informational workflow for weekly and main-push CodeQL analysis and weekly production-only npm auditing. Publish source results to code scanning and audit output to the job summary. Preserve existing workflows and verify rulesets separately.

## Technical Context

**Language/Version**: GitHub Actions YAML, Bash, Node 24.
**Primary Dependencies**: GitHub CodeQL actions, checkout, setup-node, npm.
**Storage**: GitHub code scanning and workflow job summaries.
**Testing**: Focused workflow and audit reporting checks; hosted verification after merge.
**Target Platform**: GitHub-hosted Ubuntu runner.
**Project Type**: Existing Vite/TypeScript application.
**Performance Goals**: Weekly schedule; source analysis on every main push.
**Constraints**: No required status checks or automated fixes; minimal job permissions; no changes to existing workflows.
**Scale/Scope**: One repository, one lockfile and two independent security jobs.

## Constitution Check

The constitution contains only unfilled template placeholders and no actionable gates. No violations were identified before or after design.

## Project Structure

### Documentation (this feature)

```text
specs/007-scheduled-security-checks/
  spec.md
  plan.md
  research.md
  data-model.md
  quickstart.md
  tasks.md
```

### Source Code (repository root)

```text
.github/workflows/codeql.yml
tests/
package.json
package-lock.json
```

**Structure Decision**: Add one independent workflow, keeping existing workflows and application code unchanged. Document the operational contract in the quickstart; no public interface is introduced.
