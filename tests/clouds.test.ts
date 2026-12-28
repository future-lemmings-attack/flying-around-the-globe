// A felhőrendszer (src/clouds.ts) ritkább ágainak tesztjei: utánpótlás,
// helyhiány a csoporton belül és pólus közeli csoport.
import { afterEach, test, vi } from "vitest";
import assert from "node:assert/strict";
import { Group, Mesh, Scene, Vector3 } from "three";
import type { ShaderMaterial } from "three";
import { createClouds } from "../src/clouds.ts";
import type { CloudSystem } from "../src/clouds.ts";
import { ALTITUDE, RADIUS } from "../src/scale.ts";

const RESPAWN_THRESHOLD = 23;
/** A kép közepének kezdeti iránya a tesztekben. */
const CENTER = new Vector3(0.6, 0, 0.8);
/** A terület határa, és a 16:9-es képernyő sarkának távolsága (rad). */
const REGION_EXIT = 0.79;
const SCREEN_CORNER = 0.485;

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
  const system = createClouds(new Scene(), RADIUS, ALTITUDE, CENTER);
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
  const system = createClouds(new Scene(), 0.01, 0, CENTER);
  for (const group of groupsOf(system)) {
    assert.ok(group.children.length >= 18);
    for (const mesh of group.children.slice(1)) {
      assert.ok(mesh instanceof Mesh);
      assert.equal(mesh.position.length(), 0);
    }
  }
});

test("a pólusra kerülő új csoport felhői is érvényes helyet kapnak", () => {
  // A véletlengenerátor a Math.imul()-ra épül; ezzel az értékkel minden húzás
  // 0,25, azaz az új csoport 0,685 radiánra, +Y irányban jelenik meg. Innen
  // ez pontosan az északi pólus.
  const center = new Vector3(0, Math.cos(0.685), Math.sin(0.685));
  const system = createClouds(new Scene(), RADIUS, ALTITUDE, center);
  const cloudCount = system.clouds.length;
  vi.spyOn(Math, "imul").mockReturnValue(0x40000000 - 1013904223);
  removeClouds(system, RESPAWN_THRESHOLD);

  const group = groupsOf(system).at(-1)!;
  const north = new Vector3(0, 1, 0);
  assert.ok(group.position.clone().normalize().distanceTo(north) < 1e-6);
  const added = system.clouds.slice(cloudCount);
  assert.ok(added.length > 0);
  for (const { position } of added) {
    assert.ok(Math.abs(position.length() - 1) < 1e-10);
    assert.ok(position.distanceTo(north) < 0.1, `${position.toArray()}`);
  }
});

test("az új csoport négy másodperc alatt úszik be", () => {
  const system = createClouds(new Scene(), RADIUS, ALTITUDE, CENTER);
  const cloudCount = system.clouds.length;
  removeClouds(system, RESPAWN_THRESHOLD);
  const added = system.clouds.slice(cloudCount);
  assert.ok(added.length > 0);
  assert.ok(added.every(({ opacity }) => opacity === 0));
  system.update(0, 2);
  assert.ok(added.every(({ opacity }) => opacity === 0.5));
  system.update(0, 3);
  assert.ok(added.every(({ opacity }) => opacity === 1));
});

test("az új csoport a képernyőn kívüli belépési sávban jelenik meg", () => {
  const system = createClouds(new Scene(), RADIUS, ALTITUDE, CENTER);
  for (let round = 0; round < 10; round++) {
    const count = system.clouds.length;
    while (system.clouds.length === count) removeClouds(system, 1);
    const angle = groupsOf(system).at(-1)!.position.angleTo(CENTER);
    assert.ok(angle >= 0.67 - 1e-10 && angle <= 0.73 + 1e-10, `${angle}`);
  }
});

/**
 * A kép közepét körbeviszi a Föld körül, és minden képkockán ellenőrzi, hogy
 * a csoportok a területen belül vannak.
 *
 * @returns az áthelyezett csoportok új távolságai a kép közepétől
 */
function travel(system: CloudSystem, seconds: number): number[] {
  const step = 1 / 20;
  const axis = new Vector3(0, 1, 0);
  const center = CENTER.clone();
  const entries: number[] = [];
  const previous = new Map(
    groupsOf(system).map((group) => [group, group.position.clone()]),
  );
  for (let i = 0; i < seconds / step; i++) {
    center.applyAxisAngle(axis, 0.12 * step);
    system.update(i * step, step, center);
    for (const group of groupsOf(system)) {
      const angle = group.position.angleTo(center);
      assert.ok(angle <= REGION_EXIT + 1e-9, `${angle}`);
      if (group.position.angleTo(previous.get(group)!) > 0.1)
        entries.push(angle);
      previous.set(group, group.position.clone());
    }
  }
  return entries;
}

test("a felhők a kamera körül maradnak, és a képernyőn kívül lépnek be", () => {
  const system = createClouds(new Scene(), RADIUS, ALTITUDE, CENTER);
  const [groups, clouds] = [groupsOf(system).length, system.clouds.length];
  const entries = travel(system, 60);
  assert.ok(entries.length > groups * 4, `${entries.length}`);
  assert.ok(entries.every((angle) => angle > SCREEN_CORNER));
  // Sem a csoportok, sem a felhők száma nem változik.
  assert.equal(groupsOf(system).length, groups);
  assert.equal(system.clouds.length, clouds);

  // Az áthelyezett csoport pamacsai is a felszínnel párhuzamosak maradnak, és
  // a logikai helyük a csoportjuké mellett van.
  for (const group of groupsOf(system)) {
    const outward = new Vector3(0, 0, 1).applyQuaternion(group.quaternion);
    assert.ok(outward.angleTo(group.position) < 1e-6);
  }
  assert.ok(
    system.clouds.every(({ position }) =>
      groupsOf(system).some((g) => g.position.angleTo(position) < 0.07),
    ),
  );
});

test("a teljesen eloszlott, elhagyott csoport törlődik", () => {
  const system = createClouds(new Scene(), RADIUS, ALTITUDE, CENTER);
  removeClouds(system, system.clouds.length);
  assert.ok(groupsOf(system).some((group) => group.children.length === 0));
  travel(system, 20);
  assert.ok(groupsOf(system).every((group) => group.children.length > 0));
});

test("KAN-56 AC7: clouds fade at the edge of their region and never pop", () => {
  const center = new Vector3(1, 0, 0);
  const system = createClouds(new Scene(), 10, 0.52, center);
  const opacity = (mesh: Mesh) =>
    (mesh.material as ShaderMaterial).uniforms.uOpacity.value as number;
  const previous = new Map<Mesh, number>();
  let faded = 0;
  let clear = 0;
  // Two thirds of a round at full speed with the longest frame, so every group moves.
  for (let i = 0; i < 1300; i++) {
    center.applyAxisAngle(new Vector3(0, 1, 0), 0.065 * 0.05);
    system.update(i * 0.05, 0.05, center);
    system.clouds.forEach((cloud, index) => {
      const mesh = system.meshes[index];
      const now = opacity(mesh);
      const angle = cloud.position.angleTo(center);
      if (angle >= 0.6) assert.equal(now, 0);
      else if (angle <= 0.42) assert.equal(now, 1);
      if (now === 1) clear++;
      else if (now > 0) faded++;
      const change = Math.abs(now - (previous.get(mesh) ?? now));
      assert.ok(change <= 0.1, `${change}`);
      previous.set(mesh, now);
    });
  }
  assert.ok(clear > 1000 && faded > 1000);
});
