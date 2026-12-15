# Research: CI-Gated Vercel Deployments

## Decision: Reusable workflow gated in the original CI run

**Rationale**: GitHub job dependencies evaluate the exact CI run and revision, avoiding cross-run event and PR identity ambiguity. Existing `checks` remains unchanged; eligible PRs also require `browser-smoke`.

**Alternatives considered**: `workflow_run` adds cross-run revision association and artifact trust complexity; duplicated CI checks would not prove the existing check succeeded.

## Decision: Vercel remote build from a clean checkout

**Rationale**: The checked revision is deployed with the Vite configuration and Vercel's configured Node 24.x runtime; local `.env` files are untracked and excluded from upload. No Vercel environment pull is necessary.

**Alternatives considered**: Building with downloaded Vercel environment files violates the local `.env` exclusion requirement.

## Decision: Explicit administrator setup

**Rationale**: Repository secrets and Vercel project runtime are external state and cannot be safely created without authorized credentials and values.

**Alternatives considered**: Committing values or claiming undocumented dashboard settings are configured would be unsafe and unverifiable.
