# Deployment Contract

- Internal PR to `develop` or `main` + successful `checks` and `browser-smoke`: preview and PR URL comment.
- Push to `main` + successful `checks` and skipped PR-only smoke: production deployment.
- Failed, cancelled, or skipped required checks, fork PRs, other events and branches: no deployment.
- Deployment and comment failures fail the job; no comment is posted before a successful deployment.
- The job uses the CI event's checked revision; a stale PR head must not receive a current-preview comment.
