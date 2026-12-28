import { test } from "vitest";
import assert from "node:assert/strict";
import {
  type Material,
  Mesh,
  NotEqualStencilFunc,
  Scene,
  Vector3,
} from "three";
import { createCloudShadows } from "../src/cloudShadow.ts";
import { createClouds } from "../src/clouds.ts";
import { ALTITUDE, RADIUS } from "../src/scale.ts";
import { AIRCRAFT_STENCIL_BIT, SHADOW_CONFIG } from "../src/shadows.ts";

/** Egy valódi felhő és az árnyéka, állítható felszínsugárral. */
function setup() {
  const scene = new Scene();
  const system = createClouds(scene, RADIUS, ALTITUDE, new Vector3(0, 0, 1));
  const cloud = system.clouds[0];
  const surface = { radius: RADIUS };
  const shadows = createCloudShadows(
    scene,
    [cloud],
    [system.meshes[0]],
    () => surface.radius,
  );
  const group = scene.children[scene.children.length - 1];
  return { scene, cloud, surface, shadows, group };
}

test("AC6: a felhőárnyék követi a felszínt és a felhő láthatóságát", () => {
  const { cloud, surface, shadows, group } = setup();
  shadows.update();
  const shadow = group.children[0] as Mesh;
  const height = () => shadow.position.length() - surface.radius;
  assert.ok(Math.abs(height() - SHADOW_CONFIG.surfaceOffset) < 1e-8);
  surface.radius = RADIUS - 1;
  shadows.update();
  assert.ok(Math.abs(height() - SHADOW_CONFIG.surfaceOffset) < 1e-8);
  cloud.visible = false;
  shadows.update();
  assert.equal(shadow.visible, false);
});

test("AC6: érvénytelen felszínsugárnál hibát jelez", () => {
  const { surface, shadows } = setup();
  for (const radius of [0, -1, NaN, Infinity]) {
    surface.radius = radius;
    assert.throws(() => shadows.update(), /felszínsugárnak/);
  }
});

test("AC6: a dispose felszabadítja az árnyék erőforrásait", () => {
  const { scene, shadows, group } = setup();
  shadows.update();
  const shadow = group.children[0] as Mesh;
  let disposed = 0;
  shadow.geometry.addEventListener("dispose", () => disposed++);
  (shadow.material as import("three").Material).addEventListener(
    "dispose",
    () => disposed++,
  );
  shadows.dispose();
  assert.equal(disposed, 2);
  assert.equal(scene.children.includes(group), false);
});

test("a felhőárnyék csak olvassa a repülő stencil-jelölését", () => {
  const { shadows, group } = setup();
  shadows.update();
  const material = (group.children[0] as Mesh).material as Material;
  assert.equal(material.stencilWrite, true);
  assert.equal(material.stencilFunc, NotEqualStencilFunc);
  assert.equal(material.stencilRef, AIRCRAFT_STENCIL_BIT);
  assert.equal(material.stencilFuncMask, AIRCRAFT_STENCIL_BIT);
  assert.equal(material.stencilWriteMask, 0);
});
