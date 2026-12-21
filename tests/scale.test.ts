// A méretarányok (src/scale.ts) elfogadási tesztjei. A várt értékek szándékosan
// számok, nem a konstansok: így egy elrontott arány is kiderül.
import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Box3, Group, Matrix4, Mesh, Scene, Vector3 } from "three";
import { createClouds } from "../src/clouds.ts";
import type { CloudSystem } from "../src/clouds.ts";
import {
  CRUISE_SPEED,
  MAX_SPEED,
  MIN_SPEED,
  createFlight,
  dissipateClouds,
  turnRate,
  updateBank,
} from "../src/flight.ts";
import type { Cloud } from "../src/flight.ts";
import { createManeuvers, stepFlight } from "../src/maneuvers.ts";
import type { Maneuvers } from "../src/maneuvers.ts";
import { createPlane } from "../src/plane.ts";
import {
  ALTITUDE,
  CAMERA_ALTITUDE,
  DISSIPATE_ANGLE,
  FLIGHT_ALTITUDE,
  RADIUS,
} from "../src/scale.ts";
import { MAX_PUFFS, PUFF_LIFETIME, createSmoke } from "../src/smoke.ts";
import { createTrails } from "../src/trail.ts";

const FRAME = 1 / 60;
const FAR = new Vector3(100, 100, 100);
const CENTER = new Vector3(0.6, 0, 0.8);
const NO_KEYS = { accelerate: false, brake: false, left: false, right: false };
const close = (actual: number, expected: number, epsilon = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`);
const source = (name: string) => readFileSync(`src/${name}.ts`, "utf8");

/** A gép a pályáján, ugyanúgy elhelyezve, ahogy a `main.ts` teszi. */
function placePlane(
  plane: ReturnType<typeof createPlane>,
  maneuvers: Maneuvers,
  bank = 0,
  flight = createFlight(new Vector3(1, 0, 0), new Vector3(0, 1, 0)),
) {
  const right = new Vector3().crossVectors(flight.position, flight.heading);
  plane.group.position
    .copy(flight.position)
    .multiplyScalar(RADIUS + FLIGHT_ALTITUDE);
  plane.group.quaternion.setFromRotationMatrix(
    new Matrix4().makeBasis(right, flight.position, flight.heading),
  );
  plane.update(maneuvers, bank, 0);
  return right;
}

/** A gép törzsének és szárnyának mérete a jelenetben. */
function planeSize() {
  const plane = createPlane();
  plane.update(createManeuvers(), 0, 0);
  return new Box3().setFromObject(plane.body, true).getSize(new Vector3());
}

const groupsOf = (system: CloudSystem) =>
  system.mesh.children.filter((child) => child instanceof Group);
const newClouds = () => createClouds(new Scene(), RADIUS, ALTITUDE, CENTER);

// --- Repülőgép és konstansok ---

test("AC1: a Föld sugara 10", () => {
  assert.equal(RADIUS, 10);
});

test("AC2: a gép modelljének scale értéke minden tengelyen 0,2", () => {
  for (const value of createPlane().model.scale.toArray()) close(value, 0.2);
});

test("AC3: a szárnyfesztáv kb. 1:50, a törzshossz kb. 1:52", () => {
  const { x: span, z: length } = planeSize();
  close((span / 10) * 50, 1, 0.03);
  close((length / 10) * 52, 1, 0.03);
});

test("AC4: minden méret a scale.ts-ből jön, a RADIUS arányaként", () => {
  const users: Record<string, string[]> = {
    main: [
      "RADIUS",
      "ALTITUDE",
      "FLIGHT_ALTITUDE",
      "CAMERA_ALTITUDE",
      "DISSIPATE_ANGLE",
    ],
    plane: ["PLANE_SCALE"],
    clouds: [
      "CLOUD_WIDTH",
      "CLOUD_HEIGHT",
      "CLOUD_GROUP_SPREAD",
      "CLOUD_MIN_DISTANCE",
    ],
    trail: ["TRAIL_START_WIDTH", "TRAIL_END_WIDTH"],
    smoke: [
      "PUFF_START_SIZE",
      "PUFF_END_SIZE",
      "PUFF_SPACING",
      "PUFF_CONTACT_RADIUS",
      "PUFF_DISPERSE_SPEED",
    ],
    maneuvers: ["LOOP_RADIUS"],
  };
  const scale = source("scale");
  for (const [file, names] of Object.entries(users)) {
    const code = source(file);
    const imported = /import \{([^}]*)\} from "\.\/scale\.ts"/.exec(code)?.[1];
    assert.ok(imported, `${file}.ts nem importál a scale.ts-ből`);
    for (const name of names) {
      assert.match(imported, new RegExp(`\\b${name}\\b`), `${file}: ${name}`);
      // Az importon kívül is szerepel, és nincs helyi másolata.
      assert.ok(code.split(new RegExp(`\\b${name}\\b`)).length > 2, name);
      assert.doesNotMatch(code, new RegExp(`(const|let) ${name}\\b`));
      const value = new RegExp(`export const ${name}\\b([^;]*);`).exec(scale);
      assert.ok(value, `hiányzik: ${name}`);
      // A szög és maga a sugár nem arány, minden más a sugárból számolódik.
      if (name !== "RADIUS" && name !== "DISSIPATE_ANGLE")
        assert.match(value[1], /\bRADIUS \*/, name);
    }
  }
  // A main.ts-ben nem marad szám a távolságok és az eloszlatás helyén.
  const main = source("main");
  assert.doesNotMatch(main, /(RADIUS|ALTITUDE) \+ [\d.]/);
  assert.match(main, /createClouds\(\s*scene,\s*RADIUS,\s*ALTITUDE,/);
  assert.match(main, /dissipateClouds\([^)]*\bDISSIPATE_ANGLE\b/);
});

// --- Kamera és magasság ---

test("AC5: a kamera 1,6 magasan van, a gép látszó mérete nem változik", () => {
  close(CAMERA_ALTITUDE, 1.6);
  const distance = CAMERA_ALTITUDE - FLIGHT_ALTITUDE;
  close(distance, 1.49);
  // Korábban 0,404 egység széles volt a gép, 2,98 egységre a kamerától.
  const before = 2 * Math.atan(0.404 / 2 / 2.98);
  const now = 2 * Math.atan(planeSize().x / 2 / distance);
  close(now / before, 1, 0.02);
});

test("AC6: a gép 0,11, a felhők 0,07 egységre vannak a felszíntől", () => {
  close(FLIGHT_ALTITUDE, 0.11);
  close(ALTITUDE, 0.07);
  const plane = createPlane();
  placePlane(plane, createManeuvers());
  close(plane.center.length() - 10, 0.11);
  for (const group of groupsOf(newClouds()))
    close(group.position.length() - 10, 0.07);
});

test("AC7: manőver közben a gép nem ér a felszínhez és a kamerához", () => {
  const plane = createPlane();
  const points = [plane.body, plane.propeller].flatMap((mesh) => {
    const position = mesh.geometry.getAttribute("position");
    return Array.from({ length: position.count }, (_, i) => ({
      mesh,
      point: new Vector3().fromBufferAttribute(position, i),
    }));
  });
  const camera = new Vector3(10 + CAMERA_ALTITUDE, 0, 0);
  const world = new Vector3();
  const seen = new Set<string>();
  for (const flipped of [false, true])
    for (const bank of [-0.448, 0, 0.448]) {
      const maneuvers = createManeuvers();
      if (flipped) maneuvers.toggleFlip();
      // Egymás után a hurok és az orsó.
      for (let run = 0; run < 2; run++) {
        maneuvers.start();
        while (maneuvers.active) {
          seen.add(maneuvers.active);
          maneuvers.update(1 / 20);
          placePlane(plane, maneuvers, bank);
          assert.ok(plane.center.distanceTo(camera) >= 1);
          let lowest = Infinity;
          for (const { mesh, point } of points)
            lowest = Math.min(
              lowest,
              world.copy(point).applyMatrix4(mesh.matrixWorld).lengthSq(),
            );
          assert.ok(Math.sqrt(lowest) > 10, `${Math.sqrt(lowest)}`);
        }
      }
    }
  assert.deepEqual([...seen], ["loop", "roll"]);
});

test("AC8: a sebességek, a fordulás és a bedőlés változatlan", () => {
  assert.deepEqual([MIN_SPEED, CRUISE_SPEED, MAX_SPEED], [0.06, 0.09, 0.15]);
  assert.equal(turnRate({ ...NO_KEYS, left: true }), 1.4);
  assert.equal(turnRate({ ...NO_KEYS, right: true }), -1.4);
  let bank = 0;
  for (let i = 0; i < 300; i++)
    bank = updateBank(bank, { ...NO_KEYS, left: true }, FRAME);
  close(bank, 0.448, 1e-3);
});

// --- Felhők ---

test("AC10: minden felhő mérete a fele a korábbinak", () => {
  for (const group of groupsOf(newClouds()))
    for (const { scale } of group.children) {
      assert.ok(scale.x >= 0.198 - 1e-9 && scale.x <= 0.396 + 1e-9);
      assert.ok(scale.y >= 0.162 - 1e-9 && scale.y <= 0.414 + 1e-9);
    }
});

test("AC11: 240 felhő van, a csoportjuk közepétől legfeljebb 0,27-re", () => {
  const system = newClouds();
  assert.equal(system.clouds.length, 240);
  system.update(0, 0);
  let index = 0;
  for (const group of groupsOf(system))
    for (let i = 0; i < group.children.length; i++) {
      const { position } = system.clouds[index++];
      const distance = position.angleTo(group.position) * 10;
      assert.ok(distance <= 0.27 + 1e-6, `${distance}`);
    }
});

test("AC12: a csoportok 0,25–0,29 radiánra lépnek be, 0,33-nál távoznak", () => {
  // Pótlás: a felhők eltüntetése után megjelenő új csoportok.
  const system = newClouds();
  for (let round = 0; round < 5; round++) {
    const count = system.clouds.length;
    const visible = system.clouds.filter((cloud) => cloud.visible);
    for (const cloud of visible.slice(0, 23)) cloud.drifting = true;
    system.update(0, 2);
    assert.ok(system.clouds.length > count);
    const angle = groupsOf(system).at(-1)!.position.angleTo(CENTER);
    assert.ok(angle >= 0.25 - 1e-9 && angle <= 0.29 + 1e-9, `${angle}`);
  }

  // Áthelyezés: repülés közben a lemaradó csoportok elöl térnek vissza.
  const moving = newClouds();
  const center = CENTER.clone();
  const before = groupsOf(moving).map((group) => group.position.clone());
  let moved = 0;
  for (let i = 0; i < 600; i++) {
    center.applyAxisAngle(new Vector3(0, 1, 0), MAX_SPEED / 20);
    moving.update(i / 20, 1 / 20, center);
    groupsOf(moving).forEach((group, j) => {
      const angle = group.position.angleTo(center);
      assert.ok(angle <= 0.33 + 1e-9, `${angle}`);
      if (group.position.angleTo(before[j]) > 0.1) {
        moved++;
        assert.ok(angle >= 0.25 - 1e-9 && angle <= 0.29 + 1e-9, `${angle}`);
      }
      before[j].copy(group.position);
    });
  }
  assert.ok(moved > 11, `${moved}`);
});

test("AC13: 0,011 radiánról meglöki a felhőt, 0,013 radiánról nem", () => {
  close(DISSIPATE_ANGLE, 0.012, 1e-12);
  const cloudAt = (angle: number): Cloud => ({
    position: new Vector3(Math.cos(angle), 0, Math.sin(angle)),
    velocity: new Vector3(),
    visible: true,
    drifting: false,
    opacity: 1,
  });
  const clouds = [cloudAt(0.011), cloudAt(0.013)];
  const { position, heading } = createFlight(
    new Vector3(1, 0, 0),
    new Vector3(0, 1, 0),
  );
  assert.equal(
    dissipateClouds(clouds, position, DISSIPATE_ANGLE, heading),
    true,
  );
  assert.deepEqual(
    clouds.map(({ drifting }) => drifting),
    [true, false],
  );
});

test("AC14: a meglökött felhők elhalványulnak, 23 után új csoport jön", () => {
  const system = newClouds();
  system.update(0, 0);
  const groups = groupsOf(system).length;
  const heading = new Vector3(0, 1, 0);
  const removed = () => system.clouds.filter((cloud) => !cloud.visible).length;
  while (removed() < 23) {
    assert.equal(groupsOf(system).length, groups);
    const cloud = system.clouds.find(({ visible }) => visible)!;
    // A többi felhőt kihagyva egyszerre egyet lök meg.
    assert.ok(
      dissipateClouds(
        [cloud],
        cloud.position.clone(),
        DISSIPATE_ANGLE,
        heading,
      ),
    );
    system.update(0, 0.5);
    assert.ok(cloud.visible && cloud.opacity > 0 && cloud.opacity < 1);
    system.update(0, 1);
    assert.equal(cloud.visible, false);
  }
  assert.equal(groupsOf(system).length, groups + 1);
});

// --- Csík, füst és hurok ---

test("AC15: a csík a szárnyvégen kezdődik, 0,002-ről 0,007-re szélesedik", () => {
  const plane = createPlane();
  const trails = createTrails(new Scene());
  const maneuvers = createManeuvers();
  const flight = createFlight(new Vector3(1, 0, 0), new Vector3(0, 1, 0));
  const position = trails.mesh.geometry.getAttribute("position");
  /** Egy sor adott csíkjának középpontja és félszélessége. */
  const section = (row: number, strand: number) => {
    const at = (side: number) =>
      new Vector3().fromBufferAttribute(position, row * 6 + strand * 3 + side);
    return { middle: at(1), width: at(1).distanceTo(at(2)) };
  };
  maneuvers.start();
  for (let i = 0; i < 90; i++) {
    stepFlight(flight, maneuvers, { ...NO_KEYS, left: true }, FRAME);
    const right = placePlane(plane, maneuvers, 0.3, flight);
    trails.update(plane.trailOrigins, right, FRAME);
    // Szakaszonként és csíkonként 12 index; az utolsó sor a csík eleje.
    const head = trails.mesh.geometry.drawRange.count / 24;
    for (const strand of [0, 1]) {
      const { middle, width } = section(head, strand);
      assert.ok(middle.distanceTo(plane.trailOrigins[strand]) < 1e-5);
      close(width, 0.002, 1e-5);
    }
  }
  // A legrégebbi sor majdnem 0,9 s-os, ezért közel a végső szélességű.
  const { width } = section(0, 0);
  assert.ok(width > 0.0066 && width <= 0.007 + 1e-5, `${width}`);
});

/** Egy kirajzolt füstpamacs helye és mérete. */
const puff = (smoke: ReturnType<typeof createSmoke>, i: number) => {
  const matrix = new Matrix4().fromArray(
    smoke.mesh.instanceMatrix.array,
    i * 16,
  );
  return {
    position: new Vector3().setFromMatrixPosition(matrix),
    size: new Vector3().setFromMatrixColumn(matrix, 0).length(),
  };
};

test("AC16: a füst a farokból indul, köze, mérete és érintése a fele", () => {
  const plane = createPlane();
  placePlane(plane, createManeuvers());
  /** Egyetlen pamacs a gép farkánál, a füst utána kikapcsol. */
  const single = () => {
    const smoke = createSmoke(new Scene());
    smoke.toggle();
    smoke.update(plane.tail, FAR, FRAME);
    smoke.toggle();
    assert.equal(smoke.mesh.count, 1);
    return smoke;
  };
  const smoke = single();
  assert.ok(puff(smoke, 0).position.distanceTo(plane.tail) < 1e-5);
  // A farok a gép közepe mögött van, a modell hátsó végénél.
  close(plane.tail.y - plane.center.y, -0.088, 1e-6);
  close(puff(smoke, 0).size, 0.1, 1e-5);
  smoke.update(FAR, FAR, PUFF_LIFETIME - 0.01);
  close(puff(smoke, 0).size, 0.3, 1e-3);

  for (const [distance, left] of [
    [0.08, 0],
    [0.1, 1],
  ]) {
    const touched = single();
    touched.update(FAR, FAR, 1.5);
    const near = plane.tail.clone().add(new Vector3(0, 0, distance));
    touched.update(FAR, near, FRAME);
    touched.update(FAR, FAR, 0.7);
    assert.equal(touched.mesh.count, left, `${distance}`);
  }

  const line = createSmoke(new Scene());
  line.toggle();
  const tail = new Vector3(0, 10, 0);
  for (let i = 0; i < 60; i++) {
    tail.x += 1.5 * FRAME;
    line.update(tail, FAR, FRAME);
  }
  const xs = Array.from(
    { length: line.mesh.count },
    (_, i) => puff(line, i).position.x,
  ).sort((a, b) => a - b);
  assert.ok(xs.length > 40);
  for (let i = 1; i < xs.length; i++) close(xs[i] - xs[i - 1], 0.03, 1e-4);
});

test("AC17: a leggyorsabb, folyamatosan hurkoló gép füstje is belefér", () => {
  const plane = createPlane();
  const smoke = createSmoke(new Scene());
  const flight = createFlight(new Vector3(1, 0, 0), new Vector3(0, 1, 0));
  flight.speed = MAX_SPEED;
  smoke.toggle();
  let maneuvers = createManeuvers();
  let most = 0;
  for (let i = 0; i < 20 * 60; i++) {
    // Az új állapot első manővere mindig hurok.
    if (!maneuvers.active) (maneuvers = createManeuvers()).start();
    stepFlight(flight, maneuvers, { ...NO_KEYS, accelerate: true }, FRAME);
    placePlane(plane, maneuvers, 0, flight);
    smoke.update(plane.tail, FAR, FRAME);
    most = Math.max(most, smoke.mesh.count);
  }
  assert.equal(MAX_PUFFS, 480);
  // A 240-es készlet már kevés lenne. Ha nem telik be, egy pamacs helye sem
  // íródik felül a 6 másodperc letelte előtt.
  assert.ok(most > 240 && most < MAX_PUFFS, `${most}`);
});

test("AC18: a hurok sugara 0,15, az ideje továbbra is 2,2 másodperc", () => {
  const maneuvers = createManeuvers();
  maneuvers.start();
  let [highest, furthest, time] = [0, 0, 0];
  while (maneuvers.active) {
    maneuvers.update(1 / 600);
    time += 1 / 600;
    highest = Math.max(highest, maneuvers.lift);
    furthest = Math.max(furthest, Math.abs(maneuvers.forward));
  }
  close(highest, 0.3, 1e-4);
  close(furthest, 0.15, 1e-4);
  close(time, 2.2, 0.005);
});

// --- Teljesítmény és dokumentáció ---

test("AC19: a rajzolási hívások és a felhők száma nem nő", () => {
  const scene = new Scene();
  scene.add(createPlane().group);
  createTrails(scene);
  createSmoke(scene);
  let meshes = 0;
  scene.traverse((object) => (meshes += Number(object instanceof Mesh)));
  assert.equal(meshes, 3 + 1 + 1);
  assert.equal(newClouds().clouds.length, 240);
});

test("AC21: a dokumentáció leírja az arányokat és a kézi ellenőrzést", () => {
  const doc = readFileSync("docs/scale.md", "utf8");
  for (const heading of ["Constants", "Relations", "Tuning", "Manual checks"])
    assert.match(doc, new RegExp(`^## ${heading}$`, "m"));
  // Minden exportált konstans szerepel a leírásban.
  for (const [, name] of source("scale").matchAll(/export const (\w+)/g))
    assert.ok(doc.includes(`\`${name}\``), name);
  const aircraft = readFileSync("docs/aircraft.md", "utf8");
  assert.match(aircraft, /`LOOP_RADIUS`.*0\.15/);
  assert.match(aircraft, /`MAX_PUFFS`.*480/);
  const clouds = readFileSync("docs/clouds.md", "utf8");
  assert.match(clouds, /`REGION_ENTRY`.*0\.25–0\.29 rad/);
  assert.match(clouds, /`REGION_EXIT`.*0\.33 rad/);
  assert.doesNotMatch(clouds, /0\.025 rad|ALTITUDE = 0\.14/);
});
