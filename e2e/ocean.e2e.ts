// The moving water: its picture on an empty page, and its late loading in the game. See
// docs/ocean.md.
import { expect, test, type Page, type Route } from "@playwright/test";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 640, height: 360 } });

type Rgb = [number, number, number];
const land: Rgb = [160, 120, 80];
const ocean: Rgb = [20, 60, 160];
const none: Rgb = [0, 0, 0];
const full: Rgb = [255, 255, 255];
/** What covers the whole globe. */
const covers = {
  ocean: { surface: none, lakes: none },
  land: { surface: full, lakes: none },
  lake: { surface: full, lakes: full },
} as const;

/** One picture. The camera looks at the place from the given direction. */
interface Shot {
  at: [lat: number, lon: number];
  /** Seconds after the waves were set; the shots are in the order of time. */
  time: number;
  /** Degrees between the camera and straight up, towards the shadows. */
  tilt?: number;
}
interface Scenery {
  cover: keyof typeof covers;
  /** The layers that have a pattern; the others are flat. Undefined: no textures. */
  layers?: ("a" | "b")[];
  shots: Shot[];
  /** Half of the width of the picture in scene units. */
  extent?: number;
}

/** Opens an empty page that has the same origin as the game. */
async function openEmptyPage(page: Page) {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
}

/** Draws the shots with one globe. Returns the colours of each, 32 × 32 pixels. */
const draw = (page: Page, scenery: Scenery) =>
  page.evaluate(
    async ({ layers, shots, extent = 0.3, maps }) => {
      const paths = [
        ...["/@id/three", "/src/earth/createEarth.ts", "/src/earth/ocean.ts"],
        ...["/src/flight.ts", "/src/shadows.ts"],
      ];
      const [
        THREE,
        { createEarth },
        { createOcean },
        { latLonToVector },
        { calculateShadowOffset },
      ] = (await Promise.all(paths.map((path) => import(path)))) as [
        typeof import("three"),
        typeof import("../src/earth/createEarth.ts"),
        typeof import("../src/earth/ocean.ts"),
        typeof import("../src/flight.ts"),
        typeof import("../src/shadows.ts"),
      ];
      const color = (value: readonly number[], srgb: boolean) => {
        const data = new Uint8Array([...value, 255]);
        const texture = new THREE.DataTexture(data, 1, 1);
        if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
        texture.needsUpdate = true;
        return texture;
      };
      /** A normal map: round hills, or flat water. */
      const wave = (pattern: boolean) => {
        const width = 32;
        const data = new Uint8Array(width * width * 4).fill(255);
        for (let i = 0; i < width * width; i++) {
          const x = ((i % width) / width) * 2 * Math.PI;
          const y = (Math.floor(i / width) / width) * 2 * Math.PI;
          data[i * 4] = pattern ? 128 + 60 * Math.sin(2 * x) : 128;
          data[i * 4 + 1] = pattern ? 128 + 60 * Math.sin(2 * y) : 128;
        }
        const texture = new THREE.DataTexture(data, width, width);
        texture.magFilter = texture.minFilter = THREE.LinearFilter;
        texture.needsUpdate = true;
        return texture;
      };
      const earth = createEarth(
        {
          land: color(maps.land, true),
          ocean: color(maps.ocean, true),
          surface: color(maps.surface, false),
          lakes: color(maps.lakes, false),
        },
        1,
      );
      const water = createOcean(
        earth.material as import("three").ShaderMaterial,
      );
      if (layers)
        water.setWaves({
          waveA: wave(layers.includes("a")),
          waveB: wave(layers.includes("b")),
        });
      const scene = new THREE.Scene();
      scene.add(earth);
      const size = 32;
      const renderer = new THREE.WebGLRenderer();
      renderer.setSize(size, size);
      let now = 0;
      return shots.map(({ at: [lat, lon], time, tilt = 0 }) => {
        water.update(time - now);
        now = time;
        const up = latLonToVector(
          THREE.MathUtils.degToRad(lat),
          THREE.MathUtils.degToRad(lon),
        );
        const toShadow = calculateShadowOffset(up, 1).normalize();
        const angle = THREE.MathUtils.degToRad(tilt);
        const camera = new THREE.OrthographicCamera(
          ...([-extent, extent, extent, -extent, 0.1, 30] as const),
        );
        camera.position
          .copy(up)
          .multiplyScalar(10)
          .addScaledVector(up, 5 * Math.cos(angle))
          .addScaledVector(toShadow, 5 * Math.sin(angle));
        camera.up.copy(toShadow);
        camera.lookAt(up.clone().multiplyScalar(10));
        renderer.render(scene, camera);
        const gl = renderer.getContext();
        const pixels = new Uint8Array(size * size * 4);
        gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        return [...pixels];
      });
    },
    { ...scenery, maps: { land, ocean, ...covers[scenery.cover] } },
  );
/** Returns the largest difference of two pictures, from 0 to 255. */
const difference = (a: number[], b: number[]) =>
  a.reduce((most, value, i) => Math.max(most, Math.abs(value - b[i])), 0);
/** Returns the average of the red, green and blue of a picture. */
const brightness = (picture: number[]) =>
  picture.reduce((sum, value, i) => sum + (i % 4 < 3 ? value : 0), 0) /
  ((picture.length / 4) * 3);

const pacific: Shot["at"] = [5, -150];

for (const layer of ["a", "b"] as const)
  test(`AC2: layer ${layer} moves on the ocean while the camera stands`, async ({
    page,
  }) => {
    await openEmptyPage(page);
    const shots = [3, 3.5].map((time) => ({ at: pacific, time }));
    const [first, second] = await draw(page, {
      ...{ cover: "ocean", layers: [layer], shots },
    });
    expect(difference(first, second)).toBeGreaterThan(5);
  });

for (const cover of ["land", "lake"] as const)
  test(`AC2, AC3: the ${cover} neither moves nor glints`, async ({ page }) => {
    await openEmptyPage(page);
    const [first, second, tilted] = await draw(page, {
      cover,
      layers: ["a", "b"],
      shots: [
        { at: pacific, time: 3 },
        { at: pacific, time: 4 },
        { at: pacific, time: 4, tilt: 30 },
      ],
    });
    expect(difference(first, second)).toBe(0);
    expect(difference(first, tilted)).toBeLessThanOrEqual(1);
  });

test("AC3: the glint is seen from the side that mirrors the light", async ({
  page,
}) => {
  await openEmptyPage(page);
  for (const layers of [[], ["a", "b"]] as ("a" | "b")[][]) {
    const [above, mirrored, behind] = await draw(page, {
      cover: "ocean",
      layers,
      shots: [
        { at: pacific, time: 3 },
        { at: pacific, time: 3, tilt: 30 },
        { at: pacific, time: 3, tilt: -30 },
      ],
    });
    expect(brightness(mirrored)).toBeGreaterThan(brightness(above) + 10);
    expect(brightness(mirrored)).toBeGreaterThan(brightness(behind) + 10);
  }
});

test("AC5: the ocean has the colour of the map without the waves", async ({
  page,
}) => {
  await openEmptyPage(page);
  const shots = [
    { at: pacific, time: 0 },
    { at: pacific, time: 5, tilt: 30 },
  ];
  // The textures alone change nothing in the first moment.
  const [arrived] = await draw(page, {
    ...{ cover: "ocean", layers: ["a", "b"], shots },
  });
  for (const picture of [
    ...(await draw(page, { cover: "ocean", shots })),
    arrived,
  ])
    for (let i = 0; i < picture.length; i++)
      if (i % 4 < 3)
        expect(Math.abs(picture[i] - ocean[i % 4])).toBeLessThanOrEqual(2);
});

test("AC6: the waves continue across the date line and at the poles", async ({
  page,
}) => {
  await openEmptyPage(page);
  const near = 0.00001;
  const pictures = await draw(page, {
    cover: "ocean",
    layers: ["a", "b"],
    extent: 0.001,
    shots: (
      [
        [10, 180 - near],
        [10, -180 + near],
        [-55, 180 - near],
        [-55, -180 + near],
        [90 - near, 20],
        [90 - near, -160],
        [-90 + near, 70],
        [-90 + near, -110],
      ] as Shot["at"][]
    ).map((at) => ({ at, time: 3 })),
  });
  for (let i = 0; i < pictures.length; i += 2) {
    const middles = pictures.slice(i, i + 2).map((picture) => {
      const middle = (32 * 16 + 16) * 4;
      return picture.slice(middle, middle + 3);
    });
    expect(difference(middles[0], middles[1]), `${i}`).toBeLessThanOrEqual(3);
    // Not black, as after a division by zero.
    expect(Math.max(...middles[0])).toBeGreaterThan(50);
  }
});

interface WaterState {
  frames: number;
  gameTime: number;
  bank: number;
  /** Seconds since the water moves; 0 if it is static. */
  waterTime: number;
}
const state = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as { __flightSmoke?: () => WaterState }
      ).__flightSmoke?.() ?? null,
  );
/** Checks that the time goes on and that the A key turns the plane. */
async function expectFlying(page: Page) {
  const before = (await state(page))!.gameTime;
  await page.keyboard.down("a");
  await expect.poll(async () => (await state(page))!.bank).toBeGreaterThan(0.2);
  await page.keyboard.up("a");
  expect((await state(page))!.gameTime).toBeGreaterThan(before);
  await expect(page.locator("#error")).toBeHidden();
}

test("AC1: the waves are requested only when the plane can be controlled", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const requests: object[] = [];
    let held: FrameRequestCallback[] | undefined = [];
    const frame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) =>
      held ? held.push(callback) : frame(callback);
    const load = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const name = String(input).split("/").at(-1)!;
      if (/^(wave|noise)/.test(name)) {
        const { __flightSmoke } = window as unknown as {
          __flightSmoke: () => {
            frames: number;
            controls: { left: boolean };
          };
        };
        // A key pressed at this moment already belongs to the plane.
        window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyA" }));
        const { frames, controls } = __flightSmoke();
        window.dispatchEvent(new KeyboardEvent("keyup", { code: "KeyA" }));
        const hud = !document.querySelector<HTMLElement>("#hud")!.hidden;
        requests.push({ name, frames, left: controls.left, hud });
      }
      return load(input, init);
    };
    Object.assign(window, {
      __water: {
        requests,
        release: () => {
          const callbacks = held ?? [];
          held = undefined;
          callbacks.forEach((callback) => frame(callback));
        },
      },
    });
  });
  const requests = () =>
    page.evaluate(
      () =>
        (window as unknown as { __water: { requests: object[] } }).__water
          .requests,
    );
  await startGame(page);
  await expect(page.locator("#loading").getByRole("status")).toContainText(
    "Getting ready for takeoff…",
  );
  await expect.poll(() => state(page)).not.toBeNull();
  // Everything is ready except the first frame.
  expect(await requests()).toEqual([]);
  await page.evaluate(() =>
    (
      window as unknown as { __water: { release: () => void } }
    ).__water.release(),
  );
  await expect
    .poll(async () => (await state(page))!.waterTime)
    .toBeGreaterThan(0);
  const ready = { frames: 1, left: true, hud: true };
  expect(await requests()).toEqual([
    { name: "wave-a.png", ...ready },
    { name: "wave-b.png", ...ready },
  ]);
  // The water moves with the time of the game.
  const { waterTime } = (await state(page))!;
  await expect
    .poll(async () => (await state(page))!.waterTime)
    .toBeGreaterThan(waterTime);
});

for (const file of ["wave-a.png", "wave-b.png"])
  for (const [problem, answer] of [
    ["is missing", (route: Route) => route.fulfill({ status: 404 })],
    ["breaks off", (route: Route) => route.abort()],
    ["never arrives", () => {}],
  ] as const)
    test(`AC4: the flight goes on if ${file} ${problem}`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      let asked = 0;
      await page.route(`**/${file}`, (route) => {
        asked++;
        return answer(route);
      });
      await startGame(page);
      await expect.poll(() => asked).toBe(1);
      await expectFlying(page);
      expect((await state(page))!.waterTime).toBe(0);
      expect(errors).toEqual([]);
    });
