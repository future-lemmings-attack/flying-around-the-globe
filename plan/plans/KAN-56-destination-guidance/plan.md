Spec: plan/spec/KAN-56-destination-guidance/spec.md
Execution: inline (a fejlesztő az ajánlott megoldásokat kérte)

# KAN-56 megvalósítás: nyíl a célvároshoz, megérkezés és döntött kamera

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat**, a legnagyobb god node. A képkocka végén a kamera új
  helyet kap, és frissül az útmutató.
- `src/scale.ts`: **magas kockázat**, sok modul használja. Egy új konstans kerül bele.
- `src/camera.ts`: a játék és a grafikai próba (`createProbeScene()`) közös helyről kapja a kamera helyét.
- `src/clouds.ts`: a széli halványítás csak az `uOpacity` uniformba kerül. A `cloudShadow.ts` ezt
  másolja, ezért az árnyékok változtatás nélkül együtt halványulnak; a `cloud.opacity` jelentése marad.
- `src/destinationPanel.ts`: a cél a panelen kívül is törlődhet, ezért a panel a cél jelzését követi.
- A függőleges kamerát elváró korábbi tesztek a követelmény változása miatt módosulnak (1. feladat).

## Szabályok

- Kódmódosítás után `graphify update .`. Előbb a teszt, utána a kód. Az új kódhoz angol komment
  kell, a `docs/` és a játékos szövegei angolok. Commit csak kérésre. Playwright egyszerre egy példányban.

## Rögzített interfészek

| Hely                       | Név                                                             | Szerep                                                    |
| -------------------------- | --------------------------------------------------------------- | --------------------------------------------------------- |
| `src/scale.ts`             | `CAMERA_TILT`                                                   | 25°, radiánban: ennyivel van a kamera a függőleges mögött |
| `src/camera.ts`            | `cameraPlace(position, heading, target)`                        | a kamera helye; a `target` vektorba ír és azt adja vissza |
| `src/earth/destination.ts` | `routeTo(position, heading, target, previous?)`                 | `{ angle, distance }`: radián jobbra, kilométer           |
| `src/earth/destination.ts` | `ARRIVAL_DISTANCE`                                              | 250 km                                                    |
| `createDestination()`      | `onChange(listener)`                                            | a cél minden változása után hívódik                       |
| `src/destinationGuide.ts`  | `createDestinationGuide(destination)`                           | `update(position, heading, delta)`, `shown`               |
| `src/clouds.ts`            | `REGION_FADE`                                                   | 0,42–0,6 rad: itt halványulnak el a felhők                |
| `index.html`               | `#guide`, `-arrow`, `-name`, `-distance`, `-remove`, `#arrival` | a nyíl és az üzenet                                       |
| smoke állapot              | `guide`, `cameraTilt`                                           | `{ angle, distance }` vagy `null`; fok                    |

## Feladatok

### 1. AC-tesztek — kész

**Fájlok:** új `tests/guide.test.ts` és `e2e/guide.e2e.ts`; módosul `tests/camera.test.ts`,
`tests/clouds.test.ts`, `tests/scale.test.ts`, `tests/docs.test.ts`, `e2e/scale.e2e.ts`,
`e2e/terrain.e2e.ts`, `e2e/destination.e2e.ts`, `e2e/earth.e2e.ts`.

**Piros:** a `cameraPlace`, `routeTo` és `onChange` hiányzik, a `#guide` nem jelenik meg, a dokumentáció hiányos.
**Zöld:** a 2–6. feladat végén.

A megváltozott követelmény miatt módosuló elvárások:

- `scale.e2e.ts`: a kamera 4,8 helyett 4,51 magasan van, 25°-kal hátrébb; a gép a kép közepén marad. Fekvő
  képen a bal felső sarokban az űr látszik, az alsó sarkokban a földgömb. A próba ugyanezt a nézetet használja.
- `terrain.e2e.ts` KAN-39 AC5: a kamera magassága 4,51.
- `scale.test.ts`: a manőver távolsága a döntött kamerától mérődik; a `CAMERA_ALTITUDE` a `camera.ts`-be kerül.
- `destination.e2e.ts`: a gomb felirata állandó; a közeli mintaváros Durban, mert Bloemfontein azonnali megérkezés.

`tests/guide.test.ts`:

```ts
// The way to the destination and the arrival. The arrow on the screen is checked by
// e2e/guide.e2e.ts. See docs/destination.md.
import assert from "node:assert/strict";
import { test } from "vitest";
import { MathUtils, Scene, Vector3 } from "three";
import {
  ARRIVAL_DISTANCE,
  createDestination,
  routeTo,
} from "../src/earth/destination.ts";
import {
  NO_CONTROLS,
  advanceFlight,
  createFlight,
  latLonToVector,
} from "../src/flight.ts";

const at = (lat: number, lon: number) =>
  latLonToVector(MathUtils.degToRad(lat), MathUtils.degToRad(lon));
/** Direction along the surface. Input: the place and the clockwise angle from north. */
const heading = (place: Vector3, bearing: number) => {
  const north = new Vector3(0, 1, 0).addScaledVector(place, -place.y);
  return north.normalize().applyAxisAngle(place, -MathUtils.degToRad(bearing));
};
const degrees = (from: Vector3, bearing: number, to: Vector3) =>
  MathUtils.radToDeg(routeTo(from, heading(from, bearing), to).angle);
const close = (actual: number, expected: number, tolerance = 1e-6) =>
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${actual} instead of ${expected}`,
  );

test("AC2: the arrow points up, right, down or left like the way on the screen", () => {
  const from = at(0, 20);
  close(degrees(from, 0, at(30, 20)), 0);
  close(degrees(from, 0, at(0, 50)), 90);
  close(Math.abs(degrees(from, 0, at(-30, 20))), 180);
  close(degrees(from, 0, at(0, -10)), -90);
  // The same city, after a turn to the right.
  close(degrees(from, 90, at(30, 20)), -90);
});

test("AC2: the shorter way is used across the date line and a pole", () => {
  close(degrees(at(0, 170), 0, at(0, -170)), 90);
  close(degrees(at(0, -170), 0, at(0, 170)), -90);
  // From Alaska to the other side of the north pole.
  close(degrees(at(70, -150), 0, at(70, 30)), 0);
});

test("AC2: on the opposite side of the Earth the arrow keeps its direction", () => {
  const from = at(10, 20);
  const { angle, distance } = routeTo(
    from,
    heading(from, 0),
    from.clone().negate(),
    1.25,
  );
  assert.equal(angle, 1.25);
  close(distance, Math.PI * 6371, 0.001);
});

test("AC3: the distance is the way on a globe with a radius of 6371 km", () => {
  const { distance } = routeTo(at(0, 0), heading(at(0, 0), 0), at(0, 90));
  close(distance, 10_007.5, 0.1);
  // Haversine formula, from the start to Budapest.
  const [a, b] = [-30, 47.501952].map(MathUtils.degToRad);
  const lon = MathUtils.degToRad(26 - 19.081375);
  const h =
    Math.sin((b - a) / 2) ** 2 +
    Math.cos(a) * Math.cos(b) * Math.sin(lon / 2) ** 2;
  const start = at(-30, 26);
  const route = routeTo(start, heading(start, 0), at(47.501952, 19.081375));
  close(route.distance, 2 * 6371 * Math.asin(Math.sqrt(h)), 0.01);
});

test("AC2, AC5: following the arrow leads to the arrival", () => {
  assert.equal(ARRIVAL_DISTANCE, 250);
  // Behind the plane, to the right and to the left, outside of its turning circle.
  for (const target of [at(-45, 26), at(-30, 40), at(-25, 12)]) {
    const flight = createFlight(at(-30, 26), new Vector3(0, 1, 0));
    let frames = 0;
    for (; frames < 60 * 60; frames++) {
      const { angle, distance } = routeTo(
        flight.position,
        flight.heading,
        target,
      );
      if (distance <= ARRIVAL_DISTANCE) break;
      const controls = {
        ...NO_CONTROLS,
        right: angle > 0.05,
        left: angle < -0.05,
      };
      advanceFlight(flight, controls, 1 / 60);
    }
    assert.ok(frames < 60 * 60, "the plane circles around the city");
  }
});

test("AC4: everybody is told when the destination changes", () => {
  const destination = createDestination(new Scene(), () => 10);
  destination.setCities([
    { id: "1", name: "Budapest", country: "HU", lat: 47.5, lon: 19 },
  ]);
  const seen: (string | undefined)[] = [];
  destination.onChange(() => seen.push(destination.city?.id));
  destination.select("1");
  destination.select(undefined);
  assert.deepEqual(seen, ["1", undefined]);
});
```

`tests/camera.test.ts` (a régi AC4 helyett):

```ts
/** The camera of the game above a place. Input: the shape of the window. */
const cameraAt = (position: Vector3, heading: Vector3, aspect = 16 / 9) => {
  const camera = new PerspectiveCamera(verticalFov(aspect), aspect);
  cameraPlace(position, heading, camera.position);
  camera.up.copy(heading);
  camera.lookAt(position.clone().multiplyScalar(RADIUS + FLIGHT_ALTITUDE));
  camera.updateMatrixWorld();
  return camera;
};

test("KAN-56 AC6: the camera is 25 degrees behind, at the old distance", () => {
  for (const [position, heading] of [
    [new Vector3(1, 0, 0), new Vector3(0, 1, 0)],
    [new Vector3(0, 0.6, 0.8), new Vector3(1, 0, 0)],
    [new Vector3(0, 1, 0), new Vector3(0, 0, -1)],
  ]) {
    const camera = cameraAt(position, heading);
    const plane = position.clone().multiplyScalar(RADIUS + FLIGHT_ALTITUDE);
    const toCamera = camera.position.clone().sub(plane);
    expect(toCamera.length()).toBeCloseTo(4.28, 9);
    expect(MathUtils.radToDeg(toCamera.angleTo(position))).toBeCloseTo(25, 6);
    expect(toCamera.dot(heading)).toBeLessThan(0);
    // The way ahead points straight up on the screen.
    const ahead = plane.addScaledVector(heading, 0.5).project(camera);
    expect(ahead.x).toBeCloseTo(0, 9);
    expect(ahead.y).toBeGreaterThan(0.1);
  }
});

test("KAN-56 AC6: the camera does not jump over a pole", () => {
  const flight = createFlight(
    new Vector3(0.1, 0.995, 0).normalize(),
    new Vector3(-0.995, 0.1, 0).normalize(),
  );
  const previous = cameraPlace(flight.position, flight.heading, new Vector3());
  const place = new Vector3();
  for (let i = 0; i < 300; i++) {
    advanceFlight(flight, NO_CONTROLS, 1 / 60);
    cameraPlace(flight.position, flight.heading, place);
    expect(place.distanceTo(previous)).toBeLessThan(0.02);
    previous.copy(place);
  }
  expect(flight.position.x).toBeLessThan(0);
});

test("KAN-56 AC6: the globe fills the picture except the upper corners", () => {
  const globe = new Sphere(new Vector3(), RADIUS);
  for (const aspect of [9 / 19.5, 4 / 3, 16 / 9, 21 / 9, 32 / 9]) {
    const camera = cameraAt(new Vector3(0, 0, 1), new Vector3(0, 1, 0), aspect);
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [-1, 0],
      [1, 0],
      [0, 1],
    ]) {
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

`tests/clouds.test.ts`:

```ts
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
```

`tests/docs.test.ts`:

```ts
test("KAN-56 AC11: the guide, the tilted camera and the cloud edge are documented", () => {
  const destination = read("docs/destination.md");
  for (const topic of [
    ...["src/destinationGuide.ts", "createDestinationGuide()", "routeTo()"],
    ...["ARRIVAL_DISTANCE", "onChange()", "6371"],
  ])
    assert.ok(destination.includes(topic), topic);
  assert.match(read("docs/scale.md"), /`cameraPlace\(\)`/);
  assert.match(read("docs/clouds.md"), /`REGION_FADE`.*0\.42–0\.6 rad/);
  for (const name of ["terrain", "architecture", "scale"])
    assert.doesNotMatch(read(`docs/${name}.md`), /looks straight down/);
});
```

`e2e/guide.e2e.ts`:

```ts
// The arrow to the destination, its distance and the arrival in the game. See
// docs/destination.md.
import { expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 640, height: 480 } });

/** The flight starts at 30° S, 26° E and goes north. */
const cities = [
  ["1", "Budapest", "HU", 47.501952, 19.081375],
  ["2", "Bloemfontein", "ZA", -29.119994, 26.229913],
  // Straight ahead, less than 7 degrees from the place of the arrival.
  ["3", "Aheadville", "BW", -21, 26],
  ["4", "Behindville", "ZA", -80, 26],
  ["5", "Sevastopol-on-the-very-long-river", "UA", 44.6, 33.5],
].map(([id, name, country, lat, lon]) => ({ id, name, country, lat, lon }));

interface GuideState {
  frames: number;
  gameTime: number;
  destination: { id: string } | null;
  /** The angle of the arrow in degrees, clockwise from up, and the shown kilometres. */
  guide: { angle: number; distance: number } | null;
}
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __flightSmoke: () => GuideState }).__flightSmoke(),
  );
const guide = (page: Page) => page.locator("#guide");
const arrival = (page: Page) => page.locator("#arrival");
const openButton = (page: Page) => page.locator("#destination-open");

async function fly(page: Page) {
  await page.route("**/cities/cities.json", (route) =>
    route.fulfill({ body: JSON.stringify(cities) }),
  );
  await startGame(page);
  await expect(openButton(page)).toBeVisible();
}
async function choose(page: Page, name: string) {
  await openButton(page).click();
  await page.locator("#destination-search").fill(name);
  await page.locator("#destination-list button").first().click();
}

test("AC1, AC3: the arrow appears with the name and the falling distance", async ({
  page,
}) => {
  await fly(page);
  await expect(guide(page)).toBeHidden();
  expect((await state(page)).guide).toBeNull();
  await choose(page, "Budapest");
  await expect(guide(page)).toBeVisible();
  await expect(guide(page)).toContainText("Budapest");
  await expect(guide(page)).toContainText(/8,[56]\d0 km/);
  const box = (await guide(page).boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - 320)).toBeLessThan(1);
  expect(box.y).toBeLessThan(60);

  const { distance } = (await state(page)).guide!;
  expect(distance % 10).toBe(0);
  await expect
    .poll(async () => (await state(page)).guide!.distance)
    .toBeLessThan(distance - 100);
});

test("AC2: the arrow turns with the plane", async ({ page }) => {
  await fly(page);
  await choose(page, "Behindville");
  await expect(guide(page)).toBeVisible();
  /** Returns the angle of the drawn arrow, and that of the calculation. */
  const angles = () =>
    page.evaluate(() => {
      const arrow = document.querySelector("#guide-arrow")!;
      const { a, b } = new DOMMatrix(getComputedStyle(arrow).transform);
      const { __flightSmoke } = window as unknown as {
        __flightSmoke: () => GuideState;
      };
      return {
        drawn: (Math.atan2(b, a) * 180) / Math.PI,
        calculated: __flightSmoke().guide!.angle,
      };
    });
  const behind = await angles();
  expect(Math.abs(behind.drawn)).toBeGreaterThan(175);
  // Turning right brings a city that is behind to the right, then ahead.
  await page.keyboard.down("d");
  await expect
    .poll(async () => Math.abs((await angles()).drawn), { intervals: [50] })
    .toBeLessThan(120);
  await page.keyboard.up("d");
  const turned = await angles();
  expect(turned.drawn).toBeGreaterThan(20);
  expect(Math.abs(turned.drawn - turned.calculated)).toBeLessThan(0.2);
});

test("AC4: the mark can be removed at the arrow and in the panel", async ({
  page,
}) => {
  await fly(page);
  await choose(page, "Budapest");
  await page.getByRole("button", { name: "Remove destination" }).click();
  await expect(guide(page)).toBeHidden();
  expect((await state(page)).destination).toBeNull();
  await expect(openButton(page)).toBeFocused();
  await openButton(page).click();
  await expect(page.locator("#destination [aria-current]")).toHaveCount(0);
  const clear = page.getByRole("button", { name: "Clear destination" });
  await expect(clear).toBeHidden();

  // An open panel follows a change that is made outside of it.
  await page.locator("#destination-list button").first().click();
  await openButton(page).click();
  await expect(page.locator("#destination [aria-current]")).toHaveCount(1);
  await page.locator("#guide-remove").dispatchEvent("click");
  await expect(page.locator("#destination [aria-current]")).toHaveCount(0);
  await expect(clear).toBeHidden();
});

test("AC5: flying over the city shows the arrival and ends the guidance", async ({
  page,
}) => {
  await fly(page);
  await choose(page, "Aheadville");
  await expect(guide(page)).toBeVisible();
  await expect(arrival(page)).toBeEmpty();
  await expect(arrival(page)).toHaveText("Arrived in Aheadville");
  await expect(guide(page)).toBeHidden();
  expect((await state(page)).destination).toBeNull();
  // Seconds of the game: a slow test machine draws fewer frames than real time needs.
  const shown = (await state(page)).gameTime;
  await expect(arrival(page)).toBeEmpty();
  const visible = (await state(page)).gameTime - shown;
  expect(visible).toBeGreaterThan(2.5);
  expect(visible).toBeLessThan(5.5);

  // A near city counts as an arrival at once, and a new choice replaces the message.
  await choose(page, "Budapest");
  await expect(guide(page)).toBeVisible();
});

test("AC5: a new destination replaces the message", async ({ page }) => {
  await fly(page);
  await choose(page, "Bloemfontein");
  await expect(arrival(page)).toHaveText("Arrived in Bloemfontein");
  await choose(page, "Budapest");
  await expect(guide(page)).toBeVisible();
  await expect(arrival(page)).toBeEmpty();
});

for (const [width, height, touch] of [
  [320, 568, true],
  [568, 320, true],
  [1280, 720, false],
] as const)
  test.describe(`${width} x ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    test("AC9: the arrow and its label cover nothing", async ({ page }) => {
      await fly(page);
      await choose(page, "Sevastopol");
      await expect(guide(page)).toBeVisible();
      const own = (await guide(page).boundingBox())!;
      expect(own.x).toBeGreaterThanOrEqual(0);
      expect(own.x + own.width).toBeLessThanOrEqual(width);
      // The end of a long name is cut, never the distance.
      const distance = page.locator("#guide-distance");
      const text = (await distance.boundingBox())!;
      expect(text.x + text.width).toBeLessThanOrEqual(own.x + own.width + 0.5);
      await expect(distance).toHaveText(/^\d,\d+0 km$/);
      const half = Math.min(width, height) * 0.15;
      const areas: Record<string, typeof own> = {
        plane: {
          ...{ x: width / 2 - half, y: height / 2 - half },
          ...{ width: 2 * half, height: 2 * half },
        },
      };
      for (const selector of [
        ...["#destination-open", "#change-quality", "#speed", "#compass"],
        ...(touch ? ["#joystick", "#action-buttons"] : []),
      ])
        areas[selector] = (await page.locator(selector).boundingBox())!;
      for (const [name, area] of Object.entries(areas)) {
        const apart =
          own.x + own.width <= area.x ||
          area.x + area.width <= own.x ||
          own.y + own.height <= area.y ||
          area.y + area.height <= own.y;
        expect(apart, name).toBe(true);
      }
      const remove = page.locator("#guide-remove");
      const button = (await remove.boundingBox())!;
      expect(Math.min(button.width, button.height)).toBeGreaterThanOrEqual(40);
      await (touch ? remove.tap() : remove.click());
      await expect(guide(page)).toBeHidden();
    });
  });
```

`e2e/scale.e2e.ts` (a módosuló három teszt):

```ts
test("KAN-56 AC6: the tilted camera keeps the plane in the middle", async ({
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
    expect(now.planeOffset).toBeLessThan(1e-6);
    // 10.52 + 4.28 * cos(25°) up and 4.28 * sin(25°) back is 4.51 above the globe. The
    // camera follows with 5/s, so it is a little farther behind at full speed.
    expect(Math.abs(now.cameraAltitude - 4.51)).toBeLessThan(0.1);
    expect(Math.abs(now.cameraTilt - 25)).toBeLessThan(4);
  }
});
```

```ts
test("AC3, KAN-56 AC6: the view follows the window, and space is only in the upper corners", async ({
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
      const [right, bottom] = [canvas.width - 2, canvas.height - 2];
      return [
        [1, bottom],
        [right, bottom],
        [1, 1],
      ].map(([x, y]) => [...context.getImageData(x, y, 1, 1).data.slice(0, 3)]);
    }, image);
    // The background of the scene is 0x071e31.
    const isSpace = corners.map((corner) =>
      [7, 30, 49].every((value, i) => Math.abs(value - corner[i]) <= 3),
    );
    expect(isSpace, `${width}x${height}: ${corners.join(" | ")}`).toEqual([
      ...[false, false],
      // On a narrow screen the globe fills the whole picture.
      width > height,
    ]);
  }
});
```

```ts
test("AC15, KAN-56 AC8: the graphics probe uses the place and the view of the game", async ({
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
    const views: { altitude: number; tilt: number; fov: number }[] = [];
    for (const [width, height] of [
      [320, 180],
      [420, 180],
    ]) {
      renderer.setSize(width, height);
      const controller = new AbortController();
      renderer.render = (_, camera) => {
        const { position, fov } = camera as import("three").PerspectiveCamera;
        // The plane would be 0.52 above the top of the globe.
        const toCamera = position.clone().sub(new THREE.Vector3(0, 0, 10.52));
        const view = camera.getWorldDirection(new THREE.Vector3()).negate();
        views.push({
          altitude: position.length() - 10,
          // The camera looks at the plane, from this angle.
          tilt: THREE.MathUtils.radToDeg(
            Math.max(toCamera.angleTo(new THREE.Vector3(0, 0, 1)), 0) +
              view.angleTo(toCamera),
          ),
          fov,
        });
        controller.abort(new Error("seen"));
      };
      await measureFrameTimes(renderer, controller.signal).catch(() => {});
    }
    return views;
  });
  expect(views).toHaveLength(2);
  for (const { altitude, tilt } of views) {
    expect(altitude).toBeCloseTo(4.511, 2);
    expect(tilt).toBeCloseTo(25, 4);
  }
  expect(views[0].fov).toBeCloseTo(42, 6);
  expect(views[1].fov).toBeCloseTo(32.6, 1);
});
```

`e2e/earth.e2e.ts`: a csomag nélküli indulás tesztje azt is nézi, hogy a `#guide` rejtett, és a felső
sarok képpontja az űr színe, `[7, 30, 49]`.

**Ellenőrzés:** `npx vitest run tests/guide.test.ts tests/camera.test.ts tests/clouds.test.ts tests/scale.test.ts tests/docs.test.ts`, `npx playwright test e2e/guide.e2e.ts`

### 2. Döntött kamera (AC6, AC8, AC10) — kész

**Fájlok:** `src/scale.ts`, `src/camera.ts`, `src/main.ts` (**magas kockázat**), `src/earth/graphicsProbe.ts`.

Új `CAMERA_TILT`. A `cameraPlace()` a gép alapmagasságától a régi távolságra, a haladási iránnyal szemben
döntve adja a kamera helyét. A játék ezt közelíti a mostani simítással, és a gépre néz. A próba ugyanezzel
a hellyel és ugyanarra a pontra néz. Új smoke mező: `cameraTilt`; a `cameraLag` megszűnik.

**Tesztek:** a `camera.test.ts` három új AC6 tesztje, `scale.test.ts` AC7 és KAN-24 AC4, `scale.e2e.ts`, `terrain.e2e.ts`.

### 3. A felhők széle (AC7) — kész

**Fájl:** `src/clouds.ts`. Az uniform a felhő átlátszatlanságának és a kép közepétől mért szögből számolt sima
átmenetnek a szorzata: 0,42 radiánig 1, 0,6-tól 0. A belépés és a kilépés helye nem változik.

**Teszt:** `clouds.test.ts` „KAN-56 AC7”; a meglévő felhő- és árnyéktesztek zöldek maradnak.

### 4. Irány, távolság, megérkezés (AC2, AC3, AC5) — kész

**Fájl:** `src/earth/destination.ts`: `routeTo()`, `ARRIVAL_DISTANCE`, `onChange()`.

**Teszt:** `tests/guide.test.ts`.

### 5. A nyíl és a panel (AC1, AC2, AC4, AC5, AC9) — kész

**Fájlok:** új `src/destinationGuide.ts`; `src/destinationPanel.ts`, `index.html`, `src/style.css`, `src/main.ts`.

A `#guide` a felső középen van: nyíl, név, távolság, törlőgomb. Az `update()` minden képkockában forgatja a
nyilat, 10 km-re kerekít, 250 km-en belül törli a célt, és 4 másodpercig (játékidő) mutatja az üzenetet. A panel
gombjának felirata állandó; a „Clear destination” és a megjelölt listaelem a cél jelzését követi.

**Teszt:** `e2e/guide.e2e.ts`, `e2e/destination.e2e.ts`.

### 6. Dokumentáció (AC11) — kész

**Fájlok:** `docs/destination.md`, `docs/scale.md`, `docs/clouds.md`, `docs/terrain.md`, `docs/architecture.md`,
`docs/graphics-quality.md`, `docs/browser-tests.md`, `docs/COVERAGE.md`.

**Teszt:** `docs.test.ts` „KAN-56 AC11”, `scale.test.ts` AC16.

**Zárás:** az érintett tesztek, `npx tsc --noEmit`, ESLint, Prettier, `graphify update .`.

## Lefedettség

| AC   | Feladat | Teszt                                                                               |
| ---- | ------- | ----------------------------------------------------------------------------------- |
| AC1  | 5       | `guide.e2e.ts` AC1, AC3                                                             |
| AC2  | 4, 5    | `guide.test.ts` AC2; `guide.e2e.ts` AC2                                             |
| AC3  | 4, 5    | `guide.test.ts` AC3; `guide.e2e.ts` AC1, AC3                                        |
| AC4  | 4, 5    | `guide.test.ts` AC4; `guide.e2e.ts` AC4                                             |
| AC5  | 4, 5    | `guide.test.ts` AC2, AC5; `guide.e2e.ts` AC5 (kettő)                                |
| AC6  | 2       | `camera.test.ts` KAN-56 AC6; `scale.e2e.ts` KAN-56 AC6; `terrain.e2e.ts` KAN-39 AC5 |
| AC7  | 3       | `clouds.test.ts` KAN-56 AC7                                                         |
| AC8  | 2       | `scale.e2e.ts` AC15, KAN-56 AC8                                                     |
| AC9  | 5       | `guide.e2e.ts` AC9 (három méret)                                                    |
| AC10 | 2, 5    | `earth.e2e.ts`, indulás csomag nélkül                                               |
| AC11 | 6       | `docs.test.ts` KAN-56 AC11; `scale.test.ts` AC16                                    |

## Graphify queries

- 2. feladat: `graphify explain "verticalFov()"`, `graphify explain "createProbeScene()"`
- 3. feladat: `graphify query "createClouds region recycleGroups"`, `graphify explain "createCloudShadows()"`
- 4. feladat: `graphify explain "createDestination()"`, `graphify explain "latLonToVector()"`
- 5. feladat: `graphify explain "createDestinationPanel()"`, `graphify explain "start()"`
- 6. feladat: `graphify query "Camera and view"`
