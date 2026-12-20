# Research: Contribution Guidelines

## Branching and checks

- **Decision**: Document `feature/<name>` and `bugfix/<name>` branches, local commit and push hooks, and the same-repository `develop` source requirement for pull requests to `main`.
- **Rationale**: These are visible in the existing hooks and main-protection workflow. Existing CI runs tests, build, coverage, and the threshold ratchet; the separate security workflow is scheduled and runs source analysis on main pushes.
- **Alternatives considered**: Presenting local hooks as server-side branch protection would overstate what the repository enforces.

## Reviews, merge, and release

- **Decision**: Describe one independent approval as a team expectation and tell maintainers to follow any stricter repository rules. Document the requested squash and merge-commit methods and a manual GitHub release from `main`.
- **Rationale**: The repository files do not establish hosted approval settings or an automated release workflow.
- **Alternatives considered**: Claiming required hosted approvals or automatic releases without access to settings would be misleading.

## Deployment preview and ownership

- **Decision**: Do not add a preview reminder or CODEOWNERS yet.
- **Rationale**: No Vercel deployment integration or verified individual/team owner mapping is present. The separate deployment task owns publishing preview URLs and can add the reviewer reminder after integration.
- **Alternatives considered**: Placeholder owners would not route reviews, and a premature preview reminder would describe unavailable behavior.
