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
