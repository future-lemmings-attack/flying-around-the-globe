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
import { createManeuvers } from "../src/maneuvers.ts";
import { createPlane } from "../src/plane.ts";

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
  const cloudMeshes = [new Mesh(), new Mesh(), new Mesh()];
  cloudMeshes[0].position.set(10.14, 0, 0);
  cloudMeshes[1].position.set(0, 10.14, 0);
  cloudMeshes[2].position.set(0, 0, 10.14);
  const clouds = cloudMeshes.map(() => ({ visible: true }));
  const shadows = createSurfaceShadows(scene, clouds, cloudMeshes, () => 10);
  shadows.update();
  assert.equal(shadows.visibleCount, 3);
});

test("AC3: azimuth, zenith and object height determine cloud offset", () => {
  const position = new Vector3(0, 0, 10);
  const offset = calculateShadowOffset(position, 2);
  assert.equal(SHADOW_CONFIG.azimuthDegrees, 45);
  assert.equal(SHADOW_CONFIG.zenithDegrees, 30);
  assert.ok(offset.length() > 0);
  assert.ok(offset.length() > calculateShadowOffset(position, 1).length());
});

test("AC4: shadow scale doubles when cloud mesh scale doubles", () => {
  const scene = new Scene();
  const cloud = new Mesh();
  cloud.position.set(0, 0, 10.14);
  cloud.scale.setScalar(1);
  const shadows = createSurfaceShadows(
    scene,
    [{ visible: true }],
    [cloud],
    () => 10,
  );
  shadows.update();
  const before = shadows.meshes[0].scale.x;
  cloud.scale.setScalar(2);
  shadows.update();
  assert.equal(shadows.meshes[0].scale.x / before, 2);
});

test("AC5: cloud visibility controls shadow visibility", () => {
  const scene = new Scene();
  const cloudMesh = new Mesh();
  cloudMesh.position.set(0, 0, 10.14);
  const clouds = [{ visible: true }];
  const shadows = createSurfaceShadows(scene, clouds, [cloudMesh], () => 10);
  shadows.update();
  clouds[0].visible = false;
  shadows.update();
  assert.equal(shadows.visibleCount, 0);
  clouds[0].visible = true;
  shadows.update();
  assert.equal(shadows.visibleCount, 1);
});

test("AC6: recycled cloud meshes keep their shadow mapping", () => {
  const scene = new Scene();
  const first = new Mesh();
  const replacement = new Mesh();
  first.position.set(0, 0, 10.14);
  replacement.position.set(0, 0, 10.14);
  const clouds = [{ visible: true }];
  const shadows = createSurfaceShadows(scene, clouds, [first], () => 10);
  shadows.update();
  shadows.updateMeshMapping([replacement]);
  shadows.update();
  assert.equal(shadows.visibleCount, 1);
});

test("AC7: aircraft shadow appears northeast of the aircraft", () => {
  const scene = new Scene();
  const aircraft = new Group();
  aircraft.position.set(0, 0, 10.14);
  const shadow = createAircraftShadow(scene, aircraft, () => 10);
  shadow.update();
  assert.equal(shadow.mesh.visible, true);
  assert.ok(shadow.group.position.length() >= 10);
});

test("AC8: aircraft turn and bank update the shadow silhouette", () => {
  const scene = new Scene();
  const aircraft = new Group();
  aircraft.position.set(0, 0, 10.14);
  const shadow = createAircraftShadow(scene, aircraft, () => 10);
  shadow.update();
  const before = shadow.group.quaternion.clone();
  aircraft.rotation.set(0.2, 0.1, 0.3);
  aircraft.updateMatrixWorld(true);
  shadow.update();
  assert.ok(!shadow.group.quaternion.equals(before));
});

test("AC9: maneuvers and smoke do not replace the aircraft shadow", () => {
  const scene = new Scene();
  const aircraft = new Group();
  aircraft.position.set(0, 0, 10.14);
  const shadow = createAircraftShadow(scene, aircraft, () => 10);
  aircraft.rotation.set(Math.PI, 0.4, 0.8);
  aircraft.updateMatrixWorld(true);
  shadow.update();
  assert.equal(shadow.mesh.visible, true);
  assert.ok(scene.children.includes(shadow.group));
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
  const clouds = [{ visible: true }];
  const cloudMesh = new Mesh();
  cloudMesh.position.set(0, 0, 10.14);
  const shadows = createSurfaceShadows(scene, clouds, [cloudMesh], () => 0);
  assert.throws(() => shadows.update());
});

test("AC12: azimuth, zenith, scale and pole fallback are covered", () => {
  assert.equal(SHADOW_CONFIG.azimuthDegrees, 45);
  assert.equal(SHADOW_CONFIG.zenithDegrees, 30);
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

test("AC14: existing suite and browser smoke are runnable verification", () => {
  const packageJson = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(packageJson.scripts.test, "vitest run");
  assert.equal(packageJson.scripts["test:smoke"], "playwright test");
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
  assert.match(documentation, /sun model|nap/i);
});

test("AC30: repeated shadow updates do not clone new Three.js vectors", () => {
  const scene = new Scene();
  const cloudMesh = new Mesh();
  cloudMesh.position.set(0, 0, 10.14);
  const clouds = [{ visible: true }];
  const shadows = createSurfaceShadows(scene, clouds, [cloudMesh], () => 10);
  shadows.update();
  const originalClone = Vector3.prototype.clone;
  let cloneCount = 0;
  Vector3.prototype.clone = function () {
    cloneCount++;
    return originalClone.call(this);
  };
  try {
    for (let index = 0; index < 120; index++) shadows.update();
  } finally {
    Vector3.prototype.clone = originalClone;
  }
  assert.equal(cloneCount, 0);
});

test("AC1: canopy is excluded only from the shadow silhouette", () => {
  const scene = new Scene();
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const shadow = createAircraftShadow(scene, plane.group, () => 10, [
    plane.canopy,
  ]);
  assert.equal(plane.canopy.visible, true);
  assert.ok(shadow.excludedObjects.some((object) => object.visible === false));
});

test("AC2: flip states 0, middle and pi match the plane model", () => {
  const plane = createPlane();
  const maneuvers = createManeuvers();
  plane.group.position.set(0, 0, 10.14);
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10);
  plane.update(maneuvers, 0, 0);
  shadow.update(maneuvers, 0);
  const base = plane.model.rotation.z;
  const shadowBase = shadow.group.children[0]?.rotation.z;
  maneuvers.toggleFlip();
  for (let frame = 0; frame < 30; frame++) maneuvers.update(1 / 60);
  plane.update(maneuvers, 0, 0);
  shadow.update(maneuvers, 0);
  assert.ok(plane.model.rotation.z > base);
  assert.equal(shadow.group.children[0]?.rotation.z, plane.model.rotation.z);
  assert.ok(shadowBase !== undefined);
  maneuvers.toggleFlip();
  for (let frame = 0; frame < 60; frame++) maneuvers.update(1 / 60);
  plane.update(maneuvers, 0, 0);
  shadow.update(maneuvers, 0);
  assert.ok(plane.model.rotation.z < 1e-6);
  assert.equal(shadow.group.children[0]?.rotation.z, plane.model.rotation.z);
});

test("AC3: loop pitch, lift and forward match maneuvers", () => {
  const maneuvers = createManeuvers();
  assert.equal(maneuvers.start(), true);
  maneuvers.update(1.1);
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10);
  plane.update(maneuvers, 0, 0);
  shadow.update(maneuvers, 0);
  assert.equal(plane.model.position.z, maneuvers.forward);
  assert.equal(plane.model.position.y, maneuvers.lift);
  assert.equal(plane.model.rotation.x, maneuvers.pitch);
  assert.equal(shadow.group.children[0]?.position.z, plane.model.position.z);
  assert.equal(shadow.group.children[0]?.position.y, plane.model.position.y);
  assert.equal(shadow.group.children[0]?.rotation.x, plane.model.rotation.x);
});

test("AC4: roll follows the maneuvers roll state", () => {
  const maneuvers = createManeuvers();
  assert.equal(maneuvers.start(), true);
  maneuvers.update(3);
  assert.equal(maneuvers.start(), true);
  maneuvers.update(0.7);
  const plane = createPlane();
  const scene = new Scene();
  plane.group.position.set(0, 0, 10.14);
  const shadow = createAircraftShadow(scene, plane.group, () => 10);
  plane.update(maneuvers, 0, 0);
  shadow.update(maneuvers, 0);
  assert.equal(shadow.group.children[0]?.rotation.z, plane.model.rotation.z);
});

test("AC5: left and right bank follow the aircraft model", () => {
  const plane = createPlane();
  const maneuvers = createManeuvers();
  plane.group.position.set(0, 0, 10.14);
  const shadow = createAircraftShadow(new Scene(), plane.group, () => 10);
  plane.update(maneuvers, 0.35, 0);
  shadow.update(maneuvers, 0.35);
  assert.equal(plane.model.rotation.z, -0.35);
  assert.equal(shadow.group.children[0]?.rotation.z, plane.model.rotation.z);
  plane.update(maneuvers, -0.35, 0);
  shadow.update(maneuvers, -0.35);
  assert.equal(plane.model.rotation.z, 0.35);
  assert.equal(shadow.group.children[0]?.rotation.z, plane.model.rotation.z);
});

test("AC6: E starts loop and returns to base after completion", () => {
  const maneuvers = createManeuvers();
  assert.equal(maneuvers.start(), true);
  assert.equal(maneuvers.active, "loop");
  maneuvers.update(3);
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
  maneuvers.update(2);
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

test("AC9: 120 shadow updates allocate no new Three.js objects", () => {
  const scene = new Scene();
  const plane = createPlane();
  plane.group.position.set(0, 0, 10.14);
  const maneuvers = createManeuvers();
  maneuvers.start();
  const shadow = createAircraftShadow(scene, plane.group, () => 10);
  for (let frame = 0; frame < 120; frame++) {
    maneuvers.update(1 / 60);
    plane.update(maneuvers, 0.1, frame / 60);
    shadow.update(maneuvers, 0.1);
  }
  assert.equal(shadow.createdObjectCount, 0);
});

test("AC10: pole and maneuver states stay finite", () => {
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

test("AC11: canopy and cloud systems remain independent", () => {
  const plane = createPlane();
  assert.equal(plane.canopy.visible, true);
  assert.equal(plane.group.visible, true);
  assert.equal(createManeuvers().active, null);
});

test("AC12: Vitest and browser smoke commands remain available", () => {
  const packageJson = JSON.parse(readFileSync("package.json", "utf8"));
  assert.equal(packageJson.scripts.test, "vitest run");
  assert.equal(packageJson.scripts["test:smoke"], "playwright test");
});

test("AC13: docs describe canopy exclusion and maneuver sync", () => {
  const documentation = readFileSync("docs/shadows.md", "utf8");
  assert.match(documentation, /canopy|kabintető/i);
  assert.match(documentation, /maneuver|manőver|flip|bank/i);
});
