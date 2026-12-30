Spec: plan/spec/KAN-53/spec.md
Execution: inline

# KAN-53 megvalósítás: napkelte és naplemente

A fejlesztő kérésére mindenhol az ajánlott megoldás került be, a jóváhagyási lépések kimaradtak.

## Hatáselemzés (graphify)

- `src/main.ts`, `start()`: **magas kockázat**, god node; itt futnak össze a lámpák, a rétegek és a képkocka.
- `createEarthMaterial()`, `createEarth()`: a `start()`, a víz, a domborzat, a minőségváltás tesztjei és a mérések
  hívják. Az új paraméter elhagyható, nélküle a kép nem változhat.
- `createClouds()`, `createCloudShadows()`: **magas kockázat**: az árnyék a felhő shaderének szövegét írja át, és az
  anyag másolása a napirány vektorát is lemásolná.
- `createAircraftShadow()`, `createTrails()`, `createSmoke()`, `createRiverMesh()`: új, elhagyható paraméter.
- `e2e/city-names.e2e.ts` a lámpák teljes egyezését nézi: az ég lámpája ezentúl a géppel mozog, ezért ott a helyük
  kimarad az összevetésből.
- `src/earth/graphicsProbe.ts` saját jelenetet rajzol, nem változik.

## Szabályok

- Előbb a teszt, utána a kód. Kódmódosítás után `graphify update .`. Az új kódhoz angol komment kell, a `docs/` angol.
  Commit csak kérésre. Playwright egyszerre egy példányban.
- Ellenőrzés: `npx vitest run <fájl>`, `npx playwright test <fájl>`, `npx tsc --noEmit`, `npx eslint .`,
  `npx prettier --check .`.

## Feladatok

### 1. AC-tesztek — kész

**Fájlok:** új `tests/day-night.test.ts`, `e2e/day-night.e2e.ts`; bővül `tests/docs.test.ts`. **Piros:** nincs
`dayNight.ts`, `__setSun` és dokumentáció. **Zöld:** a 6. feladat végén.

`tests/day-night.test.ts`:

```ts
// The light of the Sun: its direction, the twilight, the lights of the scene and the shadows.
// The picture is checked by e2e/day-night.e2e.ts. See docs/day-night.md.
import assert from "node:assert/strict";
import {
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  Scene,
  ShaderMaterial,
  Vector3,
} from "three";
import { test } from "vitest";
import { createCloudShadows } from "../src/cloudShadow.ts";
import { createClouds } from "../src/clouds.ts";
import {
  createDayNight,
  NEAR_NIGHT,
  NIGHT_LIGHT,
  sunDirection,
  sunlight,
} from "../src/earth/dayNight.ts";
import { createRiverMesh } from "../src/earth/riverMesh.ts";
import { createFlight, NO_CONTROLS } from "../src/flight.ts";
import { createManeuvers, stepFlight } from "../src/maneuvers.ts";
import { createPlane } from "../src/plane.ts";
import { ALTITUDE, RADIUS } from "../src/scale.ts";
import { createAircraftShadow } from "../src/shadows.ts";
import { createSmoke } from "../src/smoke.ts";
import { createTrails } from "../src/trail.ts";

const near = (a: number, b: number, limit = 1e-6) =>
  assert.ok(Math.abs(a - b) <= limit, `${a} and ${b}`);
/** Returns the light at a height of the Sun, given as a sine. */
const at = (height: number) => sunlight(height, new Color()).toArray();

test("AC1: the direction of the Sun is that of the geographic place", () => {
  assert.ok(sunDirection(0, 0).distanceTo(new Vector3(1, 0, 0)) < 1e-9);
  assert.ok(sunDirection(90, 0).distanceTo(new Vector3(0, 1, 0)) < 1e-9);
  assert.ok(sunDirection(0, 90).distanceTo(new Vector3(0, 0, -1)) < 1e-9);
  near(sunDirection(-15, 60).length(), 1);
});

test("AC1: the shared direction changes in place, and a wrong place is refused", () => {
  const { direction, setSun } = createDayNight(new Scene());
  setSun(10, 20);
  assert.ok(direction.distanceTo(sunDirection(10, 20)) < 1e-9);
  const before = direction.clone();
  for (const place of [
    [Number.NaN, 0],
    [0, Infinity],
  ])
    assert.throws(() => setSun(place[0], place[1]), /finite/);
  assert.deepEqual(direction, before);
});

test("AC2: a flight over the border changes the light gradually and only downwards", () => {
  const day = createDayNight(new Scene());
  day.setSun(0, 0);
  // From the noon to the north, over the pole, to the other side.
  const flight = createFlight(new Vector3(1, 0, 0), new Vector3(0, 1, 0));
  const maneuvers = createManeuvers();
  day.update(flight.position);
  let before = day.light.toArray();
  assert.deepEqual(before, [1, 1, 1]);
  let twilightFrames = 0;
  while (flight.position.x > -0.9) {
    stepFlight(flight, maneuvers, NO_CONTROLS, 0.05);
    day.update(flight.position);
    const light = day.light.toArray();
    light.forEach((value, i) => {
      assert.ok(value <= before[i] + 1e-12, `channel ${i} gets lighter`);
      assert.ok(before[i] - value <= 0.01, `channel ${i} jumps`);
    });
    if (light.some((value, i) => value !== before[i])) twilightFrames++;
    before = light;
  }
  before.forEach((value, i) => near(value, NIGHT_LIGHT[i]));
  // It lasts for at least ten seconds.
  assert.ok(twilightFrames * 0.05 > 10, `${twilightFrames} frames`);
});

test("AC2: the light is warm at the sunset and blue at night", () => {
  const [red, green, blue] = at(0);
  assert.ok(red > green && green > blue, `${[red, green, blue]}`);
  const night = at(-1);
  assert.ok(night[2] > night[1] && night[1] > night[0]);
  assert.ok(Math.min(...night) > 0);
});

test("AC3: the sky, the plane, the trails and the smoke follow the same Sun", () => {
  const scene = new Scene();
  const day = createDayNight(scene);
  const plane = createPlane();
  const trails = createTrails(scene, day.nearLight);
  const smoke = createSmoke(scene, day.nearLight);
  const place = new Vector3(1, 0, 0);
  const lamps = scene.children.filter((child) => "isLight" in child);
  assert.equal(lamps.length, 2);
  const sun = lamps.find((lamp) => lamp instanceof DirectionalLight)!;
  const sky = lamps.find((lamp) => lamp instanceof HemisphereLight)!;

  /** The brightness of everything with the Sun above the given longitude. */
  const measure = (longitude: number) => {
    day.setSun(0, longitude);
    day.update(place);
    plane.setLight(day.nearLight);
    // The lamp shines from the direction that the shaders use.
    assert.ok(
      sun.position.clone().normalize().distanceTo(day.direction) < 1e-9,
    );
    // The light of the sky comes from above the plane.
    assert.ok(sky.position.clone().normalize().distanceTo(place) < 1e-9);
    const bright = (color: Color) => color.r + color.g + color.b;
    const trail = trails.mesh.material as MeshBasicMaterial;
    const puff = smoke.mesh.material as ShaderMaterial;
    return {
      sky: bright(scene.background as Color),
      sun: bright(sun.color) * sun.intensity,
      ambient: bright(sky.color) * sky.intensity,
      paint: plane.body.material.envMapIntensity,
      canopy: plane.canopy.material.envMapIntensity,
      trail: bright(trail.color),
      smoke: bright(puff.uniforms.uLight.value),
    };
  };
  const [noon, dusk, night] = [measure(0), measure(90), measure(180)];
  for (const name of Object.keys(noon) as (keyof typeof noon)[]) {
    assert.ok(noon[name] > dusk[name], `${name} at dusk`);
    assert.ok(dusk[name] > night[name], `${name} at night`);
  }
  assert.equal(night.sun, 0);
  assert.deepEqual(measure(0), noon);
});

test("AC3: every shader reads the same vector as the lamp", () => {
  const scene = new Scene();
  const { direction } = createDayNight(scene);
  const system = createClouds(
    scene,
    RADIUS,
    ALTITUDE,
    new Vector3(1, 0, 0),
    direction,
  );
  const river = createRiverMesh(
    [
      {
        ...{ id: "1", name: "A", width: 1 },
        points: new Float32Array([10, 0, 0, 10, 1, 0]),
      },
    ],
    direction,
  );
  for (const mesh of [...system.meshes, river]) {
    const { uniforms } = mesh.material as ShaderMaterial;
    assert.equal(uniforms.sunDirection.value, direction);
  }
});

test("AC4: the plane and the trails keep a part of the light at night", () => {
  const day = createDayNight(new Scene());
  day.setSun(0, 180);
  day.update(new Vector3(1, 0, 0));
  const ground = day.light.toArray();
  day.nearLight.toArray().forEach((value, i) => {
    assert.ok(value >= NEAR_NIGHT);
    assert.ok(value > 3 * ground[i], `channel ${i}: ${value} | ${ground[i]}`);
  });
});

test("AC5: the shadows fall away from the Sun and disappear after the sunset", () => {
  const day = createDayNight(new Scene());
  const up = new Vector3(1, 0, 0);
  const position = up.clone().multiplyScalar(RADIUS + 0.5);
  const offset = new Vector3();
  day.setSun(0, 30);
  assert.equal(day.castShadow(position, 0.5, offset), 1);
  // The Sun is 30 degrees to the east, so the shadow falls to the west.
  near(offset.length(), 0.5 * Math.tan(Math.PI / 6));
  near(offset.dot(up), 0);
  near(offset.clone().normalize().dot(sunDirection(0, -90)), 1);

  // No direction and no length under the Sun, and never endless at the horizon.
  day.setSun(0, 0);
  assert.equal(day.castShadow(position, 0.5, offset), 1);
  near(offset.length(), 0);
  let before = 1;
  for (let longitude = 30; longitude <= 180; longitude++) {
    day.setSun(0, longitude);
    const strength = day.castShadow(position, 0.5, offset);
    assert.ok(offset.length() <= 0.5 * Math.tan(Math.PI / 3) + 1e-9);
    assert.ok(offset.toArray().every(Number.isFinite));
    assert.ok(strength <= before && before - strength < 0.15, `${longitude}`);
    if (longitude >= 90) assert.equal(strength, 0);
    before = strength;
  }
});

test("AC5: the shadows of the plane and of the clouds use the Sun", () => {
  const scene = new Scene();
  const day = createDayNight(scene);
  const up = new Vector3(1, 0, 0);
  const aircraft = new Group();
  aircraft.position.copy(up).multiplyScalar(RADIUS + 0.5);
  const plane = createAircraftShadow(
    scene,
    aircraft,
    () => RADIUS,
    [],
    day.castShadow,
  );
  const system = createClouds(scene, RADIUS, ALTITUDE, up, day.direction);
  system.update(0, 0);
  const shadows = createCloudShadows(
    scene,
    system.clouds,
    system.meshes,
    () => RADIUS,
    day.castShadow,
  );
  const group = scene.children.at(-1)!;
  const update = () => {
    plane.update();
    shadows.update();
    return group.children as Mesh[];
  };
  const opacity = (mesh: Mesh) =>
    (mesh.material as ShaderMaterial).uniforms.uOpacity.value as number;

  day.setSun(0, 40);
  // East is -Z here, so the shadows move towards +Z.
  assert.ok(update()[0].visible);
  assert.ok(plane.group.visible && plane.group.position.z > 0.1);
  const cloudPlace = system.meshes[0].getWorldPosition(new Vector3());
  assert.ok(group.children[0].position.z > cloudPlace.z * 0.95);
  const middle = system.clouds.findIndex(
    ({ position }) => position.angleTo(up) < 0.3,
  );
  near(opacity(update()[middle]), opacity(system.meshes[middle] as Mesh), 1e-9);

  day.setSun(0, 180);
  assert.ok(update().every(({ visible }) => !visible));
  assert.equal(plane.group.visible, false);
  day.setSun(0, 0);
  assert.ok(update().some(({ visible }) => visible));
  assert.equal(plane.group.visible, true);
});

test("AC6: the light of the day changes no colour, and the game starts by day", () => {
  for (const height of [0.35, 0.6, 1]) assert.deepEqual(at(height), [1, 1, 1]);
  const scene = new Scene();
  const day = createDayNight(scene);
  day.update(sunDirection(-30, 26));
  assert.deepEqual(day.light.toArray(), [1, 1, 1]);
  assert.deepEqual(day.nearLight.toArray(), [1, 1, 1]);
  assert.equal((scene.background as Color).getHex(), 0x071e31);
});
```

`e2e/day-night.e2e.ts`:

```ts
// The light of the Sun in the picture: the twilight on the globe, the layers that change
// together, the contrast at night, and the Sun of the flying game. The drawing tests need no
// game. The rules are tested in tests/day-night.test.ts. See docs/day-night.md.
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";
import { openEmptyPage } from "./water.ts";

test.use({ viewport: { width: 640, height: 360 } });

type Rgb = [number, number, number];
type Place = [lat: number, lon: number];
const land: Rgb = [200, 120, 40];
const ocean: Rgb = [20, 60, 160];
const surfaceMask = join(
  fileURLToPath(new URL("..", import.meta.url)),
  "e2e/fixtures/earth-masks/surface-1k.png",
);

/** What to draw with one globe. */
interface Drawing {
  /** Where the Sun is overhead; one picture for each. */
  suns: Place[];
  /** The middle of the picture, seen from straight above; north is up. */
  view: Place;
  /** Half of the width of the picture in scene units; the radius is 10. */
  extent: number;
  /** The cover of the whole globe, or the real mask that the test provides. */
  surface: Rgb | "1k";
  /** The colour of the land. */
  ground?: Rgb;
  /** Draws the globe of earth.png with the colour of the land. */
  picture?: boolean;
  /** Degrees by which the ground leans towards the east. */
  slope?: number;
  /** Adds a river of a kilometre-wide look through the middle, or a cloud above it. */
  layer?: "river" | "cloud";
}

/** Returns the middle row of every picture (64 pixels), and the light that TypeScript gives. */
const draw = (page: Page, drawing: Drawing) =>
  page.evaluate(
    async ({ suns, view, extent, surface, ground, picture, slope, layer }) => {
      const paths = [
        ...[
          "/@id/three",
          "/src/earth/createEarth.ts",
          "/src/earth/dayNight.ts",
        ],
        ...["/src/earth/assets.ts", "/src/earth/material.ts"],
        ...["/src/earth/riverMesh.ts", "/src/clouds.ts"],
      ];
      const [
        THREE,
        { createEarth },
        { createDayNight, sunDirection, sunlight },
        { createEarthLoader },
        { createPictureMaterial },
        { createRiverMesh },
        { createClouds },
      ] = (await Promise.all(paths.map((path) => import(path)))) as [
        typeof import("three"),
        typeof import("../src/earth/createEarth.ts"),
        typeof import("../src/earth/dayNight.ts"),
        typeof import("../src/earth/assets.ts"),
        typeof import("../src/earth/material.ts"),
        typeof import("../src/earth/riverMesh.ts"),
        typeof import("../src/clouds.ts"),
      ];
      const map = (value: readonly number[], srgb: boolean) => {
        const data = new Uint8Array([...value, 255]);
        const texture = new THREE.DataTexture(data, 1, 1);
        if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
        texture.needsUpdate = true;
        return texture;
      };
      const scene = new THREE.Scene();
      const day = createDayNight(scene);
      const up = sunDirection(...view);
      const earth = createEarth(
        {
          land: map(ground, true),
          ocean: map([20, 60, 160], true),
          surface:
            surface === "1k"
              ? (await createEarthLoader().load("1k")).surface
              : map(surface, false),
          lakes: map([0, 0, 0], false),
        },
        1,
        day.direction,
      );
      if (picture)
        earth.material = createPictureMaterial(
          map(ground, true),
          day.direction,
        );
      if (slope) {
        const normal = earth.geometry.getAttribute("normal");
        const direction = new THREE.Vector3();
        const north = new THREE.Vector3(0, 1, 0);
        for (let i = 0; i < normal.count; i++) {
          direction.fromBufferAttribute(normal, i);
          const east = new THREE.Vector3().crossVectors(north, direction);
          if (east.lengthSq() < 1e-6) continue;
          direction.addScaledVector(
            east.normalize(),
            Math.tan((slope * Math.PI) / 180),
          );
          normal.setXYZ(i, ...direction.normalize().toArray());
        }
      }
      scene.add(earth);
      if (layer === "river") {
        const points = [-0.2, 0, 0.2].flatMap((step) =>
          sunDirection(view[0] + step, view[1])
            .multiplyScalar(10.001)
            .toArray(),
        );
        scene.add(
          createRiverMesh(
            [
              {
                ...{ id: "1", name: "A", width: 2 },
                points: new Float32Array(points),
              },
            ],
            day.direction,
          ),
        );
      }
      const size = 64;
      const renderer = new THREE.WebGLRenderer();
      renderer.setSize(size, size);
      const camera = new THREE.OrthographicCamera(
        ...([-extent, extent, extent, -extent, 0.1, 30] as const),
      );
      let middle = up.clone();
      if (layer === "cloud") {
        const system = createClouds(scene, 10, 0.5, up, day.direction);
        system.update(0, 0, up);
        // The cloud nearest to the wanted place comes into the middle.
        middle = system.meshes
          .map((mesh) => mesh.getWorldPosition(new THREE.Vector3()).normalize())
          .sort((a, b) => a.angleTo(up) - b.angleTo(up))[0];
      }
      camera.position.copy(middle).multiplyScalar(20);
      camera.up.set(0, 1, 0);
      camera.lookAt(0, 0, 0);
      const rows = suns.map((sun) => {
        day.setSun(...sun);
        renderer.render(scene, camera);
        const gl = renderer.getContext();
        const pixels = new Uint8Array(size * 4);
        gl.readPixels(0, size / 2, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        return Array.from({ length: size }, (_, x) => [
          ...pixels.slice(x * 4, x * 4 + 3),
        ]);
      });
      const lights = suns.map((sun) =>
        sunlight(middle.dot(sunDirection(...sun)), new THREE.Color()).toArray(),
      );
      return { rows, lights };
    },
    {
      ...{ ground: land, picture: false, slope: 0, layer: undefined },
      ...drawing,
    },
  );

const toLinear = (value: number) => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const toSrgb = (c: number) =>
  255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const sum = (color: number[]) => color.reduce((a, b) => a + b, 0);
const full: Rgb = [255, 0, 0];
const none: Rgb = [0, 0, 0];

test("AC1: land and water stay in their places under every Sun", async ({
  page,
}) => {
  await openEmptyPage(page);
  await page.route("**/1k/surface.png", (route) =>
    route.fulfill({ path: surfaceMask }),
  );
  for (const [view, isLand] of [
    [[47.5, 19.04], true],
    [[-30, 26], true],
    [[0, -150], false],
  ] as [Place, boolean][]) {
    const { rows } = await draw(page, {
      suns: [view, [view[0], view[1] + 90], [-view[0], view[1] + 180]],
      ...{ view, extent: 0.01, surface: "1k" },
    });
    for (const [i, row] of rows.entries()) {
      const [red, , blue] = row[32];
      expect(red > blue, `${view}, Sun ${i}: ${row[32]}`).toBe(isLand);
    }
  }
});

test("AC2: the twilight has no step on the globe", async ({ page }) => {
  await openEmptyPage(page);
  for (const surface of [full, none]) {
    // The whole band is in the picture: the day is in the west and the night in the east.
    const { rows } = await draw(page, {
      ...{ suns: [[0, -90]], view: [0, 0], extent: 5, surface },
      ground: [255, 255, 255],
    });
    const row = rows[0];
    expect(sum(row[4])).toBeGreaterThan(2 * sum(row[60]));
    for (let x = 1; x < row.length; x++)
      for (const channel of [0, 1, 2]) {
        const step = row[x - 1][channel] - row[x][channel];
        expect(step, `pixel ${x}, channel ${channel}`).toBeGreaterThanOrEqual(
          -1,
        );
        expect(step, `pixel ${x}, channel ${channel}`).toBeLessThan(16);
      }
  }
});

test("AC3: the ground, the water, the rivers, the clouds and earth.png change together", async ({
  page,
}) => {
  await openEmptyPage(page);
  const view: Place = [0, 0];
  // Noon, late afternoon, sunset, dusk and midnight.
  const suns = [0, 78, 90, 97, 180].map((lon): Place => [0, lon]);
  const base = { suns, view, extent: 0.01 };
  const layers: Record<string, Drawing> = {
    land: { ...base, surface: full },
    water: { ...base, surface: none },
    picture: { ...base, surface: full, picture: true },
    river: { ...base, surface: full, ground: [0, 0, 0], layer: "river" },
    cloud: { ...base, surface: full, ground: [0, 0, 0], layer: "cloud" },
  };
  for (const [name, drawing] of Object.entries(layers)) {
    const { rows, lights } = await draw(page, drawing);
    const colors = rows.map((row) => row[32]);
    for (let i = 1; i < colors.length; i++)
      expect(sum(colors[i]), `${name}, Sun ${i}: ${colors[i]}`).toBeLessThan(
        sum(colors[i - 1]),
      );
    // Never black, so the night has a picture too.
    expect(Math.max(...colors.at(-1)!), name).toBeGreaterThan(20);
    // The shader and TypeScript calculate the same light.
    if (name === "cloud" || name === "river") continue;
    const color = name === "water" ? ocean : land;
    for (const [i, light] of lights.entries())
      for (const channel of [0, 1, 2])
        expect(
          Math.abs(
            colors[i][channel] -
              toSrgb(toLinear(color[channel]) * light[channel]),
          ),
          `${name}, Sun ${i}, channel ${channel}`,
        ).toBeLessThanOrEqual(2);
  }
});

test("AC5: the side of a mountain that faces the Sun is lighter", async ({
  page,
}) => {
  await openEmptyPage(page);
  const { rows } = await draw(page, {
    // In the east, overhead and in the west. The ground leans towards the east.
    suns: [
      [0, 40],
      [0, 0],
      [0, -40],
    ],
    ...{ view: [0, 0], extent: 0.01, surface: full, slope: 10 },
  });
  const [east, noon, west] = rows.map((row) => sum(row[32]));
  expect(east).toBeGreaterThan(noon + 10);
  expect(noon).toBeGreaterThan(west + 10);
});

test("AC4: the plane and its trails stand out at night, even above snow", async ({
  page,
}) => {
  await openEmptyPage(page);
  const { ground, plane, trail } = await page.evaluate(async () => {
    const paths = [
      ...["/@id/three", "/src/earth/createEarth.ts", "/src/earth/dayNight.ts"],
      ...["/src/plane.ts", "/src/trail.ts", "/src/maneuvers.ts"],
      ...["/src/camera.ts", "/src/scale.ts"],
    ];
    const [
      THREE,
      { createEarth },
      { createDayNight },
      { createPlane },
      { createTrails },
      { createManeuvers },
      { cameraPlace, verticalFov },
      { RADIUS, FLIGHT_ALTITUDE },
    ] = (await Promise.all(paths.map((path) => import(path)))) as [
      typeof import("three"),
      typeof import("../src/earth/createEarth.ts"),
      typeof import("../src/earth/dayNight.ts"),
      typeof import("../src/plane.ts"),
      typeof import("../src/trail.ts"),
      typeof import("../src/maneuvers.ts"),
      typeof import("../src/camera.ts"),
      typeof import("../src/scale.ts"),
    ];
    const map = (value: number, srgb: boolean) => {
      const data = new Uint8Array([value, value, value, 255]);
      const texture = new THREE.DataTexture(data, 1, 1);
      if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
      texture.needsUpdate = true;
      return texture;
    };
    const scene = new THREE.Scene();
    const day = createDayNight(scene);
    const earth = createEarth(
      {
        land: map(245, true),
        ocean: map(245, true),
        surface: map(255, false),
        lakes: map(0, false),
      },
      1,
      day.direction,
    );
    scene.add(earth);
    const plane = createPlane();
    scene.add(plane.group);
    const trails = createTrails(scene, day.nearLight);
    const maneuvers = createManeuvers();
    const position = new THREE.Vector3(1, 0, 0);
    const heading = new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3();
    day.setSun(0, 180);
    for (let frame = 0; frame < 40; frame++) {
      const axis = new THREE.Vector3().crossVectors(position, heading);
      position.applyAxisAngle(axis, 0.002);
      heading.applyAxisAngle(axis, 0.002);
      right.crossVectors(position, heading).normalize();
      plane.group.position
        .copy(position)
        .multiplyScalar(RADIUS + FLIGHT_ALTITUDE);
      plane.group.quaternion.setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(right, position, heading),
      );
      plane.update(maneuvers, 0, 0);
      trails.update(plane.trailOrigins, right, 0.05);
    }
    day.update(position);
    plane.setLight(day.nearLight);
    const [width, height] = [1280, 720];
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    const camera = new THREE.PerspectiveCamera(
      verticalFov(width / height),
      width / height,
      0.05,
      100,
    );
    cameraPlace(position, heading, camera.position);
    camera.up.copy(heading);
    camera.lookAt(plane.group.position);
    /** Returns the relative luminance of every pixel, as defined by WCAG. */
    const luminance = () => {
      renderer.render(scene, camera);
      const gl = renderer.getContext();
      const pixels = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      const linear = (value: number) => {
        const c = value / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      return Array.from(
        { length: width * height },
        (_, i) =>
          0.2126 * linear(pixels[i * 4]) +
          0.7152 * linear(pixels[i * 4 + 1]) +
          0.0722 * linear(pixels[i * 4 + 2]),
      );
    };
    plane.group.visible = trails.mesh.visible = false;
    const empty = luminance();
    /** The median luminance of the pixels that an object changes. */
    const measure = (object: import("three").Object3D) => {
      object.visible = true;
      const values = luminance()
        .filter((value, i) => Math.abs(value - empty[i]) > 0.02)
        .sort((a, b) => a - b);
      object.visible = false;
      if (values.length < 100) throw new Error("Nothing is visible.");
      return values;
    };
    const planePixels = measure(plane.group);
    // The start of the trails, where they are the strongest; they fade out later.
    const trailPixels = measure(trails.mesh);
    return {
      ground: empty[(height / 2) * width + width / 2],
      plane: planePixels[Math.floor(planePixels.length / 2)],
      trail: trailPixels[Math.floor(trailPixels.length * 0.95)],
    };
  });
  const contrast = (value: number) => (value + 0.05) / (ground + 0.05);
  expect(contrast(plane), `plane ${plane}, ground ${ground}`).toBeGreaterThan(
    3,
  );
  expect(contrast(trail), `trail ${trail}, ground ${ground}`).toBeGreaterThan(
    3,
  );
});

interface GameState {
  frames: number;
  light: Rgb;
  sunHeight: number;
  sky: number;
  planeOffset: number;
  destination: { position: number[]; screen: [number, number] } | null;
}
const state = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __flightSmoke: () => GameState }).__flightSmoke(),
  );
/** Puts the Sun above a place, and returns the state after the next frames. */
async function setSun(page: Page, [lat, lon]: Place) {
  await page.evaluate(
    ([a, b]) =>
      (
        window as unknown as { __setSun: (lat: number, lon: number) => void }
      ).__setSun(a, b),
    [lat, lon] as const,
  );
  const { frames } = await state(page);
  await expect
    .poll(async () => (await state(page)).frames)
    .toBeGreaterThan(frames + 1);
  return state(page);
}

test("AC1, AC3, AC6: the game starts by day, and a new Sun moves nothing", async ({
  page,
}) => {
  await page.route("**/cities/cities.json", (route) =>
    route.fulfill({
      body: JSON.stringify([
        { id: "1", name: "Harare", country: "ZW", lat: -17.8, lon: 31 },
      ]),
    }),
  );
  await startGame(page);
  await expect(page.locator("#speed")).toBeVisible();
  await page.locator("#destination-open").click();
  await page.locator("#destination-list button").first().click();
  await expect.poll(async () => (await state(page)).destination).not.toBeNull();
  const day = await state(page);
  expect(day.light).toEqual([1, 1, 1]);
  expect(day.sky).toBe(0x071e31);

  const night = await setSun(page, [30, -154]);
  expect(night.sunHeight).toBeLessThan(-0.9);
  expect(Math.max(...night.light)).toBeLessThan(0.2);
  expect(night.sky).not.toBe(day.sky);
  expect(night.destination!.position).toEqual(day.destination!.position);
  expect(night.planeOffset).toBeLessThan(0.05);
  await expect(page.locator("#error")).toBeHidden();
});

test("AC2: the light of the game falls while the plane flies into the dusk", async ({
  page,
}) => {
  await startGame(page);
  await expect(page.locator("#speed")).toBeVisible();
  // The Sun is in the south, 75 degrees away, so the plane flies away from it.
  const first = await setSun(page, [-75, -154]);
  expect(first.light[2]).toBeLessThan(1);
  expect(first.light[2]).toBeGreaterThan(0.2);
  await expect
    .poll(async () => (await state(page)).light[2])
    .toBeLessThan(first.light[2] - 0.02);
  const second = await state(page);
  expect(second.sunHeight).toBeLessThan(first.sunHeight);
  second.light.forEach((value, i) =>
    expect(value).toBeLessThanOrEqual(first.light[i]),
  );
});
```

`tests/docs.test.ts` vége:

```ts
test("KAN-53 AC7: the light of the Sun is documented", () => {
  const day = read("docs/day-night.md");
  for (const topic of [
    ...["src/earth/dayNight.ts", "createDayNight()", "setSun(", "castShadow("],
    ...["SUN_SHADER", "sunDirection", "NIGHT_LIGHT", "NEAR_NIGHT", "TWILIGHT"],
    ...["## Tuning", "## Adding a new layer", "constant day", "earth.png"],
    ...["picture.frag.glsl", "e2e/day-night.e2e.ts", "__setSun("],
  ])
    assert.ok(day.includes(topic), topic);
  assert.doesNotMatch(day, /[áéíóöőúüű]/i);
  assert.ok(read("README.md").includes("(docs/day-night.md)"));
  assert.ok(read("docs/architecture.md").includes("src/earth/dayNight.ts"));
  assert.ok(read("docs/browser-tests.md").includes("day-night.e2e.ts"));
  // Sentences that were true only until this change.
  assert.doesNotMatch(
    read("docs/earth-surface.md"),
    /does not react to the lights/,
  );
  assert.doesNotMatch(read("docs/shadows.md"), /For a future sun model/);
});
```

### 2. Compute solar direction (AC1, AC2, AC4, AC5, AC6) — kész

**Fájl:** új `src/earth/dayNight.ts`; `vitest.config.ts`, `docs/COVERAGE.md`. A napirány, a fény képlete, a shader közös
szövege, a lámpák, a háttér és az árnyék iránya. **Teszt:** `tests/day-night.test.ts` AC1, AC2, AC4, AC6 és az árnyék
eltolása.

### 3. Synchronize scene lighting: gömb, víz, folyók, felhők (AC1, AC2, AC3, AC5, AC6) — kész

**Fájlok:** `src/earth/material.ts`, `createEarth.ts`, `riverMesh.ts`, `rivers.ts`, `shaders/earth.frag.glsl`,
`shaders/ocean.glsl`, `shaders/river.*.glsl`, új `shaders/picture.frag.glsl`, `src/clouds.ts`. **Teszt:**
`e2e/day-night.e2e.ts` AC1, AC2, AC3, AC5; változatlanul zöld a `earth`, `ocean`, `foam`, `terrain`, `river-drawing`,
`cloud-shape` böngészős teszt és a `ocean`, `river-mesh`, `clouds` egységteszt.

### 4. Gép, csíkok, füst, árnyékok és a játék bekötése (AC3, AC4, AC5, AC6) — magas kockázat: `start()` — kész

**Fájlok:** `src/plane.ts`, `trail.ts`, `smoke.ts`, `shadows.ts`, `cloudShadow.ts`, `main.ts`,
`e2e/city-names.e2e.ts`. **Teszt:** a két új fájl többi tesztje; változatlanul zöld az `aircraft`, `aircraft-alloc`,
`shadows`, `cloud-shadow`, `scale` egységteszt és az árnyékok böngészős tesztjei.

### 5. Mérőoldal: a víz bevárása — kész

**Fájlok:** `src/main.ts`, `e2e/benchmark/main.ts`. A megvalósítás közben derült ki: a mérőoldal csak a víz fájljainak
érkezését várta meg, a dekódolásukat nem, ezért a textúrák száma néha eltért. **Teszt:** `flight-report.e2e.ts` KAN-48 AC2.

### 6. Dokumentáció (AC7) — kész

**Fájlok:** új `docs/day-night.md`; `README.md`, `docs/architecture.md`, `earth-surface.md`, `ocean.md`, `terrain.md`,
`shadows.md`, `clouds.md`, `rivers.md`, `aircraft.md`, `browser-tests.md`. **Teszt:** `tests/docs.test.ts` KAN-53 AC7.

## Lefedettség

| AC  | Feladat | Teszt                                                                           |
| --- | ------- | ------------------------------------------------------------------------------- |
| AC1 | 2, 3, 4 | `day-night.test.ts` AC1 (2 db), `day-night.e2e.ts` AC1 (2 db)                   |
| AC2 | 2, 3, 4 | `day-night.test.ts` AC2 (2 db), `day-night.e2e.ts` AC2 (2 db)                   |
| AC3 | 3, 4    | `day-night.test.ts` AC3 (2 db), `day-night.e2e.ts` AC3 (2 db)                   |
| AC4 | 2, 4    | `day-night.test.ts` AC4, `day-night.e2e.ts` AC4                                 |
| AC5 | 2, 3, 4 | `day-night.test.ts` AC5 (2 db), `day-night.e2e.ts` AC5                          |
| AC6 | 2, 4    | `day-night.test.ts` AC6, `day-night.e2e.ts` AC6; `earth.e2e.ts` KAN-37 AC1, AC6 |
| AC7 | 6       | `docs.test.ts` KAN-53 AC7                                                       |

## Graphify queries

- 2: `graphify query "sun direction light day night"`, `graphify explain "latLonToVector"`
- 3: `graphify explain "createEarthMaterial"`, `graphify explain "createRiverMesh"`
- 4: `graphify explain "createCloudShadows"`, `graphify explain "createAircraftShadow"`
- 6: `graphify query "surface shadows documentation integration"`
