# Feature Specification: Scheduled Security Checks

**Feature Branch**: `KAN-19-scheduled-security-checks`

**Created**: 2026-12-15

**Status**: Draft

**Input**: Scheduled, non-blocking source and production dependency security checks.

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Review source security findings (Priority: P1)

As a maintainer, I want source security checks to run regularly and after changes reach main, so I can review potential vulnerabilities in the repository's security interface.

**Why this priority**: Source vulnerabilities should be identified without relying on manual checks.

**Independent Test**: Run the source check on main and verify that its findings are accessible in the security interface.

**Acceptance Scenarios**:

1. **Given** a supported repository and main branch, **When** a weekly scheduled run occurs or a change is pushed to main, **Then** JavaScript and TypeScript source is checked and results are published to the security interface.
2. **Given** a finding in source code, **When** the check completes, **Then** maintainers can review it without the finding blocking a merge.

### User Story 2 - Review production dependency findings (Priority: P1)

As a maintainer, I want a weekly report of vulnerable production dependencies, including transitives, so I can decide how to respond.

**Why this priority**: Production dependencies can introduce vulnerabilities independent of source changes.

**Independent Test**: Run the dependency check against a known vulnerable production dependency and verify a readable report.

**Acceptance Scenarios**:

1. **Given** a weekly scheduled run, **When** the dependency check runs, **Then** it audits production dependencies and their transitive dependencies, excluding dependencies used exclusively for development.
2. **Given** dependency vulnerabilities, **When** the check completes, **Then** maintainers can review the findings in a job summary or issue and the findings do not block merges.
3. **Given** no dependency vulnerabilities, **When** the check completes, **Then** its report communicates that no vulnerabilities were found.

### User Story 3 - Preserve delivery and least privilege (Priority: P2)

As a maintainer, I want the security checks isolated from delivery gates and granted only necessary access, so they complement existing automation without disrupting development.

**Why this priority**: Reporting must not compromise existing delivery or grant unnecessary permissions.

**Independent Test**: Inspect workflow permissions, existing delivery workflows, and repository rulesets; verify checks do not become required merge checks.

**Acceptance Scenarios**:

1. **Given** security findings or check execution failures, **When** a pull request is considered for merge, **Then** these checks are not required merge checks.
2. **Given** the security workflow, **When** job access is reviewed, **Then** only the source analysis job can write security events.
3. **Given** existing delivery automation and dependency update automation, **When** the new checks are introduced, **Then** their existing behavior remains unchanged.

### Edge Cases

- Audit service, network, configuration, or authentication failures must be visibly distinguished from a clean audit.
- Empty results must not be reported as vulnerabilities.
- Findings in dependencies used exclusively for development must not appear in the production dependency audit.
- Repository security scanning availability and repository rulesets are controlled outside the workflow and must be verified by a maintainer.

## Requirements _(mandatory)_

### Functional Requirements

- **FR-001**: The system MUST check JavaScript and TypeScript source for security issues weekly and on pushes to main.
- **FR-002**: The system MUST publish source analysis results to the repository security interface.
- **FR-003**: The system MUST audit production dependencies and their transitive dependencies weekly, excluding development-only dependencies.
- **FR-004**: The system MUST make dependency audit findings or a clean result available in a job summary or issue.
- **FR-005**: The system MUST visibly report execution failures without presenting them as clean results.
- **FR-006**: The checks MUST be informational, not required merge checks, and findings MUST NOT block pull request merges.
- **FR-007**: Security-event write access MUST be restricted to the source analysis job; all other access MUST be minimal.
- **FR-008**: Existing CI/CD workflow behavior MUST remain unchanged; checks MUST complement rather than replace existing dependency automation.
- **FR-009**: Automatically fixing identified vulnerabilities is out of scope.

### Key Entities

- **Security check run**: An execution with a trigger, outcome, and independently reviewable diagnostics.
- **Security finding**: A potential source or production dependency vulnerability with information for maintainer review.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: Both checks are scheduled at least once per week; source analysis also runs on every push to main.
- **SC-002**: For each successful dependency audit, maintainers can distinguish findings from a clean result in the run report.
- **SC-003**: Source findings from successful analysis are available in the repository security interface.
- **SC-004**: Zero security checks are added as required merge checks; existing delivery workflows remain unchanged.
- **SC-005**: Only one job receives permission to publish security events.

## Assumptions

- The existing CI workflow is the starting point for the CI Workflow Optimization dependency.
- The repository supports and has enabled source security scanning and scheduled workflows.
- Maintainers retain responsibility for verifying repository rulesets and reviewing reports; repository settings cannot be guaranteed solely by a workflow file.
- GitHub scheduling can be delayed; weekly scheduling is not a guaranteed wall-clock deadline.
- The specified implementation uses CodeQL and `npm audit --omit=dev`; dependency auto-remediation is excluded.
