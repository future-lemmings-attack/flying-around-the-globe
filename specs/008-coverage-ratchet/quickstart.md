# Coverage Verification

Use Node.js 24 in the repository's WSL/Linux environment.

1. Run `npm ci`, then `npm run test:coverage`. Confirm the coverage table includes `flight.ts` and `trail.ts` but not `main.ts`.
2. Verify the finalized line and branch minimums are whole-number floors of the recorded initial measurement.
3. Run the ratchet check against a Git revision containing the threshold file. Equal or higher values must pass; a lowered value must fail.
4. Verify a coverage run with a threshold above its measured result fails while its report remains available.
5. On a pull request and a main push, inspect the CI job summary and confirm existing test and build steps still run.

See the [coverage guide](../../docs/COVERAGE.md) for configuration and adding new logic modules. GitHub-hosted behavior requires verification after the branch is pushed.
