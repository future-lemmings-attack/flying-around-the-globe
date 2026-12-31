Spec: plan/spec/KAN-39-maintain-terrain-clearance/spec.md
Execution: inline (a fejlesztő az ajánlott megoldásokat kérte)

# KAN-39 megvalósítás: Maintain Terrain Clearance

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat**, a legnagyobb god node. Csak a gép sugara, a kamera
  célpontja és egy smoke-mező változik.
- `src/earth/terrain.ts`: új függvény; a `raiseTerrain()` és az árnyékok nem változnak.
- `src/scale.ts`: **magas kockázat**, sok modul használja. Egy új konstans kerül bele.
- `src/trail.ts`, `createTrails()`: csak megjegyzés, a működését tesztek rögzítik.

## Szabályok

- Kódmódosítás után `graphify update .`. Előbb a teszt, utána a kód. Az új kódhoz angol komment
  kell, a `docs/` angol. Commit csak kérésre. Playwright egyszerre egy példányban fusson.

## Rögzített interfészek

| Hely                   | Név                            | Szerep                                               |
| ---------------------- | ------------------------------ | ---------------------------------------------------- |
| `src/earth/terrain.ts` | `smoothSurface(surfaceRadius)` | simított `SurfaceRadius`, a repülési magasság alapja |
| `src/scale.ts`         | `TERRAIN_SMOOTHING`            | a simítás sugara, `RADIUS * 0.04`                    |
| `__flightSmoke()`      | `planeOffset`                  | a gép távolsága a kép közepétől, 1 a kép széle       |

## 1. AC-tesztek — kész

**Fájlok:** `tests/terrain-flight.test.ts` (új), `tests/aircraft-alloc.test.ts`,
`tests/docs.test.ts`, `e2e/terrain.e2e.ts`. **Kritériumok:** AC1–AC9.

**Piros:** a Vitest-tesztek (hiányzó `smoothSurface()`), a dokumentáció tesztje és a böngészős AC5.
**Kezdettől zöld őr:** a meglévő `KAN-37 AC6` (AC8, csomag nélküli build). A `KAN-38 AC11`
tesztjéből kikerül a „KAN-39” szó, mert a leírás jövő idejű utalása megszűnik.

**Ellenőrzés:** `npx vitest run terrain-flight aircraft-alloc docs`,
`npx playwright test terrain.e2e -g KAN-39`.

### `tests/terrain-flight.test.ts`

```ts
// The flight above the terrain: the height of the plane and of its trails. The route is
// placed in the same way as in start() of src/main.ts. See docs/terrain.md.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "vitest";
import { MathUtils, Matrix4, Scene, Vector3 } from "three";
import {
  createGlobeGeometry,
  raiseTerrain,
  smoothSurface,
  type SurfaceRadius,
} from "../src/earth/terrain.ts";
import {
  MAX_SPEED,
  NO_CONTROLS,
  createFlight,
  latLonToVector,
} from "../src/flight.ts";
import { createManeuvers, stepFlight } from "../src/maneuvers.ts";
import { createPlane } from "../src/plane.ts";
import { FLIGHT_ALTITUDE, RADIUS } from "../src/scale.ts";
import { createTrails } from "../src/trail.ts";

const FRAME = 1 / 60;
/** The developer's copy of the package; CI does not have it. */
const realTerrain = "local-assets/earth-v1.3.0/terrain.bin";
/** Turns a height in scene units into a sample; 65535 is 0.3 units. */
const toSample = (height: number) => Math.round((height / 0.3) * 65_535);

const close = (actual: number, expected: number, epsilon = 1e-5) =>
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`);
const place = (lat: number, lon: number) =>
  latLonToVector(MathUtils.degToRad(lat), MathUtils.degToRad(lon));

/** Creates a surface. Input: the height at each row and column, in scene units. */
const terrain = (height: (row: number, column: number) => number) =>
  raiseTerrain(
    createGlobeGeometry(),
    Uint16Array.from({ length: 513 * 257 }, (_, i) =>
      toSample(height(Math.floor(i / 513), i % 513)),
    ),
  );
/** A mountain range from pole to pole: 0.24 high and four cells wide on each side. */
const ridge = (middle: number) =>
  terrain((_, column) => {
    const cells = Math.abs((column % 512) - middle);
    return 0.24 * Math.max(0, 1 - Math.min(cells, 512 - cells) / 4);
  });
const real = () => {
  const data = readFileSync(realTerrain);
  return raiseTerrain(
    createGlobeGeometry(),
    Uint16Array.from({ length: 513 * 257 }, (_, i) => data.readUInt16LE(i * 2)),
  );
};

/**
 * Flies a route with the fastest speed.
 * Input: the surface, the start, the direction, the length in seconds, whether maneuvers
 * follow each other, and what to check after every frame.
 */
function fly(
  surface: SurfaceRadius,
  from: Vector3,
  towards: Vector3,
  seconds: number,
  stunts: boolean,
  check: (state: {
    plane: ReturnType<typeof createPlane>;
    trails: ReturnType<typeof createTrails>;
    up: Vector3;
    time: number;
  }) => void,
) {
  const flightSurface = smoothSurface(surface);
  const flight = createFlight(
    from.clone(),
    towards.clone().projectOnPlane(from).normalize(),
  );
  flight.speed = MAX_SPEED;
  const keys = { ...NO_CONTROLS, accelerate: true };
  const maneuvers = createManeuvers();
  const plane = createPlane();
  const trails = createTrails(new Scene());
  const right = new Vector3();
  const basis = new Matrix4();
  for (let time = 0; time < seconds; time += FRAME) {
    if (stunts) maneuvers.start();
    stepFlight(flight, maneuvers, keys, FRAME);
    const { position, heading } = flight;
    plane.group.position
      .copy(position)
      .multiplyScalar(flightSurface(position) + FLIGHT_ALTITUDE);
    right.crossVectors(position, heading).normalize();
    plane.group.quaternion.setFromRotationMatrix(
      basis.makeBasis(right, position, heading),
    );
    plane.update(maneuvers, 0, 0);
    trails.update(plane.trailOrigins, right, FRAME);
    check({ plane, trails, up: position, time });
  }
}
const point = new Vector3();
const direction = new Vector3();
/** Returns how high a point is above the surface under it. */
const clearance = (surface: SurfaceRadius, position: Vector3) =>
  position.length() - surface(direction.copy(position).normalize());
/** Returns the lowest clearance of the drawn vertices of the trails. */
function trailClearance(
  surface: SurfaceRadius,
  { mesh }: ReturnType<typeof createTrails>,
) {
  const positions = mesh.geometry.getAttribute("position");
  // A segment has 24 indices; a row has six vertices.
  const vertices = (mesh.geometry.drawRange.count / 24 + 1) * 6;
  let lowest = Infinity;
  for (let i = 0; i < vertices; i++)
    lowest = Math.min(
      lowest,
      clearance(surface, point.fromBufferAttribute(positions, i)),
    );
  return lowest;
}

/** The routes across the mountains: the surface, the start, the direction and the time. */
const routes = {
  // Column 256 is 0°, and the ridge is crossed after about four seconds.
  "a ridge": () => [ridge(256), place(10, -15), place(10, 0), 9] as const,
  "the Himalaya": () => [real(), place(22, 84), place(40, 86), 8] as const,
};
for (const name of ["a ridge", "the Himalaya"] as const) {
  const skip = name === "the Himalaya" && !existsSync(realTerrain);

  test.skipIf(skip)(`AC1: the plane keeps its height above ${name}`, () => {
    const [surface, from, towards, seconds] = routes[name]();
    let highest = 0;
    fly(surface, from, towards, seconds, false, ({ plane, up }) => {
      highest = Math.max(highest, surface(up) - RADIUS);
      const height = clearance(surface, plane.group.position);
      assert.ok(height >= 0.35, `${height}`);
    });
    // The route really crosses a high mountain.
    assert.ok(highest > 0.2, `${highest}`);
  });

  test.skipIf(skip)(
    `AC1: no part of the plane touches ${name}, also in a maneuver`,
    { timeout: 30_000 },
    () => {
      const [surface, from, towards, seconds] = routes[name]();
      for (const stunts of [false, true]) {
        let frame = 0;
        fly(surface, from, towards, seconds, stunts, ({ plane }) => {
          // Every fourth frame is 0.04 units of the route.
          if (frame++ % 4) return;
          for (const mesh of [plane.body, plane.propeller]) {
            const positions = mesh.geometry.getAttribute("position");
            for (let i = 0; i < positions.count; i += 3) {
              point.fromBufferAttribute(positions, i);
              const height = clearance(
                surface,
                point.applyMatrix4(mesh.matrixWorld),
              );
              assert.ok(height > 0, `${height}`);
            }
          }
        });
      }
    },
  );

  test.skipIf(skip)(`AC3: the trail stays above ${name}`, () => {
    const [surface, from, towards, seconds] = routes[name]();
    for (const stunts of [false, true])
      fly(surface, from, towards, seconds, stunts, ({ trails }) => {
        const lowest = trailClearance(surface, trails);
        assert.ok(lowest > (stunts ? 0 : 0.3), `${lowest}`);
      });
  });
}

test("AC2: the height is even above the ocean and above a plateau", () => {
  // Land of 0.11 units east of column 300, which is at 30.9° E.
  const surface = terrain((_, column) =>
    column >= 300 && column < 450 ? 0.11 : 0,
  );
  const flightSurface = smoothSurface(surface);
  const height = (lat: number, lon: number) =>
    flightSurface(place(lat, lon)) + FLIGHT_ALTITUDE - RADIUS;
  // 0.4 units are 2.3°, and the shore reaches one cell, 0.7°, into the ocean.
  for (let lon = -40; lon < 27.8; lon += 0.7) close(height(0, lon), 0.52);
  for (let lon = 34; lon < 130; lon += 0.7) close(height(0, lon), 0.63, 1e-4);
  // The plane starts to climb before the shore.
  assert.ok(height(0, 30) > 0.525);
});

test("AC3: the points left above the ridge do not move with the plane", () => {
  const surface = ridge(256);
  let left: Vector3 | undefined;
  let checked = 0;
  fly(
    surface,
    place(10, -15),
    place(10, 0),
    9,
    false,
    ({ trails, plane, up }) => {
      if (!left) {
        // The left wingtip is stored in the frame in which the plane is on the top.
        if (surface(up) - RADIUS > 0.235) left = plane.trailOrigins[0].clone();
        return;
      }
      if (surface(up) > RADIUS) return;
      // The plane is above the ocean again; the nearest old point is still at the top.
      const positions = trails.mesh.geometry.getAttribute("position");
      let nearest = Infinity;
      for (let row = 0; row <= trails.mesh.geometry.drawRange.count / 24; row++)
        nearest = Math.min(
          nearest,
          point.fromBufferAttribute(positions, row * 6 + 1).distanceTo(left),
        );
      if (checked++ < 20) assert.ok(nearest < 0.03, `${nearest}`);
    },
  );
  assert.ok(checked >= 20);
});

test(
  "AC4: the height has no jump at the date line, at a pole or elsewhere",
  { timeout: 30_000 },
  () => {
    // Column 0 is the date line, so this ridge lies on it.
    const surfaces = [ridge(0), ridge(256), ridge(100)];
    if (existsSync(realTerrain)) surfaces.push(real());
    const step = MAX_SPEED * FRAME;
    const position = new Vector3();
    for (const surface of surfaces) {
      const flightSurface = smoothSurface(surface);
      for (const [from, towards] of [
        [place(0, 170), place(0, -170)],
        [place(28, -171), place(30, 170)],
        [place(-60, 120), place(60, -60.5)],
        [place(80, 30), place(89.9, 30)],
        [place(-80, 30), place(-89.9, 31)],
      ]) {
        const side = towards.projectOnPlane(from).normalize();
        let previous: number | undefined;
        for (let angle = 0; angle < 2 * Math.PI; angle += step) {
          position
            .copy(from)
            .multiplyScalar(Math.cos(angle))
            .addScaledVector(side, Math.sin(angle));
          const radius = flightSurface(position);
          if (previous !== undefined)
            assert.ok(
              Math.abs(radius - previous) <= 0.01,
              `${radius - previous} at ${position.toArray().join()}`,
            );
          previous = radius;
        }
      }
    }
    // Both sides of the date line, and every way to a pole.
    const flightSurface = smoothSurface(surfaces[0]);
    close(flightSurface(place(20, 180)), flightSurface(place(20, -180)), 1e-9);
    for (let lon = -180; lon < 180; lon += 30)
      close(
        flightSurface(place(89.9999, lon)),
        flightSurface(place(90, 0)),
        1e-3,
      );
  },
);

test("AC6: a loop above a plateau has the shape of a loop above the sea", () => {
  const shapes = [0, 0.11].map((height) => {
    const tips: Vector3[] = [];
    fly(
      terrain(() => height),
      place(0, 0),
      place(30, 0),
      2.2,
      true,
      ({ plane, up }) =>
        tips.push(plane.trailOrigins[0].clone().addScaledVector(up, -height)),
    );
    return tips;
  });
  assert.ok(shapes[0].length > 100);
  for (const [i, tip] of shapes[0].entries())
    close(tip.distanceTo(shapes[1][i]), 0, 1e-4);
});

test("AC8: the smooth globe without the package keeps one height", () => {
  const flightSurface = smoothSurface(() => RADIUS);
  for (const [lat, lon] of [
    [0, 0],
    [90, 0],
    [-30, 26],
    [12, 180],
  ])
    assert.equal(flightSurface(place(lat, lon)), RADIUS);
});
```

### `tests/aircraft-alloc.test.ts` (a fájl végére)

```ts
test("KAN-39 AC7: the height of the flight is calculated without allocation", () => {
  const flightSurface = smoothSurface(({ y }) => 10 + y * y * 0.1);
  const direction = new Vector3(0.6, 0, 0.8);
  counter.objects = 0;
  for (let i = 0; i < 100; i++) assert.ok(flightSurface(direction) > 10);
  assert.equal(counter.objects, 0);
  // The direction of the caller is only read.
  assert.deepEqual(direction.toArray(), [0.6, 0, 0.8]);
});
```

### `tests/docs.test.ts` (a fájl végére)

```ts
test("KAN-39 AC9: the flight above the terrain is documented", () => {
  const terrain = read("docs/terrain.md");
  for (const topic of [
    ...["smoothSurface()", "TERRAIN_SMOOTHING", "FLIGHT_ALTITUDE", "camera"],
    ...["## Flying above the terrain", "trail"],
  ])
    assert.ok(terrain.includes(topic), topic);
  assert.doesNotMatch(terrain, /KAN-39 changes this|Until KAN-39/);
  assert.ok(read("docs/scale.md").includes("`TERRAIN_SMOOTHING`"));
  assert.ok(read("docs/aircraft.md").includes("terrain.md"));
});
```

### `e2e/terrain.e2e.ts` (a fájl végére)

```ts
test("KAN-39 AC5: the plane follows a mountain in the middle of the picture", async ({
  page,
}) => {
  // The start (30° S) is on the top, 0.24 high; the ground falls to the sea in 5.6°.
  const mountain = Buffer.alloc(plateau.length);
  for (let i = 0; i < mountain.length / 2; i++) {
    const cells = Math.abs(Math.floor(i / 513) - 171);
    mountain.writeUInt16LE(
      Math.round(52_428 * Math.max(0, 1 - cells / 8)),
      i * 2,
    );
  }
  await page.route("**/terrain.bin", (route) =>
    route.fulfill({ body: mountain }),
  );
  await startGame(page);
  await expect
    .poll(async () => (await state(page))?.frames ?? 0)
    .toBeGreaterThan(0);
  const start = (await state(page))!;
  expect(start.planeAltitude).toBeGreaterThan(0.7);
  let now = start;
  await expect
    .poll(
      async () => {
        now = (await state(page))!;
        expect(now.planeAltitude - now.surfaceHeight).toBeGreaterThan(0.35);
        expect(Math.abs(now.cameraAltitude - 4.8)).toBeLessThan(0.02);
        expect(now.planeOffset).toBeLessThan(1e-6);
        return now.planeAltitude;
      },
      { intervals: [50] },
    )
    .toBeCloseTo(0.52, 6);
  expect(now.surfaceHeight).toBe(0);
});
```

## 2. A simított felszín — kész

**Fájlok:** `src/earth/terrain.ts`, `src/scale.ts`.

**Változás:** a `smoothSurface()` rögzített, egyenletesen elosztott térbeli eltolásokkal mintát vesz
a hely körül, és a kör széle felé nullára csökkenő súllyal átlagol. Az eltolások nem az északi
irányhoz igazodnak, ezért a póluson és a varraton sincs törés.

**Kritériumok:** AC1, AC2, AC3, AC4, AC6, AC7, AC8. **Tesztek:** `terrain-flight.test.ts` és az AC7
tesztje zöld; `terrain.test.ts` zöld marad.

## 3. Bekötés a játékba (magas kockázat) — kész

**Fájlok:** `src/main.ts`, `src/trail.ts` (megjegyzés).

**Változás:** a gép sugara a simított felszín plusz `FLIGHT_ALTITUDE`; a kamera a gépre néz, a saját
magassága marad; új smoke-mező.

**Kritériumok:** AC5, AC8. **Tesztek:** `terrain.e2e.ts` (benne `KAN-39 AC5`), `scale.e2e.ts`,
`smoke.e2e.ts`, `aircraft.e2e.ts`, `earth.e2e.ts` `KAN-37 AC6`.

## 4. Fejlesztői dokumentáció (angol) — kész

**Fájlok:** `docs/terrain.md`, `docs/scale.md`, `docs/aircraft.md`, `docs/architecture.md`,
`docs/browser-tests.md`. **Kritérium:** AC9. **Teszt:** `docs.test.ts` `KAN-39 AC9`.

## Lefedettség

| AC  | Feladat | Teszt                                                        |
| --- | ------- | ------------------------------------------------------------ |
| AC1 | 1, 2    | `terrain-flight.test.ts` AC1 (gerinc és Himalája, 2-2 teszt) |
| AC2 | 1, 2    | `terrain-flight.test.ts` AC2                                 |
| AC3 | 1, 2    | `terrain-flight.test.ts` AC3 (3 teszt)                       |
| AC4 | 1, 2    | `terrain-flight.test.ts` AC4                                 |
| AC5 | 1, 3    | `terrain.e2e.ts` `KAN-39 AC5`                                |
| AC6 | 1, 2    | `terrain-flight.test.ts` AC6                                 |
| AC7 | 1, 2    | `aircraft-alloc.test.ts` `KAN-39 AC7`                        |
| AC8 | 1, 2, 3 | `terrain-flight.test.ts` AC8; `earth.e2e.ts` `KAN-37 AC6`    |
| AC9 | 1, 4    | `docs.test.ts` `KAN-39 AC9`                                  |

## Graphify queries

- 2: `graphify explain "raiseTerrain()"`
- 3: `graphify query "FLIGHT_ALTITUDE SurfaceRadius plane.ts trail.ts"`
- 4: `graphify query "Terrain Scale Aircraft documentation"`
