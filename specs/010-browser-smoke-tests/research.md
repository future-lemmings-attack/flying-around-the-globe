# Research: Browser Smoke Tests

## CI dependency and scope

- **Decision**: Use `checks` as both the base job identifier and displayed name, and add a separate `needs: checks` smoke job conditional on pull requests to `main` or `develop`.
- **Rationale**: The pull request requires a status named `checks`; the previous displayed name `test-build` did not satisfy it.
- **Alternatives considered**: Keeping `test-build` requires changing the ruleset. Any other rulesets still requiring `test-build` need coordination; changing workflow triggers would alter existing CI behavior.

## Browser and application

- **Decision**: Use headless Playwright Chromium with explicit ANGLE SwiftShader flags and verify the actual WebGL renderer rather than only passing flags.
- **Rationale**: A browser test must establish that software WebGL actually works. Run the Vite server locally in an explicit smoke mode; no deployed preview is required.
- **Alternatives considered**: External preview deployment is not present in the repository; screenshots would require unnecessary visual determinism.

## Flight-state observability

- **Decision**: Expose a read-only snapshot of controls and rendered flight bank only in explicit Vite smoke mode. The test verifies pressed/released controls and the resulting bank response.
- **Rationale**: The existing state is private to the application, and canvas existence alone cannot verify the actual W/A/D behavior.
- **Alternatives considered**: Pixel comparison is fragile, and dispatching keyboard events without observing flight response only tests browser event delivery.

## Dependencies and diagnostics

- **Decision**: Install the matching Playwright Chromium runtime in CI; capture console errors and uncaught exceptions from before navigation through the interaction sequence.
- **Rationale**: A visible canvas can exist before asynchronous startup completes or while errors occur.
- **Alternatives considered**: Installing every browser wastes time and is outside this Chromium-only scope.
