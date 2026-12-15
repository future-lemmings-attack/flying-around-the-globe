# Implementation Plan: Contribution Guidelines

**Branch**: `feature/KAN-21-pr-template-and-contribution-guidelines` | **Date**: 2026-12-15 | **Spec**: [spec.md](spec.md)

## Summary

Create a concise default pull request template and a root-level English contribution guide. Describe existing hooks and workflows accurately, document the requested merge and manual release practices, and defer preview reminders and ownership assignments until their prerequisites are verified.

## Technical Context

**Language/Version**: Markdown; existing Node.js 24 and GitHub Actions configuration.
**Primary Dependencies**: Existing Husky, Commitlint, CI, and security workflows.
**Storage**: Repository documentation.
**Testing**: Check links, template placement and contents, and claims against existing configuration; hosted template prefill is verified after merge.
**Target Platform**: GitHub repository and local contributor environments.
**Project Type**: Existing TypeScript application.
**Performance Goals**: A short, quickly completed pull request description.
**Constraints**: No premature preview reminder or invented owners; no automation changes.
**Scale/Scope**: One repository, one default template, one contribution guide.

## Constitution Check

The constitution is an unfilled template with no actionable rules. No violation was identified before or after design.

## Project Structure

```text
.github/pull_request_template.md
CONTRIBUTING.md
docs/HUSKY.md
docs/COVERAGE.md
specs/009-contribution-guidelines/
```

**Structure Decision**: Use GitHub's default root-level pull request template location and a standard root contribution guide. Link existing detailed guides rather than duplicate all hook and coverage details. No public API contract or data model is required for these internal documents.
