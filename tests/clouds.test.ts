// A felhőrendszer (src/clouds.ts) ritkább ágainak tesztjei: utánpótlás,
// helyhiány a csoporton belül és pólus közeli csoport.
import { afterEach, test, vi } from "vitest";
import assert from "node:assert/strict";
import { Group, Mesh, Scene, Vector3 } from "three";
import { createClouds } from "../src/clouds.ts";
import type { CloudSystem } from "../src/clouds.ts";

const RADIUS = 10;
const ALTITUDE = 0.14;
const RESPAWN_THRESHOLD = 23;

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * Az első `count` látható felhőt egyetlen frissítéssel eltünteti.
 *
 * @param system a módosítandó felhőrendszer
 * @param count az eltüntetendő felhők száma
 */
function removeClouds(system: CloudSystem, count: number): void {
  const visible = system.clouds.filter((cloud) => cloud.visible);
  for (const cloud of visible.slice(0, count)) cloud.drifting = true;
  system.update(0, 2);
}

/** A jelenetben lévő felhőcsoportok (a leválasztott felhők nélkül). */
const groupsOf = (system: CloudSystem) =>
  system.mesh.children.filter((child) => child instanceof Group);

test("pontosan 23 eltűnt felhő után jelenik meg egy új csoport", () => {
  const system = createClouds(new Scene(), RADIUS, ALTITUDE);
  const groupCount = groupsOf(system).length;
  const cloudCount = system.clouds.length;

  removeClouds(system, RESPAWN_THRESHOLD - 1);
  assert.equal(groupsOf(system).length, groupCount);
  assert.equal(system.clouds.length, cloudCount);

  removeClouds(system, 1);
  const groups = groupsOf(system);
  assert.equal(groups.length, groupCount + 1);
  const added = system.clouds.slice(cloudCount);
  const group = groups[groupCount];
  assert.ok(added.length >= 18 && added.length <= 28, `${added.length}`);
  assert.equal(group.children.length, added.length);
  assert.ok(
    Math.abs(group.position.length() - (RADIUS + ALTITUDE)) < 1e-8,
    "az új csoport a felhőmagasságban van",
  );
  assert.ok(added.every((cloud) => cloud.visible && !cloud.drifting));

  // A számláló újraindul: a következő csoporthoz ismét 23 felhő kell.
  removeClouds(system, RESPAWN_THRESHOLD - 1);
  assert.equal(groupsOf(system).length, groupCount + 1);
  removeClouds(system, 1);
  assert.equal(groupsOf(system).length, groupCount + 2);
});

test("ha egy felhőnek nem jut hely, a csoport közepére kerül", () => {
  // Ilyen kis gömbön a minimális távolság nagyobb az átmérőnél, ezért a
  // csoport első felhője után egyik jelölt sem felel meg.
  const system = createClouds(new Scene(), 0.01, 0);
  for (const group of groupsOf(system)) {
    assert.ok(group.children.length >= 18);
    for (const mesh of group.children.slice(1)) {
      assert.ok(mesh instanceof Mesh);
      assert.equal(mesh.position.length(), 0);
    }
  }
});

test("a pólusra kerülő új csoport felhői is érvényes helyet kapnak", () => {
  const system = createClouds(new Scene(), RADIUS, ALTITUDE);
  const cloudCount = system.clouds.length;

  // A véletlengenerátor a Math.imul()-ra épül; ezzel az értékkel minden
  // húzás ~1, így az új csoport iránya az északi pólus.
  vi.spyOn(Math, "imul").mockReturnValue(0xffffffff - 1013904223);
  removeClouds(system, RESPAWN_THRESHOLD);

  const added = system.clouds.slice(cloudCount);
  const north = new Vector3(0, 1, 0);
  assert.ok(added.length > 0);
  for (const { position } of added) {
    assert.ok(Math.abs(position.length() - 1) < 1e-10);
    assert.ok(position.distanceTo(north) < 0.1, `${position.toArray()}`);
  }
});
