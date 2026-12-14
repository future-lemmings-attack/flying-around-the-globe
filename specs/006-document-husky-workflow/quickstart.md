# Documentation Validation Quickstart

## Prerequisites

Use the project's documented Node.js 24 and Git/Bash setup with dependencies already installed. Graphify is required for the checkout hook.

## Validate

1. Follow the README link to `docs/HUSKY.md`.
2. Compare the guide with the four files in `.husky/`, `package.json`, and `commitlint.config.js`.
3. Check each sample message using `npx --no-install commitlint` and compare its result to the stated classification.
4. Compare the branch examples against the `pre-commit` patterns and Git branch-name restrictions.
5. Run the existing hook-focused tests where the environment supports the project's toolchain:

   ```sh
   npx vitest run tests/branch-hooks.test.ts tests/commit-message.test.ts tests/post-checkout.test.ts tests/quality-hooks.test.ts
   ```

Expected: examples agree with validation, every hook and failure path is covered, and the targeted tests pass.
