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

/** The state of the time of the day in the game (KAN-54). */
interface DayState extends GameState {
  gameTime: number;
  dayMode: "day" | "cycle";
  daySpeed: number;
  dayPhase: number;
  sun: [number, number, number];
}
const dayState = async (page: Page) => (await state(page)) as DayState;
const dayButton = (page: Page) =>
  page.getByRole("button", { name: "Time of day" });
const dayPanel = (page: Page) => page.locator("#day-night");
const constantDay = (page: Page) =>
  page.getByRole("radio", { name: "Constant day" });
const dayCycle = (page: Page) =>
  page.getByRole("radio", { name: "Day-night cycle" });
const speedSlider = (page: Page) => page.getByRole("slider", { name: "Speed" });
/** The angle between two directions of the Sun, in radians. */
const angleBetween = (a: number[], b: number[]) =>
  2 * Math.asin(Math.hypot(...a.map((value, i) => value - b[i])) / 2);

test("KAN-54 AC1, AC2, AC6: the panel changes the mode and the speed", async ({
  page,
}) => {
  await startGame(page);
  await expect(page.locator("#speed")).toBeVisible();
  const start = await dayState(page);
  expect(start.dayMode).toBe("day");
  expect(start.light).toEqual([1, 1, 1]);
  // At most 25 degrees from the plane.
  expect(start.sunHeight).toBeGreaterThan(Math.cos((25.1 * Math.PI) / 180));

  // The mouse.
  await expect(dayPanel(page)).toBeHidden();
  await dayButton(page).click();
  await expect(dayButton(page)).toHaveAttribute("aria-expanded", "true");
  await expect(constantDay(page)).toBeChecked();
  await expect(speedSlider(page)).toBeDisabled();
  await dayCycle(page).check();
  await expect(speedSlider(page)).toBeEnabled();
  await expect(speedSlider(page)).toHaveValue("5");
  await expect(dayPanel(page)).toContainText("One day: 2 min");
  const first = await dayState(page);
  expect(first.dayMode).toBe("cycle");
  await expect
    .poll(async () => (await dayState(page)).dayPhase)
    .not.toBe(first.dayPhase);

  // The keyboard.
  await speedSlider(page).focus();
  await page.keyboard.press("End");
  await expect(dayPanel(page)).toContainText("One day: 1 min");
  expect((await dayState(page)).daySpeed).toBe(10);
  await page.keyboard.press("Home");
  await expect(dayPanel(page)).toContainText("One day: 10 min");
  expect((await dayState(page)).daySpeed).toBe(1);
  await page.keyboard.press("Escape");
  await expect(dayPanel(page)).toBeHidden();
  await expect(dayButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await dayCycle(page).focus();
  await page.keyboard.press("ArrowUp");
  await expect(constantDay(page)).toBeChecked();
  expect((await dayState(page)).dayMode).toBe("day");
  await expect(speedSlider(page)).toBeDisabled();
});

test("KAN-54 AC3, AC4: the background does not move the Sun", async ({
  page,
}) => {
  /** Tells the page that it is hidden or visible; a headless page is always visible. */
  const setHidden = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        value,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  await page.clock.install();
  await startGame(page);
  await expect(page.locator("#speed")).toBeVisible();
  await dayButton(page).click();
  await dayCycle(page).check();
  await speedSlider(page).fill("10");
  // From here only the test moves the time.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.clock.runFor(3000);
  const before = await dayState(page);

  await setHidden(true);
  await setHidden(false);
  // One frame, ten minutes later.
  await page.clock.fastForward(600_000);
  const back = await dayState(page);
  expect(back.frames).toBe(before.frames + 1);
  expect(back.dayPhase).toBe(before.dayPhase);
  expect(back.sun).toEqual(before.sun);

  await page.clock.runFor(200);
  const later = await dayState(page);
  const seconds = later.gameTime - back.gameTime;
  expect(seconds).toBeGreaterThan(0);
  expect(seconds).toBeLessThan(0.25);
  // Speed 10 is one turn in a minute.
  const angle = angleBetween(back.sun, later.sun);
  expect(angle).toBeGreaterThan(0);
  expect(angle).toBeLessThanOrEqual((seconds * 2 * Math.PI) / 60 + 1e-6);
});

test("KAN-54 AC5: the constant day ends the night", async ({ page }) => {
  await startGame(page);
  await expect(page.locator("#speed")).toBeVisible();
  // The Sun of a test stays until the next choice of a mode.
  const night = (await setSun(page, [30, -154])) as DayState;
  expect(Math.max(...night.light)).toBeLessThan(0.2);
  await dayButton(page).click();
  await dayCycle(page).check();
  await constantDay(page).check();
  await expect
    .poll(async () => (await dayState(page)).light)
    .toEqual([1, 1, 1]);
  expect((await dayState(page)).gameTime - night.gameTime).toBeGreaterThan(1);
  await expect(page.locator("#error")).toBeHidden();
});

for (const [width, height] of [
  [320, 568],
  [568, 320],
  [568, 232],
])
  test.describe(`KAN-54 on ${width} x ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });
    test("AC6: the button covers nothing, and only one panel is open", async ({
      page,
    }) => {
      await startGame(page);
      await expect(page.locator("#joystick")).toBeVisible();
      await expect(page.locator("#destination-open")).toBeVisible();
      const button = (await dayButton(page).boundingBox())!;
      expect(button.width).toBeGreaterThanOrEqual(44);
      expect(button.height).toBeGreaterThanOrEqual(44);
      for (const selector of [
        ...["#change-quality", "#destination-open", "#speed", "#joystick"],
        ...["#compass", "#action-buttons"],
      ]) {
        const other = (await page.locator(selector).boundingBox())!;
        const apart =
          button.x + button.width <= other.x ||
          other.x + other.width <= button.x ||
          button.y + button.height <= other.y ||
          other.y + other.height <= button.y;
        expect(apart, selector).toBe(true);
      }

      await dayButton(page).tap();
      await dayCycle(page).tap();
      await expect(speedSlider(page)).toBeEnabled();
      const box = (await dayPanel(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y + box.height).toBeLessThanOrEqual(height);

      for (const [opener, panel] of [
        ["#change-quality", "#quality-panel"],
        ["#destination-open", "#destination"],
      ]) {
        await page.locator(opener).tap();
        await expect(page.locator(panel)).toBeVisible();
        await expect(dayPanel(page)).toBeHidden();
        // Closed first, because on a small screen it may cover the button.
        await page.locator(opener).tap();
        await dayButton(page).tap();
        await expect(dayPanel(page)).toBeVisible();
        await page.locator(opener).tap();
        await expect(dayPanel(page)).toBeHidden();
        await page.locator(opener).tap();
      }
      // An open panel is closed by the button of the time too.
      await page.locator("#change-quality").tap();
      await dayButton(page).dispatchEvent("click");
      await expect(page.locator("#quality-panel")).toBeHidden();
      await expect(dayPanel(page)).toBeVisible();
    });
  });
