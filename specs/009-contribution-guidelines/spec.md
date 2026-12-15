# Feature Specification: Contribution Guidelines

**Feature Branch**: `feature/KAN-21-pr-template-and-contribution-guidelines`

**Created**: 2026-12-15

**Status**: Draft

**Input**: Establish concise pull request guidance and an accessible contribution guide consistent with existing repository automation.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Prepare a clear pull request (Priority: P1)

As a contributor, I want a short pull request template so I can describe the change and how I verified it.

**Why this priority**: Every review needs enough context to assess the change.

**Independent Test**: Open a new pull request and verify its description is prefilled with concise change and testing prompts.

**Acceptance Scenarios**:

1. **Given** a new pull request, **When** its description is created, **Then** the default template requests a brief change description and testing details.
2. **Given** a feature-to-develop request or a develop-to-main request, **When** the author or reviewer selects a merge method, **Then** the template identifies squash merge or merge commit respectively.
3. **Given** deployment previews are not yet integrated, **When** a contributor opens the template, **Then** it neither requests a manually entered preview URL nor asks reviewers to check an unavailable preview.
4. **Given** deployment preview integration is completed later, **When** the template is updated, **Then** it can remind reviewers to check the automatically published preview without asking for a manually entered URL.

### User Story 2 - Follow a consistent contribution workflow (Priority: P1)

As a contributor, I want an English guide to branching, commits, reviews, checks, merging, and releases so I can work consistently.

**Why this priority**: An accessible guide supports onboarding and reduces avoidable mistakes.

**Independent Test**: Follow the guide from branch creation through review and a manual release, checking each documented command and rule against existing configuration.

**Acceptance Scenarios**:

1. **Given** a contributor preparing work, **When** they read the guide, **Then** they can identify branch names, branch targets, and commit message conventions.
2. **Given** a pull request, **When** it is reviewed and merged, **Then** the guide describes review expectations, existing checks, and the requested merge methods without claiming unverified repository settings are enforced.
3. **Given** an approved change on the release branch, **When** a maintainer performs a release, **Then** the guide describes a manual release procedure without assuming release automation exists.

### User Story 3 - Evaluate ownership assignment (Priority: P2)

As a maintainer, I want ownership assignment evaluated so reviewer routing is introduced only when valid owners are known.

**Why this priority**: Invalid owners would create misleading expectations.

**Independent Test**: Review available owner information and record whether an ownership file is justified.

**Acceptance Scenarios**:

1. **Given** no verified owner identities, **When** ownership is reviewed, **Then** the decision not to create an ownership file is documented.

### Edge Cases

- Local hooks can be bypassed and do not prove that hosted review or branch protection is configured.
- A squash commit's generated message may differ from existing local commit messages and should be checked against the convention.
- Preview and release automation may be introduced separately; the guide must not describe either as currently active without evidence.
- Existing repository rulesets may impose additional requirements that cannot be established from repository files alone.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: Provide a concise default pull request description requesting change and test details.
- **FR-002**: State squash merge for feature-to-develop requests and a merge commit for develop-to-main requests.
- **FR-003**: Do not require manual preview URLs or a preview review reminder before deployment integration is complete.
- **FR-004**: Provide an English root-level contribution guide covering branching, naming, conventional commits, pull requests, review and approval, merge methods, existing checks, and manual releases.
- **FR-005**: Distinguish documented team expectations from locally or remotely enforced controls and match the current hooks and workflows.
- **FR-006**: Explain that the pull request template does not validate commit messages.
- **FR-007**: Evaluate ownership assignments and create an ownership file only if valid responsible owners can be identified.
- **FR-008**: Do not introduce deployment or release automation as part of this feature.

### Key Entities

- **Pull request description**: Contributor-provided change summary and verification evidence.
- **Contribution guidance**: Team expectations and accurate descriptions of existing controls.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: One default template includes both required information prompts and both requested merge-method reminders.
- **SC-002**: The guide covers all eight requested workflow topics and describes the existing checks accurately.
- **SC-003**: Zero manual preview URL fields or premature preview-review reminders appear in the template.
- **SC-004**: Ownership review yields one documented decision without inventing identities.
- **SC-005**: A reviewer can locate the guide and follow the manual release instructions without relying on unimplemented automation.

## Assumptions

- The existing same-repository `develop`-to-`main` source-branch check and local Husky hooks are the current observable controls.
- Review approval is documented as a team expectation; actual required approvals and rulesets must be checked in repository settings.
- No preview deployment workflow or verified code-owner identities are currently present in the repository.
- Adding a preview-review reminder is deferred until the separate deployment integration is complete.
