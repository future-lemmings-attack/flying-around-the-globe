Spec: plan/spec/cloud-performance/spec.md
Execution: inline

# Cloud Performance Implementation Plan

**Goal:** Reduce off-screen shadow rendering and reuse retired cloud resources.

**Architecture:** Keep paired active arrays stable, pool retired cloud meshes,
associate shadows with source mesh identity and pool retired shadow meshes.
Enable standard Three.js frustum culling.

**Tech stack:** TypeScript, Three.js, Vitest and Playwright.

## Constraints

- Preserve existing uncommitted changes and visible behavior.
- Include `src/cloudShadow.ts` in coverage without reducing thresholds.
- Verify 100% statements, branches, functions and lines per affected module.

## Task 1: Acceptance tests (AC1–AC6)

Files: `tests/clouds.test.ts`, existing cloud acceptance tests.

Add focused tests using real `createClouds` and `createCloudShadows`:

```ts
test("AC1: shadows respect frustum culling", () => {
  // Arrange a real shadow and camera; use THREE.Frustum.intersectsObject.
  // Assert the shadow has frustumCulled enabled, intersects when on screen,
  // and does not intersect after the camera turns away.
});
test("AC2: retirement compacts paired arrays without replacing them", () => {
  // Retire one and several clouds; assert stable arrays, no retired entries,
  // matching mesh positions, and unaffected survivors.
});
test("AC3: retired cloud and shadow meshes are reused", () => {
  // Remove and respawn repeatedly; compare mesh identity and pool sizes.
});
test("AC4: shadow remains associated across compaction", () => {
  // Retire an earlier cloud; check surviving cloud/shadow transforms and
  // material uniforms, then check a respawned cloud.
});
test("AC5: dispose releases active and pooled resources once", () => {
  // Observe material and geometry dispose events across both categories.
});
```

Run affected tests and confirm newly introduced assertions fail before fixes.

## Task 2: Implementation and documentation (AC1–AC7)

Files: `src/clouds.ts`, `src/cloudShadow.ts`, `vitest.config.ts`,
`docs/clouds.md`, `docs/COVERAGE.md`, affected tests.

Compact both active arrays after each update, pool detached cloud meshes, and
reset their transforms and material uniforms when reused. Maintain the
cloud-shadow mapping by source mesh identity, pooling missing shadow meshes.
Dispose all shadow resources on shutdown. Enable shadow frustum culling.
Update existing lifecycle tests and English documentation.

Run affected tests, `npm run build`, scoped lint and formatting checks. Measure
coverage for each affected module and the configured full coverage suite.
Repeat the browser draw-call benchmark with the same scene and camera.

## Coverage

| Criterion | Test                                                             |
| --------- | ---------------------------------------------------------------- |
| AC1       | frustum culling acceptance test and browser draw-call comparison |
| AC2       | active array retirement and survivor test                        |
| AC3       | repeated cloud and shadow reuse test                             |
| AC4       | shadow association and existing projection/lifecycle tests       |
| AC5       | disposal test                                                    |
| AC6       | per-file coverage report                                         |
| AC7       | documentation review and formatting check                        |

## Graphify queries

```sh
graphify query "createClouds createCloudShadows cloudMeshes"
graphify query "clouds.test.ts cloud shadow update"
```
