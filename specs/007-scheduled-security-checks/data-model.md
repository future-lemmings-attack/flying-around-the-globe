# Data Model: Scheduled Security Checks

## Security check run

- Trigger: scheduled event or main push.
- Job: source analysis or production dependency audit.
- Outcome: successful or failed; failures retain diagnostics.
- A scheduled run includes both jobs; a main push includes source analysis.

## Security finding

- Origin: source analysis or production dependency graph.
- Source findings appear in code scanning; audit output appears in the job summary.
- Findings do not mutate source or dependencies.
