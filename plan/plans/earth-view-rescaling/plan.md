Spec: plan/spec/earth-view-rescaling/spec.md
Execution: inline (minden feladat a fő munkamenetben, sorban, egy átnézéssel a végén)

# Earth View Rescaling: megvalósítási terv

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat**, a legnagyobb god node. Csak a látómező
  (létrehozás, átméretezés) és a smoke-állapot változik.
- `src/scale.ts`: **magas kockázat**, hét modul és szinte minden jelenetteszt használja. Csak
  értékek változnak, és két új konstans kerül be.
- `src/flight.ts`, `turnRate()`: **magas kockázat**, az `advanceFlight()` és az
  `updateBank()` is hívja. A bedőlés függetlenedik a fordulási sebességtől.
- `src/shadows.ts`, `SHADOW_CONFIG`: a `cloudShadow.ts` és négy teszt olvassa. Az értéke
  marad, a forrása változik.
- `src/earth/graphicsProbe.ts`, `createProbeScene()`: egyetlen használója a
  `measureFrameTimes()`.

## Szabályok

- Kódkeresés előtt `graphify query`, kódmódosítás után `graphify update .`.
- Előbb a teszt (piros), utána a kód (zöld). Az új kódhoz angol komment kell (cél, bemenet,
  visszatérési érték). A `docs/` angol. Commit csak a fejlesztő kérésére.
- Playwright egyszerre csak egy példányban fusson, mert a Vite zárolja a projektet.

## Rögzített interfészek

| Hely            | Név                   | Szerep                                            |
| --------------- | --------------------- | ------------------------------------------------- |
| `src/camera.ts` | `verticalFov(aspect)` | szélesség / magasság → függőleges látómező fokban |
| `src/scale.ts`  | `SHADOW_ALTITUDE`     | az árnyékok magassága, 0,08                       |
| `src/scale.ts`  | `CLOUD_PUSH_SPEED`    | a meglökött felhő kezdősebessége, 0,3 egység/s    |
| smoke-állapot   | `cameraFov`           | a játék kamerájának függőleges látómezeje fokban  |

## 1. feladat: elfogadási tesztek (piros) — kész

Fájlok: `tests/camera.test.ts` (új), `tests/scale.test.ts`, `e2e/scale.e2e.ts`.

A `tests/scale.test.ts` a KAN-24 számait ellenőrzi. Az elavult tesztjei helyére az alábbiak
kerülnek, a segédfüggvényei maradnak. A továbbra is érvényes tesztek neve `KAN-24` előtagot
kap: sugár, scale, fesztáv, a konstansok forrása, a hurok sugara. A KAN-24 füsttesztjének
(AC16) törzse változatlanul az AC13 egyik tesztje lesz.

Várt állapot a feladat végén: piros minden AC-teszt, kivéve az AC13, az AC14 és az AC4
böngészős tesztje. Ezek azt védik, ami nem változhat, ezért már most is zöldek.

**`tests/camera.test.ts`** (a hiányzó `src/camera.ts` miatt piros)

```ts
// The field of view of the game (src/camera.ts) and what it shows of the globe.
import { expect, test } from "vitest";
import { MathUtils, PerspectiveCamera, Ray, Sphere, Vector3 } from "three";
import { verticalFov } from "../src/camera.ts";
import { CAMERA_ALTITUDE, RADIUS } from "../src/scale.ts";

/** The horizontal angle in degrees that belongs to a vertical one. */
const horizontal = (fov: number, aspect: number) =>
  MathUtils.radToDeg(
    2 * Math.atan(Math.tan(MathUtils.degToRad(fov) / 2) * aspect),
  );

test("AC3: the view is 42 degrees high up to 16:9, then its width stays", () => {
  for (const aspect of [9 / 19.5, 4 / 3, 16 / 9])
    expect(verticalFov(aspect)).toBeCloseTo(42, 9);
  // 2 * atan(tan(21°) * 16 / 9)
  expect(horizontal(42, 16 / 9)).toBeCloseTo(68.62, 1);
  for (const aspect of [21 / 9, 32 / 9])
    expect(horizontal(verticalFov(aspect), aspect)).toBeCloseTo(
      horizontal(42, 16 / 9),
      9,
    );
});

test("AC4: every corner shows the globe, even when the camera lags", () => {
  const globe = new Sphere(new Vector3(), RADIUS);
  for (const aspect of [9 / 19.5, 4 / 3, 16 / 9, 21 / 9, 32 / 9])
    // The camera follows with 5/s, so at 0.05 rad/s it is about 0.01 rad behind.
    for (const lag of [0, 0.02]) {
      const camera = new PerspectiveCamera(verticalFov(aspect), aspect);
      camera.position
        .set(0, Math.sin(-lag), Math.cos(lag))
        .multiplyScalar(RADIUS + CAMERA_ALTITUDE);
      camera.lookAt(0, 0, RADIUS);
      camera.updateMatrixWorld();
      for (const x of [-1, 1])
        for (const y of [-1, 1]) {
          const direction = new Vector3(x, y, 0.5)
            .unproject(camera)
            .sub(camera.position)
            .normalize();
          const ray = new Ray(camera.position, direction);
          expect(ray.intersectsSphere(globe), `${aspect} ${x} ${y}`).toBe(true);
        }
    }
});
```

**`tests/scale.test.ts`** (piros: a régi számok miatt, az AC11 a hiányzó konstans miatt)

```ts
/** Egységnyi hossz képernyőpontban, az 1920 × 1080-as kép közepén. */
const pixelsPerUnit = (distance: number) =>
  1080 / (2 * distance * Math.tan((21 * Math.PI) / 180));

test("AC1: a kamera 4,8 magasan van, a gép 125–140 képpont széles", () => {
  close(RADIUS, 10);
  close(CAMERA_ALTITUDE, 4.8);
  for (const value of createPlane().model.scale.toArray()) close(value, 0.4);
  const pixels =
    planeSize().x * pixelsPerUnit(CAMERA_ALTITUDE - FLIGHT_ALTITUDE);
  assert.ok(pixels >= 125 && pixels <= 140, `${pixels}`);
});

test("AC2: a 4K térkép egy képpontja legfeljebb 4,6 képernyőpont", () => {
  const texel = (2 * Math.PI * RADIUS) / 4096;
  const pixels = texel * pixelsPerUnit(CAMERA_ALTITUDE);
  assert.ok(pixels > 4 && pixels <= 4.6, `${pixels}`);
});

test("AC5: 0,02, 0,03 és 0,05 rad/s, egy kör 200–220 másodperc", () => {
  assert.deepEqual([MIN_SPEED, CRUISE_SPEED, MAX_SPEED], [0.02, 0.03, 0.05]);
  assert.deepEqual(
    [MIN_SPEED, CRUISE_SPEED, MAX_SPEED].map(toKmh),
    [160, 240, 400],
  );
  const start = new Vector3(1, 0, 0);
  const flight = createFlight(start, new Vector3(0, 1, 0));
  let time = 0;
  // Az egyenlítői indulástól a körbeérésig: az y újra pozitívra vált.
  let previous: number;
  do {
    previous = flight.position.y;
    advanceFlight(flight, NO_KEYS, FRAME);
    time += FRAME;
  } while (time < 1 || !(previous < 0 && flight.position.y >= 0));
  assert.ok(time >= 200 && time <= 220, `${time}`);
});

test("AC6: a fordulás 0,47 rad/s, a bedőlés és a kanyar íve marad", () => {
  const left = { ...NO_KEYS, left: true };
  assert.equal(turnRate(left), 0.47);
  assert.equal(turnRate({ ...NO_KEYS, right: true }), -0.47);
  let bank = 0;
  for (let i = 0; i < 300; i++) bank = updateBank(bank, left, FRAME);
  close(bank, 0.448, 1e-3);

  const flight = createFlight(new Vector3(1, 0, 0), new Vector3(0, 1, 0));
  // A beállás után egy teljes kör két legtávolabbi pontja adja az átmérőt.
  for (let i = 0; i < 180; i++) advanceFlight(flight, left, FRAME);
  const from = flight.position.clone();
  let diameter = 0;
  for (let i = 0; i < 14 * 60; i++) {
    advanceFlight(flight, left, FRAME);
    diameter = Math.max(diameter, flight.position.angleTo(from));
  }
  // Korábban 0,09 rad/s haladás és 1,4 rad/s fordulás volt.
  close(diameter / 2 / Math.atan(0.09 / 1.4), 1, 0.05);
});

test("AC7: a gép és a felhők egyaránt 0,52 magasan vannak", () => {
  close(FLIGHT_ALTITUDE, 0.52);
  close(ALTITUDE, 0.52);
  const plane = createPlane();
  placePlane(plane, createManeuvers());
  close(plane.center.length() - 10, 0.52);
  for (const group of groupsOf(newClouds()))
    close(group.position.length() - 10, 0.52);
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
          assert.ok(plane.center.distanceTo(camera) >= 3);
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

test("AC8: 240 felhő van, 2,5-szeres méretben és szórással", () => {
  const system = newClouds();
  assert.equal(system.clouds.length, 240);
  system.update(0, 0);
  let index = 0;
  let furthest = 0;
  for (const group of groupsOf(system))
    for (const { scale } of group.children) {
      assert.ok(scale.x >= 0.495 - 1e-9 && scale.x <= 0.99 + 1e-9);
      assert.ok(scale.y >= 0.405 - 1e-9 && scale.y <= 1.035 + 1e-9);
      const { position } = system.clouds[index++];
      furthest = Math.max(furthest, position.angleTo(group.position) * 10);
    }
  assert.ok(furthest > 0.486 && furthest <= 0.675 + 1e-6, `${furthest}`);
});

test("AC9: a csoportok a 16:9-es képen kívül lépnek be és távoznak", () => {
  /** Egy felhőrendszer a játék árnyékaival; a két lista sorrendje azonos. */
  const withShadows = () => {
    const scene = new Scene();
    const system = createClouds(scene, RADIUS, ALTITUDE, CENTER);
    const shadows = createCloudShadows(
      scene,
      system.clouds,
      system.meshes,
      () => RADIUS,
    );
    return { system, shadows, drawn: scene.children.at(-1)!.children };
  };
  /** Egy most belépett csoport helye, felhőinek és árnyékaiknak négy sarka. */
  const expectEntry = (
    { system, shadows, drawn }: ReturnType<typeof withShadows>,
    group: Object3D,
    center: Vector3,
  ) => {
    shadows.update();
    const angle = group.position.angleTo(center);
    assert.ok(angle >= 0.67 - 1e-9 && angle <= 0.73 + 1e-9, `${angle}`);
    group.updateWorldMatrix(true, true);
    const visible = group.children.flatMap((cloud) => {
      const shadow = drawn[system.meshes.indexOf(cloud as Mesh)];
      shadow.updateWorldMatrix(true, false);
      return [cloud, shadow];
    });
    for (const mesh of visible)
      for (const x of [-0.5, 0.5])
        for (const y of [-0.5, 0.5]) {
          const corner = new Vector3(x, y, 0).applyMatrix4(mesh.matrixWorld);
          // A 16:9-es kép sarka 0,485 radiánra van a közepétől.
          assert.ok(corner.angleTo(center) > 0.485);
        }
  };
  // Pótlás: a felhők eltüntetése után megjelenő új csoportok.
  const replaced = withShadows();
  const { system } = replaced;
  for (let round = 0; round < 5; round++) {
    const count = system.clouds.length;
    const visible = system.clouds.filter((cloud) => cloud.visible);
    for (const cloud of visible.slice(0, 23)) cloud.drifting = true;
    system.update(0, 2);
    assert.ok(system.clouds.length > count);
    expectEntry(replaced, groupsOf(system).at(-1)!, CENTER);
  }

  // Áthelyezés: repülés közben a lemaradó csoportok elöl térnek vissza.
  const recycled = withShadows();
  const moving = recycled.system;
  const center = CENTER.clone();
  const before = groupsOf(moving).map((group) => group.position.clone());
  let moved = 0;
  let furthest = 0;
  for (let i = 0; i < 1500; i++) {
    center.applyAxisAngle(new Vector3(0, 1, 0), MAX_SPEED / 20);
    moving.update(i / 20, 1 / 20, center);
    groupsOf(moving).forEach((group, j) => {
      furthest = Math.max(furthest, group.position.angleTo(center));
      if (group.position.angleTo(before[j]) > 0.1) {
        moved++;
        expectEntry(recycled, group, center);
      }
      before[j].copy(group.position);
    });
  }
  assert.ok(moved > 11, `${moved}`);
  assert.ok(furthest > 0.78 && furthest <= 0.79 + 1e-9, `${furthest}`);
});

test("AC10: 0,029 radiánról 0,3 egység/s-mal meglöki, 0,031-ről nem", () => {
  const cloudAt = (angle: number): Cloud => ({
    position: new Vector3(Math.cos(angle), 0, Math.sin(angle)),
    velocity: new Vector3(),
    visible: true,
    drifting: false,
    opacity: 1,
  });
  const clouds = [cloudAt(0.029), cloudAt(0.031)];
  const { position, heading } = createFlight(
    new Vector3(1, 0, 0),
    new Vector3(0, 1, 0),
  );
  assert.ok(dissipateClouds(clouds, position, DISSIPATE_ANGLE, heading));
  assert.deepEqual(
    clouds.map(({ drifting }) => drifting),
    [true, false],
  );
  close(clouds[0].velocity.length(), 0.3);
});

test("AC10: a meglökött felhők elhalványulnak, 23 után új csoport jön", () => {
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

test("AC11: az árnyékok 0,08 magasan vannak, a gépé 0,3-del tolódik el", () => {
  assert.match(source("scale"), /export const SHADOW_ALTITUDE = RADIUS \*/);
  assert.match(source("shadows"), /surfaceOffset: SHADOW_ALTITUDE\b/);
  const scene = new Scene();
  const plane = createPlane();
  const maneuvers = createManeuvers();
  placePlane(plane, maneuvers);
  const shadow = createAircraftShadow(scene, plane.group, () => RADIUS);
  shadow.update(maneuvers, 0, plane.model);
  const { position } = shadow.group;
  close(position.length() - 10, 0.08);
  const up = plane.group.position.clone().normalize();
  close(position.clone().projectOnPlane(up).length(), 0.3, 0.02);

  const system = createClouds(scene, RADIUS, ALTITUDE, CENTER);
  system.update(0, 0);
  createCloudShadows(
    scene,
    system.clouds,
    system.meshes,
    () => RADIUS,
  ).update();
  const shadows = scene.children.at(-1)!.children;
  assert.equal(shadows.length, 240);
  for (const cloud of shadows) close(cloud.position.length() - 10, 0.08);
});

test("AC12: a csík 0,006-ról 0,021-re szélesedik, legalább 0,75 hosszú", () => {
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
  /** Az utolsó sor a csík eleje; szakaszonként és csíkonként 12 index. */
  const head = () => trails.mesh.geometry.drawRange.count / 24;
  /** Repülés képkockánként, közben a csík elejének ellenőrzése. */
  const fly = (seconds: number, left: boolean) => {
    for (let i = 0; i < seconds * 60; i++) {
      stepFlight(flight, maneuvers, { ...NO_KEYS, left }, FRAME);
      const right = placePlane(plane, maneuvers, left ? 0.3 : 0, flight);
      trails.update(plane.trailOrigins, right, FRAME);
      for (const strand of [0, 1]) {
        const { middle, width } = section(head(), strand);
        assert.ok(middle.distanceTo(plane.trailOrigins[strand]) < 1e-5);
        close(width, 0.006, 1e-5);
      }
    }
  };
  maneuvers.start();
  fly(2, true);
  // 2,7 másodpercnél hosszabb egyenes után a kanyar már nincs a csíkban.
  fly(5, false);
  const { middle, width } = section(0, 0);
  assert.ok(width > 0.0204 && width <= 0.021 + 1e-5, `${width}`);
  const length = middle.distanceTo(plane.trailOrigins[0]);
  // 2,7 s alatt 0,03 rad/s-mal legfeljebb 0,86 egységet halad.
  assert.ok(length >= 0.75 && length <= 0.86, `${length}`);
});

test("AC13: a leggyorsabb, folyamatosan hurkoló gép füstje is belefér", () => {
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
  assert.equal(PUFF_LIFETIME, 6);
  // Ha nem telik be, egy pamacs helye sem íródik felül a 6 másodperc előtt.
  assert.ok(most > 60 && most < MAX_PUFFS, `${most}`);
});

test("AC14: a jelenet hálóinak száma nem nő", () => {
  const scene = new Scene();
  scene.add(createPlane().group);
  createTrails(scene);
  createSmoke(scene);
  const system = createClouds(scene, RADIUS, ALTITUDE, CENTER);
  createCloudShadows(
    scene,
    system.clouds,
    system.meshes,
    () => RADIUS,
  ).update();
  let meshes = 0;
  scene.traverse((object) => (meshes += Number(object instanceof Mesh)));
  assert.equal(meshes, 3 + 1 + 1 + 240 + 240);
});

test("AC16: a dokumentáció az új értékeket és a nézet szabályait írja le", () => {
  const read = (name: string) => readFileSync(`docs/${name}.md`, "utf8");
  const doc = read("scale");
  for (const heading of ["Constants", "Relations", "Tuning", "Manual checks"])
    assert.match(doc, new RegExp(`^## ${heading}$`, "m"));
  // Minden exportált konstans szerepel a leírásban.
  for (const [, name] of source("scale").matchAll(/export const (\w+)/g))
    assert.ok(doc.includes(`\`${name}\``), name);
  assert.match(doc, /`CAMERA_ALTITUDE`.*4\.8/);
  assert.match(doc, /`FLIGHT_ALTITUDE`.*0\.52/);
  assert.match(doc, /`verticalFov\(\)`/);
  assert.match(doc, /16:9/);
  // A térkép felbontása és a kamera magassága közötti összefüggés.
  assert.match(doc, /4K.*4\.5/);
  const aircraft = read("aircraft");
  assert.match(aircraft, /`CRUISE_SPEED`.*0\.02, 0\.03, 0\.05 rad\/s/);
  assert.match(aircraft, /`TURN_SPEED`.*0\.47/);
  assert.match(aircraft, /`LIFETIME`.*2\.7 s/);
  assert.match(aircraft, /`LOOP_RADIUS`.*0\.3/);
  assert.match(aircraft, /`MAX_PUFFS`.*480/);
  const clouds = read("clouds");
  assert.match(clouds, /`REGION_ENTRY`.*0\.67–0\.73 rad/);
  assert.match(clouds, /`REGION_EXIT`.*0\.79 rad/);
  assert.match(clouds, /`CLOUD_DRIFT_SPEED`.*0\.0017/);
  assert.match(read("shadows"), /`SHADOW_ALTITUDE`/);
  assert.match(read("architecture"), /src\/camera\.ts/);
  assert.match(read("graphics-quality"), /field of view/);
});
```

**`e2e/scale.e2e.ts`** (piros: régi magasságok, hiányzó `cameraFov`, rögzített látómező)

```ts
// The camera, the plane and the visible part of the globe in the running game.
import { expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 640, height: 360 } });

interface ScaleState {
  frames: number;
  /** Height of the camera and of the plane above the surface. */
  cameraAltitude: number;
  planeAltitude: number;
  /** How far the camera is behind the plane, as an angle (rad). */
  cameraLag: number;
  /** The vertical field of view in degrees. */
  cameraFov: number;
}
const state = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as { __flightSmoke?: () => ScaleState }
      ).__flightSmoke?.() ?? null,
  );
/** Starts the game and waits until it is flying. */
const fly = async (page: Page) => {
  await startGame(page);
  await expect
    .poll(async () => (await state(page))?.frames ?? 0)
    .toBeGreaterThan(1);
};
/** Waits until the game has drawn two more frames. */
const nextFrames = async (page: Page) => {
  const { frames } = (await state(page))!;
  await expect
    .poll(async () => (await state(page))!.frames)
    .toBeGreaterThan(frames + 1);
};

test("AC1, AC7: the camera is 4.8 and the plane 0.52 above the surface", async ({
  page,
}) => {
  await fly(page);
  await page.keyboard.down("w");
  await page.keyboard.down("a");
  const start = (await state(page))!.frames;
  let last = start;
  while (last < start + 40) {
    const now = (await state(page))!;
    last = now.frames;
    expect(now.planeAltitude).toBeCloseTo(0.52, 6);
    expect(Math.abs(now.cameraAltitude - 4.8)).toBeLessThan(0.02);
    // Following with 5/s at 0.05 rad/s leaves the camera about 0.01 rad behind.
    expect(now.cameraLag).toBeLessThan(0.02);
  }
});

test("AC3, AC4: the view follows the window, and every corner shows the globe", async ({
  page,
}) => {
  await fly(page);
  for (const [width, height, fov] of [
    [640, 360, 42],
    [840, 360, 32.6],
    [390, 844, 42],
    [640, 360, 42],
  ]) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(async () => (await state(page))!.cameraFov)
      .toBeCloseTo(fov, 1);
    await nextFrames(page);
    const image = (await page.screenshot()).toString("base64");
    const corners = await page.evaluate(async (data) => {
      const picture = new Image();
      picture.src = `data:image/png;base64,${data}`;
      await picture.decode();
      const canvas = document.createElement("canvas");
      canvas.width = picture.width;
      canvas.height = picture.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(picture, 0, 0);
      return [1, canvas.width - 2].flatMap((x) =>
        [1, canvas.height - 2].map((y) => [
          ...context.getImageData(x, y, 1, 1).data.slice(0, 3),
        ]),
      );
    }, image);
    // The background of the scene is 0x071e31.
    for (const corner of corners)
      expect(
        Math.max(...[7, 30, 49].map((value, i) => Math.abs(value - corner[i]))),
        `${width}x${height}: ${corners.join(" | ")}`,
      ).toBeGreaterThan(3);
  }
});

test("AC15: the graphics probe uses the altitude and the view of the game", async ({
  page,
}) => {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
  const views = await page.evaluate(async () => {
    const paths = ["/src/earth/graphicsProbe.ts", "/@id/three"];
    const { measureFrameTimes } = (await import(
      paths[0]
    )) as typeof import("../src/earth/graphicsProbe.ts");
    const THREE = (await import(paths[1])) as typeof import("three");
    const renderer = new THREE.WebGLRenderer();
    const views: { altitude: number; fov: number }[] = [];
    for (const [width, height] of [
      [320, 180],
      [420, 180],
    ]) {
      renderer.setSize(width, height);
      const controller = new AbortController();
      renderer.render = (_, camera) => {
        const { position, fov } = camera as import("three").PerspectiveCamera;
        views.push({ altitude: position.length() - 10, fov });
        controller.abort(new Error("seen"));
      };
      await measureFrameTimes(renderer, controller.signal).catch(() => {});
    }
    return views;
  });
  expect(views).toHaveLength(2);
  for (const { altitude } of views) expect(altitude).toBeCloseTo(4.8, 6);
  expect(views[0].fov).toBeCloseTo(42, 6);
  expect(views[1].fov).toBeCloseTo(32.6, 1);
});

test("AC17: the top of a plane inside a cloud stays above the cloud", async ({
  page,
}) => {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
  const result = await page.evaluate(async () => {
    const paths = [
      ...["/@id/three", "/src/clouds.ts", "/src/plane.ts"],
      ...["/src/maneuvers.ts", "/src/scale.ts"],
    ];
    const THREE = (await import(paths[0])) as typeof import("three");
    const { createClouds } = (await import(
      paths[1]
    )) as typeof import("../src/clouds.ts");
    const { createPlane } = (await import(
      paths[2]
    )) as typeof import("../src/plane.ts");
    const { createManeuvers } = (await import(
      paths[3]
    )) as typeof import("../src/maneuvers.ts");
    const { RADIUS, ALTITUDE, FLIGHT_ALTITUDE } = (await import(
      paths[4]
    )) as typeof import("../src/scale.ts");

    const size = 256;
    const renderer = new THREE.WebGLRenderer({ antialias: false });
    renderer.setSize(size, size);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xffffff, 2));
    const up = new THREE.Vector3(0, 0, 1);
    const plane = createPlane();
    plane.group.position.set(0, 0, RADIUS + FLIGHT_ALTITUDE);
    plane.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
    scene.add(plane.group);
    plane.update(createManeuvers(), 0, 0);
    plane.canopy.visible = plane.propeller.visible = false;
    const system = createClouds(scene, RADIUS, ALTITUDE, up);
    system.mesh.visible = false;
    const cloud = system.meshes[0];
    scene.add(cloud);
    cloud.position.set(0, 0, RADIUS + ALTITUDE);
    cloud.quaternion.identity();
    cloud.scale.set(1, 1, 1);
    const camera = new THREE.OrthographicCamera(-0.3, 0.3, 0.3, -0.3, 0.1, 30);
    camera.position.z = 20;

    const capture = () => {
      renderer.render(scene, camera);
      const gl = renderer.getContext();
      const pixels = new Uint8Array(size * size * 4);
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels;
    };
    const withCloud = capture();
    cloud.visible = false;
    const alone = capture();
    // A red body and a green sheet at the height of the cloud show which part of the
    // body is above the cloud. Without the sheet the whole body is red.
    const body = plane.body as import("three").Mesh;
    body.material = new THREE.MeshBasicMaterial({ color: 0xff0000 });
    const whole = capture();
    const sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({ color: 0x00ff00 }),
    );
    sheet.position.z = RADIUS + ALTITUDE;
    scene.add(sheet);
    const cut = capture();

    const counts = { above: 0, aboveChanged: 0, below: 0, belowChanged: 0 };
    for (let i = 0; i < whole.length; i += 4) {
      if (whole[i] < 128) continue;
      const change = Math.max(
        ...[0, 1, 2].map((c) => Math.abs(withCloud[i + c] - alone[i + c])),
      );
      if (cut[i] >= 128) {
        counts.above++;
        if (change > 2) counts.aboveChanged++;
      } else {
        counts.below++;
        if (change > 2) counts.belowChanged++;
      }
    }
    return counts;
  });
  expect(result.above).toBeGreaterThan(500);
  expect(result.aboveChanged).toBe(0);
  expect(result.below).toBeGreaterThan(100);
  expect(result.belowChanged / result.below).toBeGreaterThan(0.8);
});
```

Parancs: `npx vitest run tests/camera.test.ts tests/scale.test.ts`, majd
`npx playwright test e2e/scale.e2e.ts`.

## 2. feladat: látómező (AC3, AC4, AC15) — kész

- Fájlok: `src/camera.ts` (új), `src/main.ts` (**magas kockázat**),
  `src/earth/graphicsProbe.ts`.
- Változás: a `verticalFov()` a képarányból számol. A játék induláskor és átméretezéskor, a
  mérés a saját képarányával használja. A `cameraFov` bekerül a smoke-állapotba.
- Tesztek: `tests/camera.test.ts` AC3 és AC4, `e2e/scale.e2e.ts` AC3–AC4 és AC15.
  Egységteszt: „the view is continuous at 16:9”; 16:9-nél 0,001-gyel szélesebb képaránynál
  0,1 foknál kisebb az eltérés 42-től.
- Parancs: `npx vitest run tests/camera.test.ts`, `npm run typecheck`, lint, prettier.

## 3. feladat: méretek és magasságok (AC1, AC2, AC7, AC8, AC11) — kész

- Fájlok: `src/scale.ts` (**magas kockázat**), `src/shadows.ts`, `tests/scale.test.ts`.
- Változás: a spec táblázatának új arányai, `SHADOW_ALTITUDE` és `CLOUD_PUSH_SPEED`. A
  `SHADOW_CONFIG.surfaceOffset` a `SHADOW_ALTITUDE` értékét veszi át.
- Tesztek: a fenti AC-tesztek. Egységteszt: a KAN-24 AC4 (minden méret a `scale.ts`-ből jön)
  listájába bekerül a `shadows: SHADOW_ALTITUDE` és a `flight: CLOUD_PUSH_SPEED`; előbb
  piros, a 4. feladat végén zöld.
- Parancs: `npx vitest run tests/scale.test.ts tests/shadows.test.ts
tests/cloud-shadow.test.ts tests/shadow-maneuver-height.test.ts`.

## 4. feladat: repülés (AC5, AC6, AC10) — kész

- Fájlok: `src/flight.ts` (**magas kockázat**), `tests/aircraft.test.ts`,
  `tests/flight.test.ts`, `e2e/mobile-controls.e2e.ts`.
- Változás: új sebességszintek, `TURN_SPEED` = 0,47 mint alapértelmezett fordulás, a
  bedőlés saját `MAX_BANK` = 0,448 értékkel, a felhő lökése `CLOUD_PUSH_SPEED`.
- Tesztek: AC5, AC6, AC10. Egységteszt (`tests/aircraft.test.ts`): „a bedőlés nem függ a
  fordulás sebességétől”; W-vel és anélkül, balra tartva 3 s után is 0,448 ± 0,001. A régi
  számokhoz igazodó határok a tempóhoz igazodnak: 1 s fordulás után 0,3 (volt 0,5), 1 s
  haladás után 0,02 (volt 0,05), a mobiltesztben 0,03 ± 0,005 (volt 0,09 ± 0,01).
- Parancs: `npx vitest run tests/scale.test.ts tests/aircraft.test.ts tests/flight.test.ts
tests/aircraft-alloc.test.ts tests/compass.test.ts tests/virtualJoystick.test.ts`.

## 5. feladat: felhők területe (AC8, AC9) — kész

- Fájlok: `src/clouds.ts`, `tests/clouds.test.ts`.
- Változás: `REGION_ENTRY`, `REGION_EXIT`, `CLOUD_DRIFT_SPEED` és a hozzájuk tartozó
  megjegyzések.
- Tesztek: AC8, AC9. A `tests/clouds.test.ts` meglévő tesztjei az új határokkal: belépés
  0,42–0,47, kilépés 0,52, képsarok 0,286.
- Parancs: `npx vitest run tests/scale.test.ts tests/clouds.test.ts
tests/cloud-shape.acceptance.test.ts`.

## 6. feladat: csík (AC12, AC13, AC14) — kész

- Fájlok: `src/trail.ts`, `tests/aircraft.test.ts`, `tests/trail.test.ts`.
- Változás: élettartam 2,7 s, mintavétel 0,0375 s, 80 minta. A szélesség a 3. feladatból jön.
- Tesztek: AC12; az AC13 és az AC14 zöld marad. A KAN-26 AC28 tesztje 2,7 s-ot vár.
- Parancs: `npx vitest run tests/scale.test.ts tests/trail.test.ts tests/aircraft.test.ts
tests/aircraft-alloc.test.ts`.

## 7. feladat: dokumentáció (AC16) — kész

- Fájlok: `docs/scale.md`, `docs/aircraft.md`, `docs/clouds.md`, `docs/shadows.md`,
  `docs/architecture.md`, `docs/graphics-quality.md`, `docs/earth-surface.md`,
  `docs/compass.md`, `docs/browser-tests.md`, ahol érintett.
- Változás: új értékek, a látómező szabálya, a térképfelbontás és a kameramagasság
  összefüggése, a füst és a teljes kör viszonya, kézi ellenőrzés.
- Teszt: AC16.

## 8. feladat: záró ellenőrzés — kész

- `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run build`.
- Az érintett Vitest-fájlok, és a jelenetet használó böngészős tesztek egymás után.
- A képen lévő felhők átlagos számának mérése a régi és az új értékekkel; képernyőkép a
  valódi 4K csomaggal, 16:9-ben és 21:9-ben.
- `graphify update .`, majd a követelmény–teszt táblázat.

Végrehajtás közben derült ki: az `e2e/cloud-shadow-fix.e2e.ts` és az
`e2e/shadow-aircraft-layering.e2e.ts` a játék magasságaival már nem talált átfedést az
árnyék és a gép között. Rögzített, alacsony magasságot kaptak, a várt értékeik maradtak.

## Második kör: kétszeres gép, felhők a gép magasságában

A fejlesztő a 4,8-as kamerát túl távolinak, a 3,2-est elfogadhatónak, de lágyabbnak találta.
A döntés: kamera 4,8, kétszer akkora gép, a felhők a géppel egy magasságban (0,52).
Az 1. feladat tesztjei fent már az új értékeket tartalmazzák, az 1–8. feladat szövegében a
régi számok helyett ez a rész érvényes.

Hatás: a `PLANE_SCALE`, a `LOOP_RADIUS`, a `PUFF_*` és a `TRAIL_*` konstansokat csak a saját
moduljuk olvassa, kódot nem kell bennük módosítani. **Magas kockázat** a közös magasság: a
gép metszi a felhő lapját, és az árnyékok böngészős tesztjei ezeket a magasságokat használják.

### 9. feladat: elfogadási tesztek (piros) — kész

- Fájlok: `tests/scale.test.ts`, `e2e/scale.e2e.ts`; a fenti kódok szerint, az AC17-tel.
- A hurok és a füst meglévő tesztje az új méreteket várja: hurok 0,3 (tetőpont 0,6), pamacs
  0,2 → 0,6, köz 0,06, érintés 0,16-nál igen, 0,2-nél nem. A KAN-24 AC2 0,4-et, az AC3
  1:25 és 1:26 arányt vár.
- Piros: AC1, AC2, AC7–AC13, AC15–AC17. Zöld marad: AC3–AC6, AC14.

### 10. feladat: méretek és terület (AC1, AC2, AC7–AC13, AC15, AC17) — kész

- Fájlok: `src/scale.ts` (**magas kockázat**), `src/clouds.ts`, `tests/clouds.test.ts`,
  `tests/aircraft.test.ts`, és az árnyékok böngészős tesztjei, ha a jelenetük a régi
  magasságra épít.
- Változás: a spec táblázatának értékei; a `FLIGHT_ALTITUDE` megegyezik az `ALTITUDE`-dal;
  `REGION_ENTRY` 0,67–0,73, `REGION_EXIT` 0,79.
- Egységteszt: a `tests/clouds.test.ts` meglévő tesztjei az új határokkal.
- Parancs: az érintett Vitest-fájlok, majd `npx playwright test scale.e2e cloud shadow`.

### 11. feladat: dokumentáció (AC16) és záró ellenőrzés — kész

- Fájlok: `docs/scale.md`, `docs/clouds.md`, `docs/aircraft.md`, `docs/shadows.md`.
- Lint, formázás, típusellenőrzés, build, képernyőkép a valódi 4K csomaggal, a gép egy
  felhőben is; `graphify update .`.

## Lefedettség

| Követelmény | Feladat | Teszt                                                          |
| ----------- | ------- | -------------------------------------------------------------- |
| AC1         | 1, 3    | `tests/scale.test.ts` AC1; `e2e/scale.e2e.ts` AC1, AC7         |
| AC2         | 1, 3    | `tests/scale.test.ts` AC2                                      |
| AC3         | 1, 2    | `tests/camera.test.ts` AC3; `e2e/scale.e2e.ts` AC3, AC4        |
| AC4         | 1, 2    | `tests/camera.test.ts` AC4; `e2e/scale.e2e.ts` AC3, AC4        |
| AC5         | 1, 4    | `tests/scale.test.ts` AC5                                      |
| AC6         | 1, 4    | `tests/scale.test.ts` AC6                                      |
| AC7         | 1, 3    | `tests/scale.test.ts` AC7 (kettő); `e2e/scale.e2e.ts` AC1, AC7 |
| AC8         | 1, 3    | `tests/scale.test.ts` AC8                                      |
| AC9         | 1, 5    | `tests/scale.test.ts` AC9                                      |
| AC10        | 1, 3, 4 | `tests/scale.test.ts` AC10 (kettő)                             |
| AC11        | 1, 3    | `tests/scale.test.ts` AC11                                     |
| AC12        | 1, 3, 6 | `tests/scale.test.ts` AC12                                     |
| AC13        | 1, 6    | `tests/scale.test.ts` AC13 (kettő)                             |
| AC14        | 1, 6    | `tests/scale.test.ts` AC14; `tests/aircraft-alloc.test.ts`     |
| AC15        | 1, 2    | `e2e/scale.e2e.ts` AC15                                        |
| AC16        | 1, 7    | `tests/scale.test.ts` AC16                                     |

A 10. feladatban az `e2e/cloud-shadow-fix.e2e.ts` rögzített jelenete is kétszeres méretet
kapott, a várt értékei maradtak. A KAN-24 AC4 a `FLIGHT_ALTITUDE = ALTITUDE` alakot várja.

Második kör: az AC1, AC2, AC7–AC13, AC15 a 9. és 10., az AC16 a 9. és 11. feladatban, az
AC17 a 9. és 10. feladatban, tesztje az `e2e/scale.e2e.ts` AC17.

## Graphify queries

- 1. feladat: `graphify explain "scale.test.ts"`
- 2. feladat: `graphify explain "graphicsProbe.ts"`, `graphify query "main.ts camera resize"`
- 3. feladat: `graphify explain "CAMERA_ALTITUDE"`, `graphify explain "SHADOW_CONFIG"`
- 4. feladat: `graphify explain "turnRate()"`, `graphify query "updateBank dissipateClouds"`
- 5. feladat: `graphify explain "createClouds()"`
- 6. feladat: `graphify explain "createTrails()"`
- 7. feladat: `graphify query "docs scale Tuning Relations clouds aircraft shadows"`
- 9–11. feladat: `graphify explain "PLANE_SCALE"`, `graphify explain "FLIGHT_ALTITUDE"`
