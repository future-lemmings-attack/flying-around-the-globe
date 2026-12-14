# Research: Husky Workflow Documentation

## Authoritative behavior

**Decision**: Derive the guide from the four hook files, `package.json`, `commitlint.config.js`, and existing hook tests.

**Rationale**: These determine behavior, including the full-project lint and push-time type check omitted from the initial summary.

**Alternatives considered**: Relying on the feature description or README alone risks omitting implemented checks.

## Documentation scope

**Decision**: Explain the existing configuration and failure recovery without changing enforcement.

**Rationale**: The requested deliverable is documentation and the hooks are already implemented.

**Alternatives considered**: Tightening branch naming or message rules would alter behavior and is outside scope.

## Graph refresh

**Decision**: Document branch checkout detection, `graphify update . --force`, and the already-completed checkout on failure.

**Rationale**: These details are explicit in the hook and its tests.

**Alternatives considered**: Describing all checkouts as refreshes would incorrectly include file checkout.
