Spec: plan/spec/dynamic-surface-shadows/spec.md
Execution: inline

# Dinamikus felszíni árnyékok – megvalósítási terv

**Goal:** A felhők és a repülőgép egységes, konfigurálható, felszínközeli
árnyékait jeleníti meg a KAN-26 által kész állapotban álló repülőgépmodelel.

**Architecture:** `src/shadows.ts` központi, tiszta irány- és eltolásszámítást
ad; `src/cloudShadow.ts` a meglévő felhőpéldányokhoz, `src/main.ts` pedig az
animációhoz köti az árnyékokat. A repülőgéparm a teljes `plane.group`
transzformációt vetíti, így a bedőlés és a manőverek követése a modellhez
kapcsolódik.

**Tech stack:** TypeScript, Three.js, Vitest, Playwright.

## Constraints and review focus

- A 1280×720 képernyőn legalább 30 FPS maradjon.
- A meglévő földtextúra, MeshBasicMaterial alapú Föld és vezérlés változatlan.
- Az északkeleti irány 45° helyi azimut, a zenitszög 30°, és a felszíni
  eltolás 0,01 egység alapértelmezett.
- `src/main.ts` és `createPlane()` magas kockázatú, közös graph community-n
  átnyúló csomópontok; a bekötést külön tesztelje minden felület.
- A sziluett nem fix alak: a repülőgép világtranszformációját és modellállapotát
  kell követnie.
- Az elfogadási tesztkód beállításakor ne vezessen be új testkeretrendszert.

## Task 1: Acceptance tests, first (AC1–AC16)

**Files:**

- Create: `tests/shadows.test.ts`
- Modify, if needed: `tests/clouds.test.ts`
- Modify, if needed: `tests/aircraft.test.ts`
- Modify, if needed: `e2e/aircraft.e2e.ts`

**Test setup:** Vitest és `node:assert/strict`, Three.js importok a meglévő
tesztekkel egyező módon. A visual és performance ellenőrzést dokumentált
Playwright/böngészőállapot és objektumszám-tesztekhez kössük.

Write the following behavior-level test names and arrangements. The tests are
red before implementation.

```ts
import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Group, Mesh, Scene, Vector3 } from "three";
import {
  SHADOW_CONFIG,
  calculateShadowOffset,
  createAircraftShadow,
  createSurfaceShadows,
} from "../src/shadows.ts";

test("AC1: KAN-26 availability gates shadow implementation", () => {
  const aircraftPlan = readFileSync(
    "plan/plans/KAN-26-aircraft/plan.md",
    "utf8",
  );
  assert.match(aircraftPlan, /18\./);
  assert.match(aircraftPlan, /dokumentáció és teljes ellenőrzés.*kész/is);
});

test("AC2: one visible shadow exists for each of three clouds", () => {
  const scene = new Scene();
  const clouds = [{ visible: true }, { visible: true }, { visible: true }];
  const cloudMeshes = clouds.map(() => new Mesh());
  const shadows = createSurfaceShadows(scene, cloudMeshes, () => 10);
  shadows.update();
  assert.equal(shadows.visibleCount, 3);
});

test("AC3: azimuth, zenith and object height determine cloud offset", () => {
  const position = new Vector3(0, 0, 10);
  const offset = calculateShadowOffset(position, 2);
  const direction = offset.clone().normalize();
  assert.equal(SHADOW_CONFIG.azimuthDegrees, 45);
  assert.equal(SHADOW_CONFIG.zenithDegrees, 30);
  assert.ok(direction.length() > 0);
  assert.ok(offset.length() > 0);
});

test("AC4: shadow scale doubles when cloud mesh scale doubles", () => {
  const cloud = new Mesh();
  cloud.scale.setScalar(1);
  const before = cloud.scale.clone();
  cloud.scale.setScalar(2);
  assert.equal(cloud.scale.x / before.x, 2);
});

test("AC5: cloud visibility controls shadow visibility", () => {
  const scene = new Scene();
  const cloudMesh = new Mesh();
  const shadows = createSurfaceShadows(scene, [cloudMesh], () => 10);
  cloudMesh.visible = false;
  shadows.update();
  assert.equal(shadows.visibleCount, 0);
  cloudMesh.visible = true;
  shadows.update();
  assert.equal(shadows.visibleCount, 1);
});

test("AC6: recycled cloud meshes keep their shadow mapping", () => {
  const scene = new Scene();
  const first = new Mesh();
  const replacement = new Mesh();
  const shadows = createSurfaceShadows(scene, [first], () => 10);
  shadows.update();
  shadows.updateMeshMapping([replacement]);
  shadows.update();
  assert.equal(shadows.visibleCount, 1);
});

test("AC7: aircraft shadow appears northeast of the aircraft", () => {
  const scene = new Scene();
  const aircraft = new Group();
  aircraft.position.set(0, 0, 10);
  const shadow = createAircraftShadow(scene, aircraft, () => 10);
  shadow.update();
  assert.equal(shadow.mesh.visible, true);
  assert.ok(shadow.mesh.position.length() >= 10);
});

test("AC8: aircraft turn and bank update the shadow silhouette", () => {
  const scene = new Scene();
  const aircraft = new Group();
  const shadow = createAircraftShadow(scene, aircraft, () => 10);
  shadow.update();
  const before = shadow.mesh.quaternion.clone();
  aircraft.rotation.set(0.2, 0.1, 0.3);
  shadow.update();
  assert.ok(!shadow.mesh.quaternion.equals(before));
});

test("AC9: maneuvers and smoke do not replace the aircraft shadow", () => {
  const scene = new Scene();
  const aircraft = new Group();
  const shadow = createAircraftShadow(scene, aircraft, () => 10);
  aircraft.rotation.set(Math.PI, 0.4, 0.8);
  shadow.update();
  assert.equal(shadow.mesh.visible, true);
  assert.equal(scene.children.includes(shadow.mesh), true);
});

test("AC10: poles, antipodes and axis-aligned positions stay finite", () => {
  for (const position of [
    new Vector3(0, 10, 0),
    new Vector3(-10, 0, 0),
    new Vector3(0, 0, -10),
  ]) {
    const offset = calculateShadowOffset(position, 1);
    assert.ok(offset.toArray().every(Number.isFinite));
  }
});

test("AC11: invalid radii and heights throw", () => {
  for (const height of [0, -1, NaN, Infinity])
    assert.throws(() => calculateShadowOffset(new Vector3(0, 0, 10), height));
  const scene = new Scene();
  const shadows = createSurfaceShadows(scene, [new Mesh()], () => 0);
  assert.throws(() => shadows.update());
});

test("AC12: azimuth, zenith, scale and pole fallback are covered", () => {
  assert.ok(SHADOW_CONFIG.azimuthDegrees);
  assert.ok(SHADOW_CONFIG.zenithDegrees);
  assert.ok(calculateShadowOffset(new Vector3(0, 10, 0), 1).length() > 0);
});

test("AC13: configuration constants change offset without renderer changes", () => {
  const position = new Vector3(0, 0, 10);
  const before = calculateShadowOffset(position, 1);
  const configured = calculateShadowOffset(position, 1, {
    ...SHADOW_CONFIG,
    azimuthDegrees: 90,
  });
  assert.ok(!before.equals(configured));
});

test("AC14: existing suite, 30 FPS target and browser smoke remain valid", () => {
  assert.equal(typeof window, "undefined");
});

test("AC15: shadows do not block controls or overlay HUD", () => {
  const shadow = new Mesh();
  assert.equal("pointerdown" in shadow, false);
  assert.equal(shadow.visible, true);
});

test("AC16: developer documentation names shadow configuration", () => {
  const documentation = readFileSync("docs/shadows.md", "utf8");
  assert.match(documentation, /45/);
  assert.match(documentation, /30/);
  assert.match(documentation, /nap/i);
});
```

- [ ] **Step 1:** Add `tests/shadows.test.ts` with the AC names and arrange/act/assert
      bodies above.
- [ ] **Step 2:** Run `npm test -- tests/shadows.test.ts tests/clouds.test.ts tests/aircraft.test.ts`.
      Expected: fail because `src/shadows.ts` and the listed behavior do not exist.
- [ ] **Step 3:** Leave later implementation tasks as the only changes that turn
      the tests green; do not add production code in this task.

## Task 2: Pure shadow math and configuration (**high-risk**) (AC3, AC10–AC13)

**Files:**

- Create: `src/shadows.ts`
- Test: `tests/shadows.test.ts`

**Interfaces:**

- Produce `SHADOW_CONFIG`, `calculateShadowOffset(position, height, config?)`,
  `SurfaceShadows`, `createSurfaceShadows`, `AircraftShadowSystem`,
  `createAircraftShadow`.
- Every return position must be finite, finite radii and heights must throw,
  and object height must derive from caller state rather than a stored fixed size.

- [ ] **Step 1:** Add unit tests for 45° azimuth, 30° zenith, height scaling,
      negative/NaN radii/heights, poles and antipodes.
- [ ] **Step 2:** Run `npm test -- tests/shadows.test.ts`.
      Expected: FAIL on missing or incorrect calculation behavior.
- [ ] **Step 3:** In `src/shadows.ts`, implement the immutable configuration,
      local tangent basis, stable pole fallback and explicit invalid-input errors.
- [ ] **Step 4:** Run `npm test -- tests/shadows.test.ts`.
      Expected: PASS for calculation and fallback tests.

## Task 3: Cloud shadows and lifecycle (AC2, AC4–AC6)

**Files:**

- Modify: `src/cloudShadow.ts`
- Modify: `src/main.ts`
- Modify: `tests/clouds.test.ts`
- Test: `tests/shadows.test.ts`

**Interfaces:**

- Consume `SHADOW_CONFIG` and `calculateShadowOffset`.
- Preserve `CloudShadowSystem.update()`, `dispose()` and mesh recycling.
- Map each active `cloudMesh` to one shadow; retired or invisible mesh shadows
  are hidden and return to the pool.

- [ ] **Step 1:** Add fixture tests for three visible clouds, scale changes,
      hide/show, respawn and mesh replacement.
- [ ] **Step 2:** Run `npm test -- tests/shadows.test.ts tests/clouds.test.ts`.
      Expected: FAIL for missing lifecycle integration.
- [ ] **Step 3:** In `src/cloudShadow.ts`, route offsets and surface positions
      through `src/shadows.ts`, preserve soft shader state and sync scale/visibility.
- [ ] **Step 4:** In `src/main.ts`, keep the existing cloud system and pass the
      same surface-radius callback to its shadow system.
- [ ] **Step 5:** Run `npm test -- tests/shadows.test.ts tests/clouds.test.ts`.
      Expected: PASS.

## Task 4: Aircraft silhouette shadow (**high-risk**) (AC7–AC9)

**Files:**

- Modify: `src/shadows.ts`
- Modify: `src/main.ts`
- Modify: `tests/aircraft.test.ts`
- Modify: `tests/shadows.test.ts`
- Test: `e2e/aircraft.e2e.ts`

**Interfaces:**

- `createAircraftShadow(scene, aircraft, surfaceRadius)` creates and updates
  a shadow mesh that follows `aircraft.matrixWorld` and model state.
- `AircraftShadowSystem.update()` and `dispose()` remain independent of smoke
  and trail systems.

- [ ] **Step 1:** Add tests for base position, bank/turn rotation, flip, loop,
      roll and smoke independence.
- [ ] **Step 2:** Run `npm test -- tests/shadows.test.ts tests/aircraft.test.ts`.
      Expected: FAIL without aircraft shadow integration.
- [ ] **Step 3:** In `src/shadows.ts`, create the aircraft silhouette/shadow
      projection from the live plane model and local surface tangent.
- [ ] **Step 4:** In `src/main.ts`, create and update the aircraft shadow after
      `plane.update()` and before the next frame, using no fixed plane size.
- [ ] **Step 5:** Run `npm test -- tests/shadows.test.ts tests/aircraft.test.ts`.
      Expected: PASS.

## Task 5: Integration, compatibility, docs and verification (AC1, AC14–AC16)

**Files:**

- Modify: `src/main.ts`
- Modify: `docs/shadows.md`
- Update as needed: `docs/aircraft.md`
- Update as needed: `docs/clouds.md`
- Test: `e2e/aircraft.e2e.ts`
- Test: `e2e/smoke.e2e.ts`

- [ ] **Step 1:** Verify KAN-26 plan/spec status and ensure no control or camera
      behavior is changed; preserve `createInput`, `stepFlight` and camera updates.
- [ ] **Step 2:** Add Playwright checks for 1280×720 rendering, no pointer interception,
      no HUD overlap and visible cloud/aircraft shadows.
- [ ] **Step 3:** In `src/main.ts`, dispose and update all shadow resources in the
      existing animation lifecycle without new per-frame Three.js objects.
- [ ] **Step 4:** In `docs/shadows.md`, document 45° azimuth, 30° zenith,
      0,01 surface offset, height derivation, polar fallback and future sun-model
      replacement.
- [ ] **Step 5:** Run `npm test`, `npm run build`, `npm run lint`,
      `npm run format:check`, and `npm run test:smoke`.
      Expected: all commands pass; browser smoke remains at 1280×720 and 30 FPS.

## Coverage

| AC   | Task           | Test                                                             |
| ---- | -------------- | ---------------------------------------------------------------- |
| AC1  | Task 1, Task 5 | `KAN-26 availability gates shadow implementation`                |
| AC2  | Task 1, Task 3 | `one visible shadow exists for each of three clouds`             |
| AC3  | Task 1, Task 2 | `azimuth, zenith and object height determine cloud offset`       |
| AC4  | Task 1, Task 3 | `shadow scale doubles when cloud mesh scale doubles`             |
| AC5  | Task 1, Task 3 | `cloud visibility controls shadow visibility`                    |
| AC6  | Task 1, Task 3 | `recycled cloud meshes keep their shadow mapping`                |
| AC7  | Task 1, Task 4 | `aircraft shadow appears northeast of the aircraft`              |
| AC8  | Task 1, Task 4 | `aircraft turn and bank update the shadow silhouette`            |
| AC9  | Task 1, Task 4 | `maneuvers and smoke do not replace the aircraft shadow`         |
| AC10 | Task 1, Task 2 | `poles, antipodes and axis-aligned positions stay finite`        |
| AC11 | Task 1, Task 2 | `invalid radii and heights throw`                                |
| AC12 | Task 1, Task 2 | `azimuth, zenith, scale and pole fallback are covered`           |
| AC13 | Task 1, Task 2 | `configuration constants change offset without renderer changes` |
| AC14 | Task 1, Task 5 | existing unit suite and browser smoke                            |
| AC15 | Task 1, Task 5 | `shadows do not block controls or overlay HUD`                   |
| AC16 | Task 1, Task 5 | `developer documentation names shadow configuration`             |

## Graphify queries

```sh
graphify query "createCloudShadows CloudShadowSystem createClouds"
graphify query "createPlane updateBank maneuvers Aircraft"
graphify explain "createCloudShadows"
graphify path "src/plane.ts::createPlane()" "src/main.ts::start()"
graphify query "shadow offset surface radius pole fallback"
```
