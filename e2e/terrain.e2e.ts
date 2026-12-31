// The terrain in the browser: its shading, the shadows on it, the loading screen and the
// load of the graphics probe. See docs/terrain.md.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 640, height: 360 } });

const realTerrain = join(
  fileURLToPath(new URL("..", import.meta.url)),
  "local-assets/earth-v1.3.0/terrain.bin",
);
/** A plateau of 0.11 units. With swapped bytes it would be 0.26 units high. */
const plateau = Buffer.alloc(513 * 257 * 2);
for (let i = 0; i < plateau.length; i += 2) plateau.writeUInt16LE(24_030, i);

interface TerrainState {
  frames: number;
  /** Heights above the sphere: the ground under the plane, and its shadow. */
  surfaceHeight: number;
  shadowAltitude: number;
  planeAltitude: number;
  cameraAltitude: number;
  /** Distance of the plane from the middle of the picture; 1 is the edge. */
  planeOffset: number;
}
const state = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as { __flightSmoke?: () => TerrainState }
      ).__flightSmoke?.() ?? null,
  );

/** Opens an empty page that has the same origin as the game. */
async function openEmptyPage(page: Page) {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
}

type Rgb = [number, number, number];
interface Scenery {
  land: Rgb;
  ocean: Rgb;
  surface: Rgb;
  lakes: Rgb;
}
/**
 * Draws a globe with one-colour maps from above, without and with a hill whose middle is
 * at 30° S, 26° E, and reads two points: on the side of the light, which is opposite to
 * the direction of the shadows, and on the other side.
 * Input: the page, the maps and the height of the ground around the hill as a sample.
 */
const drawHill = (page: Page, scenery: Scenery, ground = 0) =>
  page.evaluate(
    async ({ scenery, ground }) => {
      const paths = [
        ...["/@id/three", "/src/earth/createEarth.ts"],
        ...["/src/earth/terrain.ts", "/src/flight.ts", "/src/shadows.ts"],
      ];
      const [THREE, { createEarth }, terrain, { latLonToVector }, shadows] =
        (await Promise.all(paths.map((path) => import(path)))) as [
          typeof import("three"),
          typeof import("../src/earth/createEarth.ts"),
          typeof import("../src/earth/terrain.ts"),
          typeof import("../src/flight.ts"),
          typeof import("../src/shadows.ts"),
        ];
      const rad = THREE.MathUtils.degToRad;
      const middle = latLonToVector(rad(-30), rad(26));
      const size = 64;
      const renderer = new THREE.WebGLRenderer();
      renderer.setSize(size, size);
      const toShadow = shadows
        .calculateShadowOffset(middle, 1)
        .normalize()
        .multiplyScalar(0.5);

      const draw = (hill: number) => {
        const map = (color: number[], srgb: boolean) => {
          const data = new Uint8Array([...color, 255]);
          const texture = new THREE.DataTexture(data, 1, 1);
          if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
          texture.needsUpdate = true;
          return texture;
        };
        const earth = createEarth(
          {
            land: map(scenery.land, true),
            ocean: map(scenery.ocean, true),
            surface: map(scenery.surface, false),
            lakes: map(scenery.lakes, false),
          },
          1,
        );
        // A cone with a radius of one unit.
        const samples = Uint16Array.from({ length: 513 * 257 }, (_, i) => {
          const row = Math.floor(i / 513);
          const point = latLonToVector(
            rad(90 - (row * 180) / 256),
            rad(((i % 513) * 360) / 512 - 180),
          );
          const distance = 10 * point.angleTo(middle);
          return ground + hill * Math.max(0, 1 - distance);
        });
        terrain.raiseTerrain(earth.geometry, samples);
        const scene = new THREE.Scene();
        scene.add(earth);
        return [-1, 1].map((side) => {
          const place = middle
            .clone()
            .multiplyScalar(10)
            .addScaledVector(toShadow, side)
            .normalize();
          const camera = new THREE.OrthographicCamera(
            ...([-0.01, 0.01, 0.01, -0.01, 1, 30] as const),
          );
          camera.position.copy(place).multiplyScalar(20);
          camera.lookAt(0, 0, 0);
          renderer.render(scene, camera);
          const gl = renderer.getContext();
          const pixel = new Uint8Array(4);
          gl.readPixels(
            ...([size / 2, size / 2, 1, 1] as const),
            ...([gl.RGBA, gl.UNSIGNED_BYTE, pixel] as const),
          );
          return [...pixel.slice(0, 3)];
        });
      };
      const [flat] = draw(0);
      const [light, dark] = draw(40_000);
      return { flat, light, dark };
    },
    { scenery, ground },
  );
const difference = (a: readonly number[], b: readonly number[]) =>
  Math.max(...a.map((value, i) => Math.abs(value - b[i])));

const land: Rgb = [160, 120, 80];
const ocean: Rgb = [20, 60, 160];
const none: Rgb = [0, 0, 0];
const full: Rgb = [255, 255, 255];

test("AC6: slopes are lit from the side opposite to the shadows", async ({
  page,
}) => {
  await openEmptyPage(page);
  const { flat, light, dark } = await drawHill(
    page,
    { land, ocean, surface: full, lakes: none },
    10_000,
  );
  // The flat plateau keeps the colour of the map.
  expect(difference(flat, land)).toBeLessThanOrEqual(2);
  for (let channel = 0; channel < 3; channel++) {
    expect(light[channel], `${light}`).toBeGreaterThan(flat[channel] + 5);
    expect(dark[channel], `${dark}`).toBeLessThan(flat[channel] - 5);
  }
});

for (const [water, maps] of [
  ["ocean", { surface: none, lakes: none }],
  ["lake", { surface: full, lakes: full }],
] as const)
  test(`AC6: a slope does not shade the ${water}`, async ({ page }) => {
    await openEmptyPage(page);
    const { flat, light, dark } = await drawHill(page, {
      ...{ land, ocean },
      ...maps,
    });
    if (water === "ocean")
      expect(difference(flat, ocean)).toBeLessThanOrEqual(2);
    expect(difference(light, flat)).toBeLessThanOrEqual(2);
    expect(difference(dark, flat)).toBeLessThanOrEqual(2);
  });

test("AC5: the terrain is ready before the first frame of the game", async ({
  page,
}) => {
  await page.route("**/terrain.bin", (route) =>
    route.fulfill({ body: plateau }),
  );
  await page.addInitScript(() => {
    // Every frame waits until the test releases it.
    const request = window.requestAnimationFrame.bind(window);
    const waiting: FrameRequestCallback[] = [];
    let held = true;
    window.requestAnimationFrame = (callback) =>
      held ? waiting.push(callback) : request(callback);
    Object.assign(window, {
      __release: () => {
        held = false;
        waiting.splice(0).forEach((callback) => request(callback));
      },
    });
  });
  await startGame(page);
  const loading = page.locator("#loading");
  await expect(loading.getByRole("status")).toContainText(
    "Getting ready for takeoff…",
  );
  await expect.poll(() => state(page)).not.toBeNull();
  await expect(loading).toBeVisible();
  const before = (await state(page))!;
  expect(before.frames).toBe(0);
  expect(before.surfaceHeight).toBeCloseTo(0.11, 4);

  await page.evaluate(() =>
    (window as unknown as { __release: () => void }).__release(),
  );
  await expect(loading).toBeHidden();
  // The game also gives the terrain to the shadow of the plane (AC8).
  const { shadowAltitude } = (await state(page))!;
  expect(shadowAltitude).toBeCloseTo(0.19, 3);
});

test("AC5: a terrain with a wrong length offers a retry", async ({ page }) => {
  await page.route("**/terrain.bin", (route) =>
    route.fulfill({ body: plateau.subarray(2) }),
  );
  await startGame(page);
  const loading = page.locator("#loading");
  await expect(loading.getByRole("status")).toHaveText(
    "Loading failed Could not load terrain.bin.",
  );
  await expect(loading.getByRole("button", { name: "Retry" })).toBeVisible();
  expect(await state(page)).toBeNull();
});

for (const source of ["plateau", "real terrain"] as const)
  test(`AC8: the shadow of the plane is visible at the start on the ${source}`, async ({
    page,
  }) => {
    test.skip(
      source === "real terrain" && !existsSync(realTerrain),
      "The Earth package is not installed.",
    );
    await page.route("**/terrain.bin", (route) =>
      route.fulfill(
        source === "plateau" ? { body: plateau } : { path: realTerrain },
      ),
    );
    await openEmptyPage(page);
    const pixels = await page.evaluate(async () => {
      const paths = [
        ...["/@id/three", "/src/earth/createEarth.ts"],
        ...["/src/earth/terrain.ts", "/src/flight.ts", "/src/shadows.ts"],
        ...["/src/plane.ts", "/src/maneuvers.ts", "/src/earth/assets.ts"],
        "/src/scale.ts",
      ];
      const [
        THREE,
        { createEarth },
        { raiseTerrain },
        { latLonToVector },
        { createAircraftShadow },
        { createPlane },
        { createManeuvers },
        { createEarthLoader },
        { RADIUS, FLIGHT_ALTITUDE },
      ] = (await Promise.all(paths.map((path) => import(path)))) as [
        typeof import("three"),
        typeof import("../src/earth/createEarth.ts"),
        typeof import("../src/earth/terrain.ts"),
        typeof import("../src/flight.ts"),
        typeof import("../src/shadows.ts"),
        typeof import("../src/plane.ts"),
        typeof import("../src/maneuvers.ts"),
        typeof import("../src/earth/assets.ts"),
        typeof import("../src/scale.ts"),
      ];
      const layers = await createEarthLoader().load("1k");
      const earth = createEarth(layers, 1);
      // The colour does not matter here, only what covers what.
      earth.material = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const surfaceRadius = raiseTerrain(earth.geometry, layers.terrain);
      const scene = new THREE.Scene();
      scene.add(earth);
      const up = latLonToVector(
        THREE.MathUtils.degToRad(-30),
        THREE.MathUtils.degToRad(26),
      );
      const heading = new THREE.Vector3(0, 1, 0).projectOnPlane(up).normalize();
      const right = new THREE.Vector3().crossVectors(up, heading);
      const plane = createPlane();
      plane.group.position.copy(up).multiplyScalar(RADIUS + FLIGHT_ALTITUDE);
      plane.group.quaternion.setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(right, up, heading),
      );
      const maneuvers = createManeuvers();
      plane.update(maneuvers, 0, 0);
      const count = (
        radius: (direction: import("three").Vector3) => number,
      ) => {
        const shadow = createAircraftShadow(scene, plane.group, radius);
        shadow.update(maneuvers, 0, plane.model);
        const size = 256;
        const renderer = new THREE.WebGLRenderer({ stencil: true });
        renderer.setSize(size, size);
        const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 30);
        camera.position.copy(up).multiplyScalar(20);
        camera.up.copy(heading);
        camera.lookAt(0, 0, 0);
        renderer.render(scene, camera);
        const gl = renderer.getContext();
        const data = new Uint8Array(size * size * 4);
        gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, data);
        shadow.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
        let dark = 0;
        for (let i = 0; i < data.length; i += 4) if (data[i] < 250) dark++;
        return dark;
      };
      return {
        onTerrain: count(surfaceRadius),
        // Far above everything: the whole silhouette.
        whole: count((direction) => surfaceRadius(direction) + 0.1),
      };
    });
    expect(pixels.whole).toBeGreaterThan(500);
    expect(pixels.onTerrain / pixels.whole).toBeGreaterThan(0.9);
  });

test("AC10: the graphics probe draws a globe as detailed as the game", async ({
  page,
}) => {
  await openEmptyPage(page);
  const vertices = await page.evaluate(async () => {
    const paths = ["/src/earth/graphicsProbe.ts", "/@id/three"];
    const [{ measureFrameTimes }, THREE] = (await Promise.all(
      paths.map((path) => import(path)),
    )) as [
      typeof import("../src/earth/graphicsProbe.ts"),
      typeof import("three"),
    ];
    const renderer = new THREE.WebGLRenderer();
    const controller = new AbortController();
    const counts: number[] = [];
    renderer.render = (scene) => {
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh)
          counts.push(object.geometry.getAttribute("position").count);
      });
      controller.abort(new Error("seen"));
    };
    await measureFrameTimes(renderer, controller.signal).catch(() => {});
    return counts;
  });
  expect(vertices).toEqual([513 * 257]);
});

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
        // The camera keeps its own height, see KAN-56 AC6 in scale.e2e.ts.
        expect(Math.abs(now.cameraAltitude - 4.51)).toBeLessThan(0.1);
        expect(now.planeOffset).toBeLessThan(1e-6);
        return now.planeAltitude;
      },
      { intervals: [50] },
    )
    .toBeCloseTo(0.52, 6);
  expect(now.surfaceHeight).toBe(0);
});
