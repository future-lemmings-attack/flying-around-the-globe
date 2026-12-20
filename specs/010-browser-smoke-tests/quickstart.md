# Browser Smoke Test Verification

1. Use Node.js 24 and install project dependencies with `npm ci`.
2. Install Chromium with `npx playwright install chromium`. On Linux, install missing system libraries using `npx playwright install-deps chromium` when needed.
3. Run `npm run test:smoke`. The suite starts its own local server in smoke mode and checks rendering, errors, and the W/A/D controls.
4. Run `npm test` and `npm run build` to confirm unit tests and the application build remain independent.
5. After pushing, verify the smoke job runs only on pull requests targeting `main` or `develop`, after `checks` succeeds; its result is visible in GitHub Actions.

The suite uses no screenshot comparisons. Vercel integration is not required for the local browser test and must be verified separately when available.
