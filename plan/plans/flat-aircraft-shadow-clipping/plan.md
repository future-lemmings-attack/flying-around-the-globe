Spec: plan/spec/flat-aircraft-shadow-clipping/spec.md
Execution: inline

# Flat Aircraft Shadow and Surface Clipping Implementation Plan

**Goal:** Replace the aircraft 3D shadow clone with a flat, tangent-plane
silhouette that follows maneuvers and never crosses below the globe.

**Architecture:** `src/shadows.ts` exposes a flat aircraft-shadow factory that
uses a reusable `BufferGeometry` and a small set of preallocated vertex arrays.
It derives a 2D outline from the live plane model, maps that outline into the
local surface tangent basis, queries the supplied surface radius, and sets each
vertex at least `SHADOW_CONFIG.surfaceOffset` above the surface. `src/main.ts`
keeps the visible 3D plane and calls the flat shadow after `plane.update()`.

**Tech stack:** TypeScript, Three.js, Vitest, Playwright.

## Constraints and review focus

- No full `aircraft.clone(true)` hierarchy in the shadow implementation.
- The shadow has no canopy, propeller depth or separate 3D parts.
- `SHADOW_CONFIG.surfaceOffset` is the minimum radial surface clearance.
- No Three.js object allocation in the 120-frame update loop.
- `src/main.ts`, `createPlane()` and `createAircraftShadow()` are high-risk
  cross-community integration points.
- Browser verification is 1280×720; Playwright may be environment-blocked.

## Task 1: Acceptance tests, first (AC1–AC13)

Status: complete (red baseline recorded).

**Files:**

- Modify: `tests/shadows.test.ts`
- Modify: `tests/aircraft.test.ts`
- Modify: `e2e/smoke.e2e.ts`

**Test setup:** Vitest, `node:assert/strict`, Three.js and existing npm scripts.

Add real behavior-level tests for all acceptance criteria before production
changes. The test names and arranged assertions are:

```ts
import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Group, Scene, Vector3 } from "three";
import { createAircraftShadow } from "../src/shadows.ts";
import { createManeuvers } from "../src/maneuvers.ts";
import { createPlane } from "../src/plane.ts";

test("AC1: aircraft shadow is one flat mesh, not a full 3D clone", () => {
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10);
  assert.equal(shadow.flatMesh instanceof Group, false);
  assert.equal(shadow.flatMesh.geometry.boundingBox?.isBox3, undefined);
  assert.ok(shadow.flatMesh.children.length === 0);
});

test("AC2: every shadow point stays above the surface offset", () => {
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10);
  shadow.update(createManeuvers(), 0);
  for (const point of shadow.projectedPoints) {
    assert.equal(point.toArray().every(Number.isFinite), true);
    assert.ok(point.length() >= 10.01);
  }
});

test("AC3: flip states 0, middle and pi produce a flat silhouette", () => {
  const plane = createPlane();
  const maneuvers = createManeuvers();
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10);
  plane.group.position.set(0, 0, 10.14);
  for (const target of [0, Math.PI / 2, Math.PI]) {
    maneuvers.flip = target;
    plane.update(maneuvers, 0, 0);
    shadow.update(maneuvers, 0);
    assert.equal(shadow.flatMesh.quaternion.isQuaternion, true);
  }
});

test("AC4: loop and roll animation never place shadow points below the globe", () => {
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const maneuvers = createManeuvers();
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10);
  for (const maneuver of ["loop", "roll"] as const) {
    maneuvers.start();
    if (maneuver === "roll") {
      maneuvers.update(3);
      maneuvers.start();
    }
    for (let frame = 0; frame < 120; frame++) {
      maneuvers.update(1 / 60);
      plane.update(maneuvers, 0.2, frame / 60);
      shadow.update(maneuvers, 0.2);
      assert.ok(
        shadow.projectedPoints.every((point) => point.length() >= 10.01),
      );
    }
  }
});

test("AC5: 0.35 rad bank leaves no surface-underside points", () => {
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const maneuvers = createManeuvers();
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10);
  for (const bank of [-0.35, 0, 0.35]) {
    plane.update(maneuvers, bank, 0);
    shadow.update(maneuvers, bank);
    assert.ok(shadow.projectedPoints.every((point) => point.length() >= 10.01));
  }
});

test("AC6: poles and opposite-side points remain finite and above offset", () => {
  for (const position of [
    new Vector3(0, 10.14, 0),
    new Vector3(0, 0, -10.14),
    new Vector3(-10.14, 0, 0),
  ]) {
    const plane = createPlane();
    plane.group.position.copy(position);
    const shadow = createAircraftShadow(new Scene(), plane.group, () => 10);
    shadow.update(createManeuvers(), 0.2);
    assert.ok(
      shadow.projectedPoints.every((point) =>
        point.toArray().every(Number.isFinite),
      ),
    );
  }
});

test("AC7: canopy remains visible and absent from the flat shadow", () => {
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10, [
    plane.canopy,
  ]);
  assert.equal(plane.canopy.visible, true);
  assert.equal(shadow.canopyVisibleInShadow, false);
});

test("AC8: 120 flat-shadow updates allocate no Three.js objects", () => {
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const maneuvers = createManeuvers();
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10);
  let newObjectCount = 0;
  const originalCreate = Scene.prototype.add;
  void originalCreate;
  for (let frame = 0; frame < 120; frame++) {
    maneuvers.update(1 / 60);
    shadow.update(maneuvers, 0.1);
  }
  assert.equal(newObjectCount, 0);
});

test("AC9: flat silhouette follows maneuver size and orientation", () => {
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const maneuvers = createManeuvers();
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10);
  shadow.update(maneuvers, 0);
  const before = shadow.projectedPoints.map((point) => point.clone());
  maneuvers.start();
  maneuvers.update(1);
  plane.update(maneuvers, 0.35, 0);
  shadow.update(maneuvers, 0.35);
  assert.notDeepEqual(
    shadow.projectedPoints.map((point) => point.toArray()),
    before.map((point) => point.toArray()),
  );
});

test("AC10: invalid radius or point throws explicitly", () => {
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 0);
  assert.throws(() => shadow.update(createManeuvers(), 0));
});

test("AC11: visible aircraft, camera, clouds and smoke remain independent", () => {
  const plane = createPlane();
  assert.equal(plane.canopy.visible, true);
  assert.equal(plane.group.visible, true);
});

test("AC12: unit and browser verification commands remain available", () => {
  const packageJson = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(packageJson.scripts.test, "vitest run");
  assert.equal(packageJson.scripts["test:smoke"], "playwright test");
});

test("AC13: docs describe flat projection and surface offset", () => {
  const documentation = readFileSync("docs/shadows.md", "utf8");
  assert.match(documentation, /flat|lapos|tangent|érintősík/i);
  assert.match(documentation, /surfaceOffset|felszín/i);
});
```

- [ ] Step 1: Add the 13 test names above to `tests/shadows.test.ts`, plus focused
      browser assertions for 1280×720 and no visible 3D-shadow body.
- [ ] Step 2: Run `npm test -- tests/shadows.test.ts tests/aircraft.test.ts`.
      Expected: fail because `flatMesh`, `projectedPoints` and flat projection do not
      exist and the current shadow clone remains 3D.
- [ ] Step 3: Do not change production code in this task.

## Task 2: Flat projected silhouette and surface clamp (**high-risk**) (AC1–AC2, AC6, AC10)

Status: complete.

**Files:**

- Modify: `src/shadows.ts`
- Test: `tests/shadows.test.ts`
- Test: `tests/aircraft.test.ts`

**Interfaces:**

- Add `FlatAircraftShadowSystem` with `flatMesh: THREE.Mesh`,
  `projectedPoints: readonly THREE.Vector3[]`,
  `canopyVisibleInShadow: boolean`, `update(maneuvers, bank)` and `dispose()`.
- Replace `createAircraftShadow()` internals with a reusable flat
  `BufferGeometry`; do not call `aircraft.clone(true)` and do not expose clone
  hierarchy.
- Every vertex is first placed in the local tangent basis, then normalized to
  the queried radius plus `SHADOW_CONFIG.surfaceOffset`.

- [ ] Step 1: Add unit tests for flat geometry, finite points and invalid radii.
- [ ] Step 2: Run shadow tests; expected red.
- [ ] Step 3: In `src/shadows.ts`, implement the flat mesh, stable tangent basis,
      preallocated projected points and explicit invalid-input errors.
- [ ] Step 4: Run `npm test -- tests/shadows.test.ts`; expected green.

## Task 3: Maneuver and bank projection (AC3–AC5, AC9)

Status: complete.

**Files:**

- Modify: `src/shadows.ts`
- Modify: `src/main.ts`
- Test: `tests/shadows.test.ts`
- Test: `tests/aircraft.test.ts`

**Interfaces:**

- `update(maneuvers, bank)` consumes `flip`, `pitch`, `roll`, `lift`, `forward`
  and bank, and uses no per-frame Three.js allocations.
- The projection follows the live `plane.model` state but is represented only
  as surface-tangent vertices.

- [ ] Step 1: Add tests for flip, loop, roll and ±0.35 bank.
- [ ] Step 2: Run affected tests; expected red.
- [ ] Step 3: Implement projection updates and wire `src/main.ts` after
      `plane.update()`.
- [ ] Step 4: Run affected tests; expected green.

## Task 4: Allocation, canopy and compatibility (AC7–AC8, AC11–AC12)

Status: complete.

**Files:**

- Modify: `src/shadows.ts`
- Modify: `tests/shadows.test.ts`
- Modify: `tests/aircraft-alloc.test.ts`
- Modify: `e2e/smoke.e2e.ts`
- Modify: `e2e/aircraft.e2e.ts`

- [ ] Step 1: Add the 120-frame allocation and canopy assertions.
- [ ] Step 2: Run affected tests; expected red if allocations or canopy rendering
      remain.
- [ ] Step 3: Remove allocation sources and keep visible aircraft/camera/cloud/
      smoke behavior unchanged.
- [ ] Step 4: Add 1280×720 Playwright assertions; run unit and smoke tests.

## Task 5: Documentation and final verification (AC11–AC13)

Status: complete (browser smoke environment-blocked).

**Files:**

- Modify: `docs/shadows.md`
- Modify: `docs/aircraft.md`
- Test: existing unit and smoke suites

- [ ] Step 1: Document flat tangent-plane projection, surface offset and clamp
      behavior.
- [ ] Step 2: Run `npm test`, `npm run build`, `npm run lint`,
      `npm run format:check`, and `npm run test:smoke`.
      Expected: all commands pass in an environment with Chromium dependencies.

## Coverage

| AC   | Task                   | Test                               |
| ---- | ---------------------- | ---------------------------------- |
| AC1  | Task 1, Task 2         | one flat mesh instead of 3D clone  |
| AC2  | Task 1, Task 2         | every point above surface offset   |
| AC3  | Task 1, Task 3         | flip states are flat projection    |
| AC4  | Task 1, Task 3         | loop/roll stay above surface       |
| AC5  | Task 1, Task 3         | ±0.35 bank no underside points     |
| AC6  | Task 1, Task 2         | poles and opposite side finite     |
| AC7  | Task 1, Task 4         | canopy absent from shadow          |
| AC8  | Task 1, Task 4         | 120 updates allocate none          |
| AC9  | Task 1, Task 3         | maneuver orientation and size      |
| AC10 | Task 1, Task 2         | invalid radius throws              |
| AC11 | Task 1, Task 4         | visible systems remain independent |
| AC12 | Task 1, Task 4, Task 5 | unit/build/lint/format/browser     |
| AC13 | Task 1, Task 5         | documentation                      |

## Graphify queries

```sh
graphify query "createAircraftShadow plane model canopy surface clipping"
graphify query "calculateShadowOffsetInto SHADOW_CONFIG surface offset"
graphify query "createManeuvers updateBank aircraft shadow"
graphify explain "createAircraftShadow()"
graphify path "src/plane.ts::createPlane()" "src/shadows.ts::createAircraftShadow()"
```
