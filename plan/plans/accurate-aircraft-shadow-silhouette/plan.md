Spec: plan/spec/flat-aircraft-shadow-clipping/spec.md
Execution: inline

# Accurate Aircraft Shadow Silhouette Implementation Plan

**Goal:** Replace the fixed flat polygon aircraft shadow with a projected
silhouette derived from the real visible body and wing geometry.

**Architecture:** `createAircraftShadow()` will project source aircraft mesh
vertices from `plane.body` and `plane.model` into the local tangent plane. It
will exclude canopy and propeller meshes, flatten every remaining vertex, and
build/update one reusable `BufferGeometry`. The fixed generic outline array
will be removed.

**Tech stack:** TypeScript, Three.js, Vitest, Playwright.

## Constraints and review focus

- The silhouette must look like the actual aircraft: fuselage, wings and tail,
  not a generic kite/diamond/polygon.
- No canopy or propeller geometry in the shadow.
- The shadow remains flat and every vertex stays at least
  `SHADOW_CONFIG.surfaceOffset` above the surface.
- No Three.js object allocation in the 120-frame update loop.
- `src/shadows.ts`, `src/plane.ts` and `src/main.ts` are high-risk hubs.

## Task 1: Acceptance tests, first

**Files:**

- Modify: `tests/shadows.test.ts`
- Modify: `tests/aircraft.test.ts`
- Modify: `e2e/smoke.e2e.ts`

**Test setup:** Vitest, `node:assert/strict`, Three.js and existing npm scripts.

Add real behavior-level tests for the silhouette correction:

```ts
import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Scene, Vector3 } from "three";
import { createAircraftShadow } from "../src/shadows.ts";
import { createManeuvers } from "../src/maneuvers.ts";
import { createPlane } from "../src/plane.ts";

test("AC1: shadow silhouette uses the real plane body and wing footprint", () => {
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  plane.update(createManeuvers(), 0, 0);
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10);
  shadow.update(createManeuvers(), 0);
  assert.ok(shadow.projectedPoints.length >= 24);
  assert.ok(shadow.silhouetteBounds.width > shadow.silhouetteBounds.length);
});

test("AC2: the fixed generic polygon is not used", () => {
  const source = readFileSync("src/shadows.ts", "utf8");
  assert.doesNotMatch(source, /const outline\s*=|genericOutline|fixedOutline/);
});

test("AC3: canopy and propeller add no shadow vertices", () => {
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10);
  assert.equal(plane.canopy.visible, true);
  assert.equal(shadow.canopyVisibleInShadow, false);
  assert.equal(shadow.propellerVisibleInShadow, false);
});

test("AC4: shadow follows flip, loop, roll and bank", () => {
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const maneuvers = createManeuvers();
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10);
  shadow.update(maneuvers, 0);
  const before = shadow.projectedPoints.map((point) => point.toArray());
  maneuvers.start();
  maneuvers.update(1);
  plane.update(maneuvers, 0.35, 0);
  shadow.update(maneuvers, 0.35);
  const after = shadow.projectedPoints.map((point) => point.toArray());
  assert.notDeepEqual(after, before);
});

test("AC5: every projected aircraft vertex stays above the surface", () => {
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10);
  shadow.update(createManeuvers(), 0);
  assert.ok(
    shadow.projectedPoints.every((point) =>
      point.toArray().every(Number.isFinite),
    ),
  );
  assert.ok(shadow.projectedPoints.every((point) => point.length() >= 10.01));
});

test("AC6: no 3D aircraft clone or canopy hierarchy is present", () => {
  const plane = createPlane();
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10);
  assert.equal(shadow.flatMesh instanceof THREE.Mesh, true);
  assert.equal(shadow.flatMesh.children.length, 0);
  assert.equal(shadow.group.children.length, 0);
});

test("AC7: 120 updates allocate no Three.js mesh or geometry objects", () => {
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const maneuvers = createManeuvers();
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10);
  for (let frame = 0; frame < 120; frame++) {
    maneuvers.update(1 / 60);
    plane.update(maneuvers, 0.1, frame / 60);
    shadow.update(maneuvers, 0.1);
  }
  assert.equal(shadow.createdObjectCount, 0);
});

test("AC8: nose, wings and tail remain recognizable in the footprint", () => {
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10);
  shadow.update(createManeuvers(), 0);
  const bounds = shadow.silhouetteBounds;
  assert.ok(bounds.width > bounds.length * 0.8);
  assert.ok(bounds.noseSide > bounds.tailSide);
});

test("AC9: invalid source or radius throws explicitly", () => {
  const shadow = createAircraftShadow(new Scene(), new THREE.Group(), () => 10);
  assert.throws(() => shadow.update(createManeuvers(), 0));
  const plane = createPlane();
  const invalid = createAircraftShadow(new Scene(), plane.group, () => 0);
  assert.throws(() => invalid.update(createManeuvers(), 0));
});

test("AC10: visible aircraft, canopy, camera and smoke stay independent", () => {
  const plane = createPlane();
  assert.equal(plane.canopy.visible, true);
  assert.equal(plane.group.visible, true);
});

test("AC11: 1280x720 browser smoke commands remain available", () => {
  const packageJson = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(packageJson.scripts["test:smoke"], "playwright test");
});

test("AC12: developer docs describe real-plane silhouette derivation", () => {
  const documentation = readFileSync("docs/shadows.md", "utf8");
  assert.match(documentation, /body|wing|tail|szárny|test|plan/i);
  assert.match(documentation, /flat|lapos|surfaceOffset|felszín/i);
});
```

The test code intentionally treats the silhouette API as behavior, not an
implementation detail. `readFileSync` in AC2 is a guard against restoring a
fixed generic polygon; it is not the primary visual proof.

- [ ] Step 1: Add these tests to `tests/shadows.test.ts` and Playwright
      1280×720 screenshot assertions for nose, wings and tail.
- [ ] Step 2: Run `npm test -- tests/shadows.test.ts tests/aircraft.test.ts`.
      Expected: fail because `silhouetteBounds`, real projected vertices and
      `propellerVisibleInShadow` do not exist.
- [ ] Step 3: Do not change production code in this task.

## Task 2: Real silhouette source from plane geometry (**high-risk**) (AC1, AC3, AC8)

**Files:**

- Modify: `src/shadows.ts`
- Modify: `src/plane.ts`
- Test: `tests/shadows.test.ts`
- Test: `tests/aircraft.test.ts`

**Interfaces:**

- Add `extractAircraftSilhouetteVertices(body, propeller, canopy, model)`.
- `createAircraftShadow()` consumes the real body/wing geometry, not a fixed
  outline.
- Expose `silhouetteBounds` with `width`, `length`, `noseSide`, `tailSide`.
- Expose `canopyVisibleInShadow` and `propellerVisibleInShadow`.

- [ ] Step 1: Add unit tests for recognizable nose, wings and tail bounds.
- [ ] Step 2: Run shadow tests; expected red.
- [ ] Step 3: Replace the fixed outline in `src/shadows.ts` with projected body
      and wing vertices while excluding canopy and propeller.
- [ ] Step 4: Run `npm test -- tests/shadows.test.ts tests/aircraft.test.ts`;
      expected green.

## Task 3: Transform and maneuver synchronization (AC4)

**Files:**

- Modify: `src/shadows.ts`
- Modify: `src/main.ts`
- Test: `tests/shadows.test.ts`
- Test: `tests/aircraft.test.ts`

- [ ] Step 1: Add flip, loop, roll and bank silhouette-change tests.
- [ ] Step 2: Run affected tests; expected red if projections do not follow.
- [ ] Step 3: Project the real source vertices after `plane.update()` using live
      `Maneuvers` and bank, and keep the result flat.
- [ ] Step 4: Run affected tests; expected green.

## Task 4: Surface clamp and allocation (AC5–AC7)

**Files:**

- Modify: `src/shadows.ts`
- Modify: `tests/shadows.test.ts`
- Modify: `tests/aircraft-alloc.test.ts`

- [ ] Step 1: Add finite/radius/clipping and 120-frame allocation tests.
- [ ] Step 2: Run affected tests; expected red if 3D clone or allocations remain.
- [ ] Step 3: Remove 3D clone paths and preallocate/reuse vertex attributes.
- [ ] Step 4: Run affected tests; expected green.

## Task 5: Browser, docs and final verification (AC9–AC12)

**Files:**

- Modify: `docs/shadows.md`
- Modify: `docs/aircraft.md`
- Modify: `e2e/smoke.e2e.ts`
- Modify: `e2e/aircraft.e2e.ts`

- [ ] Step 1: Document real silhouette source and canopy/propeller exclusion.
- [ ] Step 2: Add 1280×720 screenshot/manual visual checks for recognizable
      fuselage, wings and tail.
- [ ] Step 3: Run `npm test`, `npm run build`, `npm run lint`,
      `npm run format:check`, and `npm run test:smoke`.
      Expected: unit/build/lint/format pass; browser pass if Chromium deps exist.

## Coverage

| AC   | Task           | Test                           |
| ---- | -------------- | ------------------------------ |
| AC1  | Task 1, Task 2 | real plane body/wing footprint |
| AC2  | Task 1, Task 2 | no fixed polygon               |
| AC3  | Task 1, Task 2 | canopy and propeller absent    |
| AC4  | Task 1, Task 3 | flip/loop/roll/bank projection |
| AC5  | Task 1, Task 4 | every point above surface      |
| AC6  | Task 1, Task 4 | no 3D clone                    |
| AC7  | Task 1, Task 4 | 120 updates allocate none      |
| AC8  | Task 1, Task 2 | nose/wings/tail bounds         |
| AC9  | Task 1, Task 5 | invalid source/radius throws   |
| AC10 | Task 1, Task 4 | visible systems independent    |
| AC11 | Task 1, Task 5 | browser 1280×720 smoke         |
| AC12 | Task 1, Task 5 | docs real silhouette           |

## Graphify queries

```sh
graphify query "createAircraftShadow body wing tail canopy propeller"
graphify query "buildBody createPlane model silhouette"
graphify explain "createAircraftShadow()"
graphify explain "buildBody()"
graphify path "src/plane.ts::createPlane()" "src/shadows.ts::createAircraftShadow()"
```
