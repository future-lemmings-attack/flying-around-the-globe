# Validation: CI-Gated Vercel Deployments

1. Configure the three repository secrets and Vercel Node.js 24.x as described in `docs/ci.md`; disable native Git deployment.
2. Run `npm test -- tests/deployment-workflow.test.ts`, `npm run lint`, `npm run format:check`, and `npm run build`.
3. Open an internal PR to `develop`, then one to `main`, and verify successful checks produce a usable preview URL comment. Update a PR and verify an older revision is not reported as current.
4. Fail or cancel CI in a test PR and verify no deployment starts. Repeat the failure check for a controlled push to `main`.
5. Push a checked revision to `main` and verify production publishes that revision.
6. Confirm local `.env` files are untracked, not uploaded, and absent from the build artifact. Confirm fork PRs do not deploy.

Live scenarios require authorized GitHub and Vercel access; local checks cannot prove remote secrets or project settings.
