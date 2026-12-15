# Research: Scheduled Security Checks

## Triggers and isolation

- **Decision**: Run source analysis on main pushes and a weekly schedule; run the audit job only on the schedule.
- **Rationale**: Matches the requested frequency without adding pull-request checks or coupling to existing CI.
- **Alternatives considered**: Adding checks to existing CI would alter existing delivery behavior.

## Audit reporting and failure

- **Decision**: Capture `npm audit --omit=dev` output, append it and its exit status to the job summary, and preserve the command's nonzero exit status.
- **Rationale**: Findings and operational errors remain visible; failures are not required merge checks. No installation or lifecycle scripts are needed to audit the committed lockfile.
- **Alternatives considered**: Suppressing all nonzero exits would disguise service errors; creating issues requires additional write permission.

## Security access

- **Decision**: Give the source analysis job only contents read and security-events write; give the audit job only contents read.
- **Rationale**: Code scanning publication requires security event access; the audit does not.
- **Alternatives considered**: Workflow-wide write permissions would grant the audit job unnecessary access.

## Platform prerequisites

- **Decision**: Verify code scanning availability and repository rulesets on GitHub after deployment.
- **Rationale**: Workflow files cannot guarantee repository configuration or force the first hosted execution.
- **Alternatives considered**: Treating local static inspection as proof of hosted behavior would be misleading.
