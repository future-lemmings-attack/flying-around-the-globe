Spec: plan/spec/KAN-24-aircraft-scale/spec.md
Execution: inline

# KAN-24 megvalósítás: a repülőgép és a Föld méretaránya

## Hatáselemzés (graphify)

- `start()` (`src/main.ts`): az egyetlen hely, ahol a modulok összekapcsolódnak.
  **Magas kockázat:** a kamera, a gép, a felhők és az eloszlatás sorai is
  változnak. Az egységtesztek nem futtatják, ezért e2e teszt ellenőrzi.
- `createClouds()`: a `main.ts`, a `clouds.test.ts`, a
  `cloud-shape.acceptance.test.ts` és a `cloud-shape.e2e.ts` használja.
  **Magas kockázat:** a véletlen számok sorrendje nem változhat, különben az
  egész elrendezés más lesz.
- `createPlane()`: a `main.ts`, az `aircraft.test.ts` és az
  `aircraft-alloc.test.ts` használja. Alacsony kockázat: a scale-ből a farok és
  a csíkok kezdőpontja magától következik.
- `createManeuvers()`, `createTrails()`, `createSmoke()`: ugyanez a kör, a
  csíknál a `trail.test.ts` is. Közepes kockázat a füstnél, mert a fele akkora
  köz miatt a készlet is nő.
- `dissipateClouds()`: nem változik, csak a `main.ts` más szöget ad át neki.
- `vitest.config.ts`: a lefedettség listája a `src/scale.ts`-sel bővül.

## Rögzített szerződés: `src/scale.ts`

Mellékhatás és Three.js-import nélküli modul. Mindegyik export megjegyzést kap
a jelentésével és az egységével. A `RADIUS` és a `DISSIPATE_ANGLE` kivételével
mindegyik a `RADIUS` és egy arány szorzata.

| Export                                 | Érték `RADIUS = 10` mellett              | Használja      |
| -------------------------------------- | ---------------------------------------- | -------------- |
| `RADIUS`                               | 10                                       | `main.ts`      |
| `PLANE_SCALE`                          | 0,2                                      | `plane.ts`     |
| `ALTITUDE`                             | 0,07 (a felhők magassága)                | `main.ts`      |
| `FLIGHT_ALTITUDE`                      | 0,11 (`ALTITUDE` + 0,04)                 | `main.ts`      |
| `CAMERA_ALTITUDE`                      | 1,6                                      | `main.ts`      |
| `DISSIPATE_ANGLE`                      | 0,012 rad                                | `main.ts`      |
| `CLOUD_WIDTH`, `CLOUD_HEIGHT`          | `{ min, max }`: 0,198–0,396; 0,162–0,414 | `clouds.ts`    |
| `CLOUD_GROUP_SPREAD`                   | 0,2                                      | `clouds.ts`    |
| `CLOUD_MIN_DISTANCE`                   | 0,0225                                   | `clouds.ts`    |
| `TRAIL_START_WIDTH`, `TRAIL_END_WIDTH` | 0,002; 0,007                             | `trail.ts`     |
| `LOOP_RADIUS`                          | 0,15                                     | `maneuvers.ts` |
| `PUFF_START_SIZE`, `PUFF_END_SIZE`     | 0,1; 0,3                                 | `smoke.ts`     |
| `PUFF_SPACING`                         | 0,03                                     | `smoke.ts`     |
| `PUFF_CONTACT_RADIUS`                  | 0,09                                     | `smoke.ts`     |
| `PUFF_DISPERSE_SPEED`                  | 0,25 egység/s                            | `smoke.ts`     |

A `REGION_ENTRY`, a `REGION_EXIT` és a `MAX_PUFFS` a saját moduljában marad,
mert szög, illetve darabszám, és nem függ a `RADIUS`-tól.

## 1. AC-tesztek (piros) — kész

Új fájlok: `tests/scale.test.ts`, `e2e/scale.e2e.ts`. A várt értékek szándékosan
számok, így egy elrontott arány is kiderül.

- **Teljesíti:** AC1–AC19 és AC21 bizonyítékai. Az AC20-at a teljes
  tesztkészlet, a lint és a formátumellenőrzés bizonyítja, külön teszt nélkül.
- **Piros:** a `tests/scale.test.ts` nem töltődik be, mert nincs
  `src/scale.ts`. Az e2e teszt bukik, mert a `__flightSmoke()` nem ad
  `planeAltitude` értéket.
- **Eleve teljesülő védőtesztek:** az AC1, az AC8, az AC14 és az AC19 a mai
  viselkedést rögzíti; csak a hiányzó modul miatt piros.
- **Zöld:** az egyes AC-k a lefedettségi táblázatban megadott feladat után.
- **Ellenőrzés:** `npx vitest run tests/scale.test.ts`

A teszteket egy eldobható másolatban kipróbáltam: az új értékekkel az AC21
kivételével mind zöld (a dokumentáció ott nem készült el).

### `tests/scale.test.ts`

```ts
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
```

### `e2e/scale.e2e.ts`

```ts
// A kamera és a gép tényleges magassága a futó játékban.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 640, height: 360 } });

interface ScaleState {
  frames: number;
  /** A kamera és a gép magassága a felszín felett. */
  cameraAltitude: number;
  planeAltitude: number;
  /** A kamera lemaradása a gép mögött, szögben (rad). */
  cameraLag: number;
}
const state = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as { __flightSmoke?: () => ScaleState }
      ).__flightSmoke?.() ?? null,
  );

test("AC5, AC6, AC9: a kamera 1,6, a gép 0,11 magasan halad, lemaradás nélkül", async ({
  page,
}) => {
  expect((await page.goto("/"))?.ok()).toBe(true);
  await expect
    .poll(async () => (await state(page))?.frames ?? 0)
    .toBeGreaterThan(1);
  await page.keyboard.down("w");
  await page.keyboard.down("a");
  const start = (await state(page))!.frames;
  let last = start;
  while (last < start + 40) {
    const now = (await state(page))!;
    last = now.frames;
    expect(now.planeAltitude).toBeCloseTo(0.11, 6);
    expect(Math.abs(now.cameraAltitude - 1.6)).toBeLessThan(0.02);
    // Az 5/s simítás 0,15 rad/s-nál legfeljebb kb. 0,03 rad késést ad.
    expect(now.cameraLag).toBeLessThan(0.05);
  }
});
```

## 2. Központi konstansok és a játék összekapcsolása (magas kockázat) — kész

- **Fájlok:** `src/scale.ts` (új), `src/main.ts`, `vitest.config.ts`
- **Változás:**
  - A `src/scale.ts` a fenti szerződés szerint elkészül.
  - A `main.ts` saját `RADIUS` és `ALTITUDE` konstansa megszűnik. A gép
    `FLIGHT_ALTITUDE`, a kamera `CAMERA_ALTITUDE` magasra kerül, az eloszlatás
    a `DISSIPATE_ANGLE` értéket kapja. A kamera célpontja (`ALTITUDE`), a
    simítása és a hívások sorrendje változatlan.
  - A csak `smoke` módban létező `__flightSmoke()` három mezővel bővül:
    `cameraAltitude`, `planeAltitude` és `cameraLag` (a kamera és a gép
    irányának szöge).
  - A `vitest.config.ts` lefedettségi listájába bekerül a `src/scale.ts`.
- **Teljesíti:** AC1, AC6, AC8, AC9, AC13, AC14
- **Tesztek:** az AC1, AC6, AC8, AC13 és AC14 a `tests/scale.test.ts`-ben,
  valamint az `e2e/scale.e2e.ts`. Piros: hiányzó modul; zöld: mind sikeres.
- **Ellenőrzés:** `npx vitest run tests/scale.test.ts tests/flight.test.ts` és
  `npx playwright test e2e/scale.e2e.ts`

## 3. Repülőgép és hurok — kész

- **Fájlok:** `src/plane.ts`, `src/maneuvers.ts`
- **Változás:** a modell a `PLANE_SCALE`, a hurok a `LOOP_RADIUS` értéket a
  `scale.ts`-ből veszi, a helyi konstansok megszűnnek. A modell geometriája és
  a manőverek ideje nem változik.
- **Teljesíti:** AC2, AC3, AC5, AC7, AC18
- **Tesztek:** az azonos nevű AC-tesztek. Piros: a gép és a hurok a régi, dupla
  mérettel buktatja őket; zöld: mind sikeres. Az `aircraft.test.ts`
  irányítási és manővertesztjei módosítás nélkül zöldek.
- **Ellenőrzés:** `npx vitest run tests/scale.test.ts tests/aircraft.test.ts tests/aircraft-alloc.test.ts`

## 4. Felhők (magas kockázat) — kész

- **Fájlok:** `src/clouds.ts`, `tests/clouds.test.ts`
- **Változás:**
  - A felhő szélessége és magassága a `CLOUD_WIDTH` és a `CLOUD_HEIGHT` két
    széle között, a csoport szórása és a legkisebb köz a `scale.ts`-ből jön. A
    `random()` hívások száma és sorrendje nem változik.
  - `REGION_ENTRY` 0,25–0,29, `REGION_EXIT` 0,33 rad. A felettük lévő
    megjegyzés az új képsarok-távolságokat adja meg: 16:9-en 0,13, 21:9-en
    0,17, 32:9-en 0,29 rad.
  - A `clouds.test.ts` a `RADIUS` és az `ALTITUDE` értékét a `scale.ts`-ből
    veszi. A `REGION_EXIT` 0,33, a `SCREEN_CORNER` 0,171 lesz.
- **Teljesíti:** AC10, AC11, AC12
- **Tesztek:** az azonos nevű AC-tesztek, és a `tests/clouds.test.ts` három
  frissített tesztje:
  - „a pólusra kerülő új csoport…”: 0,25-ös húzásnál a csoport 0,26 radiánra
    kerül → pontosan a pólusra.
  - „az új csoport a képernyőn kívüli belépési sávban…”: 10 pótlás → mindegyik
    0,25–0,29 rad között.
  - „a felhők a kamera körül maradnak…”: 60 s repülés → minden belépés
    messzebb van a 21:9-es kép sarkánál (0,171 rad).
- **Ellenőrzés:** `npx vitest run tests/scale.test.ts tests/clouds.test.ts tests/cloud-shape.acceptance.test.ts`

## 5. Csík és füst — kész

- **Fájlok:** `src/trail.ts`, `src/smoke.ts`, `tests/aircraft.test.ts`
- **Változás:** a csík két szélessége, a füst mérete, köze, érintési távolsága
  és sodródása a `scale.ts`-ből jön, a helyi konstansok megszűnnek. A
  `MAX_PUFFS` 480 lesz. Az idők és az átlátszóság nem változnak.
- **Teljesíti:** AC4 (ekkor használja már minden modul a `scale.ts`-t), AC15,
  AC16, AC17, AC19
- **Tesztek:** az azonos nevű AC-tesztek, és egy frissített teszt: az
  `aircraft.test.ts` KAN-26-os „AC20” tesztje 240 helyett 480-as készletet vár.
- **Ellenőrzés:** `npx vitest run tests/scale.test.ts tests/aircraft.test.ts tests/aircraft-alloc.test.ts tests/trail.test.ts`

## 6. Dokumentáció — kész

- **Fájlok:** `docs/scale.md` (új), `docs/aircraft.md`, `docs/clouds.md`; mind
  angolul
- **Változás:**
  - `docs/scale.md`: `Constants` (minden export, arány, érték, felhasználó
    modul), `Relations` (miért marad azonos a látszó méret, mi függ mitől),
    `Tuning` (mit kell együtt módosítani; `MAX_PUFFS`, `REGION_*`),
    `Manual checks` (a spec hat lépése).
  - `docs/aircraft.md`: `LOOP_RADIUS`, `MAX_PUFFS`, `SPACING` sorok az új
    névvel és értékkel; a `src/scale.ts` a fájllistában.
  - `docs/clouds.md`: méretek, szórás, `REGION_*`, képsarok-távolságok, a
    0,012 radiános érintés; a `main.ts` konstansai helyett `src/scale.ts`.
- **Teljesíti:** AC21
- **Teszt:** `AC21` a `tests/scale.test.ts`-ben. Piros: nincs `docs/scale.md`;
  zöld: minden fejezet, konstans és új érték szerepel.
- **Ellenőrzés:** `npx vitest run tests/scale.test.ts` és
  `npx prettier --check docs`

## 7. Teljes ellenőrzés — kész

- `graphify update .`
- Egymással párhuzamosan: `npm run lint`, `npm run format:check`,
  `npm run test:coverage`, `npm run build`. Utána külön, mert szoftveresen
  rajzol és időérzékeny: `npm run test:smoke`.
- A spec hat kézi lépése. Amit böngésző és GPU nélkül nem lehet megítélni
  (látvány, valódi képkockasebesség), azt a zárójelentés „nem ellenőrzött”
  jelöléssel a fejlesztőre hagyja.
- **Teljesíti:** AC20, és a többi AC végső igazolása követelményenként.

## Lefedettség

| AC   | Feladat | Teszt                                                           |
| ---- | ------- | --------------------------------------------------------------- |
| AC1  | 2       | `scale.test.ts` AC1                                             |
| AC2  | 3       | `scale.test.ts` AC2                                             |
| AC3  | 3       | `scale.test.ts` AC3                                             |
| AC4  | 2–5     | `scale.test.ts` AC4                                             |
| AC5  | 2, 3    | `scale.test.ts` AC5, `scale.e2e.ts`, 1. kézi lépés              |
| AC6  | 2       | `scale.test.ts` AC6, `scale.e2e.ts`, 2. kézi lépés              |
| AC7  | 3       | `scale.test.ts` AC7                                             |
| AC8  | 2       | `scale.test.ts` AC8, `flight.test.ts`, 3. kézi lépés            |
| AC9  | 2       | `scale.e2e.ts` (lemaradás), 3. kézi lépés (simaság)             |
| AC10 | 4       | `scale.test.ts` AC10, 2. kézi lépés                             |
| AC11 | 4       | `scale.test.ts` AC11                                            |
| AC12 | 4       | `scale.test.ts` AC12, `clouds.test.ts`                          |
| AC13 | 2       | `scale.test.ts` AC13 és AC4 (a `main.ts` hívása), 5. kézi lépés |
| AC14 | 2, 4    | `scale.test.ts` AC14, `clouds.test.ts`, `cloud-shape` tesztek   |
| AC15 | 3, 5    | `scale.test.ts` AC15, 4. kézi lépés                             |
| AC16 | 3, 5    | `scale.test.ts` AC16, 4. kézi lépés                             |
| AC17 | 3, 5    | `scale.test.ts` AC17                                            |
| AC18 | 3       | `scale.test.ts` AC18, 4. kézi lépés                             |
| AC19 | 5       | `scale.test.ts` AC19, `aircraft-alloc.test.ts`, 6. kézi lépés   |
| AC20 | 7       | teljes tesztkészlet, lint, formátum, build                      |
| AC21 | 6       | `scale.test.ts` AC21                                            |

## Graphify queries

- 1. feladat: `graphify explain "createClouds()"`, `graphify explain "createPlane()"`
- 2. feladat: `graphify query "main.ts altitude camera clouds"`, `graphify explain "dissipateClouds()"`
- 3. feladat: `graphify explain "createPlane()"`, `graphify explain "createManeuvers()"`
- 4. feladat: `graphify explain "recycleGroups()"`, `graphify path "clouds.test.ts" "createClouds()"`
- 5. feladat: `graphify explain "createSmoke()"`, `graphify explain "createTrails()"`
- 6. feladat: `graphify query "docs aircraft clouds tuning manual checks"`
