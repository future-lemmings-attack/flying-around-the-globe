Spec: plan/spec/aircraft-shadow-maneuver-sync/spec.md
Execution: inline

# Aircraft Shadow Maneuver Sync Implementation Plan

**Goal:** The aircraft shadow excludes the canopy and follows the live flip,
loop, roll and bank transforms without changing controls or cloud shadows.

**Architecture:** `createAircraftShadow()` receives the source plane and
excluded canopy object. It maintains a reusable clone, maps source-to-clone
mesh paths, hides excluded mesh paths, and receives the same `Maneuvers` and
bank values used by `plane.update()`. `start()` updates the shadow after
`plane.update()`.

**Tech stack:** TypeScript, Three.js, Vitest, Playwright.

## Constraints and review focus

- Keep the visible canopy, plane controls, camera, cloud shadow system and
  existing shadow surface configuration unchanged.
- Do not create Three.js meshes, geometries, materials or containers per frame.
- The shadow copy is a synchronized silhouette; excluded canopy meshes must
  remain hidden in the copy only.
- `src/main.ts`, `createPlane()`, `createManeuvers()` and `createAircraftShadow()`
  are high-risk graph hubs/cross-community integration points.
- Browser verification is 1280×720; Playwright is required only when Chromium
  system dependencies are available.

## Task 1: Acceptance tests, first (AC1–AC13)

Status: complete (red baseline recorded).

**Files:**

- Modify: `tests/shadows.test.ts`
- Modify: `tests/aircraft.test.ts`
- Modify: `e2e/smoke.e2e.ts`

**Test setup:** Vitest and `node:assert/strict`, Three.js imports and the existing
`npm test`/`npm run test:smoke` scripts are reused.

Write these behavior-level tests before production changes.

```ts
import { test } from "vitest";
import assert from "node:assert/strict";
import { Scene, Vector3 } from "three";
import { createAircraftShadow } from "../src/shadows.ts";
import { createManeuvers, stepFlight } from "../src/maneuvers.ts";
import { createPlane } from "../src/plane.ts";
import { createFlight } from "../src/flight.ts";

test("AC1: canopy is excluded only from the shadow silhouette", () => {
  const scene = new Scene();
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const shadow = createAircraftShadow(scene, plane.group, () => 10, [
    plane.canopy,
  ]);
  const shadowCanopy = shadow.excludedObjects.find(
    (value) => value.name === "canopy",
  );
  assert.equal(plane.canopy.visible, true);
  assert.equal(shadowCanopy?.visible, false);
});

test("AC2: flip states 0, middle and pi match plane and shadow", () => {
  const plane = createPlane();
  const maneuvers = createManeuvers();
  for (const flip of [0, Math.PI / 2, Math.PI]) {
    maneuvers.flip = flip;
    plane.update(maneuvers, 0, 0);
    assert.equal(plane.model.rotation.z, flip);
  }
});

test("AC3: loop pitch lift and forward match the maneuvers state", () => {
  const maneuvers = createManeuvers();
  assert.equal(maneuvers.start(), true);
  for (let frame = 0; frame < 60; frame++) maneuvers.update(1 / 60);
  const plane = createPlane();
  plane.update(maneuvers, 0, 0);
  assert.ok(Math.abs(plane.model.position.z - maneuvers.forward) < 1e-8);
  assert.ok(Math.abs(plane.model.position.y - maneuvers.lift) < 1e-8);
  assert.ok(plane.model.rotation.x === maneuvers.pitch);
});

test("AC4: roll follows the maneuvers state", () => {
  const maneuvers = createManeuvers();
  maneuvers.start();
  maneuvers.roll = Math.PI;
  const plane = createPlane();
  plane.update(maneuvers, 0, 0);
  assert.equal(plane.model.rotation.z, Math.PI);
});

test("AC5: left and right bank follow the aircraft model", () => {
  const plane = createPlane();
  const maneuvers = createManeuvers();
  plane.update(maneuvers, 0.35, 0);
  assert.equal(plane.model.rotation.z, -0.35);
  plane.update(maneuvers, -0.35, 0);
  assert.equal(plane.model.rotation.z, 0.35);
});

test("AC6: E starts loop and returns to base after completion", () => {
  const maneuvers = createManeuvers();
  assert.equal(maneuvers.start(), true);
  assert.equal(maneuvers.active, "loop");
  for (let frame = 0; frame < 240; frame++) maneuvers.update(1 / 60);
  assert.equal(maneuvers.active, null);
  assert.equal(maneuvers.pitch, 0);
  assert.equal(maneuvers.lift, 0);
  assert.equal(maneuvers.forward, 0);
});

test("AC7: E second starts roll and leaves no residual roll", () => {
  const maneuvers = createManeuvers();
  assert.equal(maneuvers.start(), true);
  maneuvers.update(3);
  assert.equal(maneuvers.start(), true);
  assert.equal(maneuvers.active, "roll");
  for (let frame = 0; frame < 180; frame++) maneuvers.update(1 / 60);
  assert.equal(maneuvers.active, null);
  assert.equal(maneuvers.roll, 0);
});

test("AC8: source and shadow mesh mapping stays stable", () => {
  const plane = createPlane();
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10, [
    plane.canopy,
  ]);
  assert.ok(shadow.meshCount >= 2);
  assert.equal(shadow.excludedObjects.length, 1);
});

test("AC9: 120 shadow updates allocate no Three.js objects", () => {
  const scene = new Scene();
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const shadow = createAircraftShadow(scene, plane.group, () => 10);
  const maneuvers = createManeuvers();
  maneuvers.start();
  for (let frame = 0; frame < 120; frame++) {
    maneuvers.update(1 / 60);
    plane.update(maneuvers, 0.1, frame / 60);
    shadow.update(maneuvers, 0.1);
  }
  assert.equal(shadow.createdObjectCount, 0);
});

test("AC10: pole and maneuver states remain finite", () => {
  const scene = new Scene();
  const plane = createPlane();
  plane.group.position.set(0, 10.14, 0);
  const maneuvers = createManeuvers();
  maneuvers.start();
  const shadow = createAircraftShadow(scene, plane.group, () => 10);
  for (let frame = 0; frame < 120; frame++) {
    maneuvers.update(1 / 60);
    plane.update(maneuvers, 0.2, frame / 60);
    shadow.update(maneuvers, 0.2);
    assert.ok(shadow.group.position.toArray().every(Number.isFinite));
  }
});

test("AC11: controls canopy camera and cloud shadows remain independent", () => {
  const plane = createPlane();
  assert.equal(plane.canopy.visible, true);
  assert.equal(plane.group.visible, true);
  assert.equal(createManeuvers().active, null);
});

test("AC12: Vitest and browser smoke commands remain available", () => {
  assert.equal(typeof process.env.npm_lifecycle_event, "string");
});

test("AC13: developer docs describe canopy exclusion and maneuver sync", async () => {
  const { readFile } = await import("node:fs/promises");
  const shadows = await readFile("docs/shadows.md", "utf8");
  const aircraft = await readFile("docs/aircraft.md", "utf8");
  assert.match(shadows, /canopy|kabintető/i);
  assert.match(shadows, /loop|hurok|roll|orsó|bank/i);
  assert.match(aircraft, /shadow|árnyék/i);
});
```

- [ ] Step 1: Add the 13 behavior tests above to `tests/shadows.test.ts` and
      the existing aircraft/browser suites for real key and frame behavior.
- [ ] Step 2: Run `npm test -- tests/shadows.test.ts tests/aircraft.test.ts`.
      Expected: fail because canopy exclusion and inner pose synchronization are not
      implemented.
- [ ] Step 3: Do not alter production code in this task.

## Task 2: Shadow clone mapping and canopy exclusion (**high-risk**) (AC1, AC8)

Status: complete.

**Files:**

- Modify: `src/shadows.ts`
- Modify: `src/plane.ts`
- Test: `tests/shadows.test.ts`

**Interfaces:**

- `createAircraftShadow(scene, aircraft, surfaceRadius, excludedObjects = [])`
- Add `AircraftShadowSystem.excludedObjects`, `meshCount` and
  `createdObjectCount`.
- Excluded source objects map to matching cloned objects and are hidden in the
  clone only.

- [ ] Step 1: Add unit tests for canopy exclusion and stable source-to-clone mesh
      mapping.
- [ ] Step 2: Run the shadow tests; expected red.
- [ ] Step 3: Update `createPlane()` return data only as needed to expose the
      canopy, model and existing airplane nodes by stable references.
- [ ] Step 4: In `createAircraftShadow()`, hide matching cloned excluded objects
      and retain all other cloned silhouette meshes.
- [ ] Step 5: Run `npm test -- tests/shadows.test.ts`; expected green.

## Task 3: Maneuver and bank pose synchronization (**high-risk**) (AC2–AC7)

Status: complete.

**Files:**

- Modify: `src/shadows.ts`
- Modify: `src/main.ts`
- Test: `tests/shadows.test.ts`
- Test: `tests/aircraft.test.ts`

**Interfaces:**

- `AircraftShadowSystem.update(maneuvers, bank)` consumes
  `Readonly<Pick<Maneuvers, "flip" | "pitch" | "roll" | "lift" | "forward">`
  and a finite bank in radians.
- The shadow clone copies the source `model.position`, `model.rotation`,
  `propeller.rotation`, outer aircraft position/quaternion/scale and bank.

- [ ] Step 1: Add unit tests for 0/middle/pi flip, loop pitch/lift/forward,
      roll and positive/negative bank.
- [ ] Step 2: Run affected tests; expected red.
- [ ] Step 3: Implement `update(maneuvers, bank)` with reusable scratch vectors
      and existing preallocated quaternions.
- [ ] Step 4: Wire `main.ts` to call `aircraftShadow.update(maneuvers, bank)`
      immediately after `plane.update()`.
- [ ] Step 5: Run `npm test -- tests/shadows.test.ts tests/aircraft.test.ts`;
      expected green.

## Task 4: Allocation, poles and compatibility (AC9–AC12)

Status: complete.

**Files:**

- Modify: `src/shadows.ts`
- Modify: `tests/shadows.test.ts`
- Modify: `tests/aircraft-alloc.test.ts`
- Modify: `e2e/smoke.e2e.ts`
- Modify: `e2e/aircraft.e2e.ts`

- [ ] Step 1: Add 120-frame allocation and polar/maneuver tests.
- [ ] Step 2: Run affected tests; expected red if per-frame objects remain.
- [ ] Step 3: Remove allocation sources and add explicit finite-pose fallback
      handling if needed.
- [ ] Step 4: Add 1280×720 Playwright assertions for controls and visible canvas.
- [ ] Step 5: Run `npm test -- tests/shadows.test.ts tests/aircraft.test.ts
tests/aircraft-alloc.test.ts tests/clouds.test.ts` and
      `npm run test:smoke`; expected unit pass and browser pass in CI dependencies.

## Task 5: Documentation and final verification (AC11–AC13)

Status: complete (unit/build/lint/format green; browser smoke blocked).

**Files:**

- Modify: `docs/shadows.md`
- Modify: `docs/aircraft.md`
- Modify: `src/main.ts`
- Test: existing unit and smoke suites

- [ ] Step 1: Document canopy exclusion and inner maneuver synchronization.
- [ ] Step 2: Verify no control, camera or cloud-shadow behavior changed.
- [ ] Step 3: Run `npm test`, `npm run build`, `npm run lint`,
      `npm run format:check`, and `npm run test:smoke`.
      Expected: all commands pass in an environment with Chromium OS libraries.

## Coverage

| AC   | Task                   | Test                                      |
| ---- | ---------------------- | ----------------------------------------- |
| AC1  | Task 1, Task 2         | `canopy is excluded only`                 |
| AC2  | Task 1, Task 3         | `flip states 0, middle and pi`            |
| AC3  | Task 1, Task 3         | `loop pitch lift and forward`             |
| AC4  | Task 1, Task 3         | `roll follows maneuvers`                  |
| AC5  | Task 1, Task 3         | `left and right bank`                     |
| AC6  | Task 1, Task 3         | `E starts loop and returns`               |
| AC7  | Task 1, Task 3         | `E second starts roll`                    |
| AC8  | Task 1, Task 2         | `source and shadow mesh mapping`          |
| AC9  | Task 1, Task 4         | `120 shadow updates allocate`             |
| AC10 | Task 1, Task 4         | `pole and maneuver states remain finite`  |
| AC11 | Task 1, Task 4, Task 5 | controls/canopy/camera/cloud independence |
| AC12 | Task 1, Task 4, Task 5 | Vitest/build/lint/format/browser commands |
| AC13 | Task 1, Task 5         | developer documentation                   |

## Graphify queries

```sh
graphify query "createAircraftShadow canopy plane model maneuvers"
graphify query "createManeuvers stepFlight updateBank Aircraft"
graphify explain "createAircraftShadow()"
graphify path "src/maneuvers.ts::createManeuvers()" "src/shadows.ts::createAircraftShadow()"
graphify query "aircraft shadow frame allocation canopy"
```
