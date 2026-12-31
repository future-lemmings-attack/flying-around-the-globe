// The globe made of the Earth maps: colours, geography, the seam at the date line, and
// the build without the Earth package. The drawing tests need no game: they import
// createEarth() on an empty page. See docs/earth-surface.md.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { magentaPicture, magentaShare } from "./magenta.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
/** Two unchanged maps of the real package; the sample package has only tiny ones. */
const masks = join(root, "e2e/fixtures/earth-masks");
/** The developer's copy of the whole package; CI does not have it. */
const realPackage = join(root, "local-assets/earth-v1.3.0");
const sizes = { "1k": 1024, "2k": 2048, "4k": 4096 } as const;
type Level = keyof typeof sizes;
type Rgb = [number, number, number];
type MapName = "land" | "ocean" | "surface" | "lakes";

/** What to draw. A map is one colour, or a level that the game's loader downloads. */
interface Drawing {
  maps: Record<MapName, Rgb | Level>;
  /** Places in the middle of a small square picture: latitude and longitude. */
  points: [lat: number, lon: number][];
  /** Half of the width of the picture, in scene units; the radius is 10. */
  extent?: number;
}

const land: Rgb = [200, 120, 40];
const ocean: Rgb = [20, 60, 160];
const places = {
  balaton: [46.98, 18.06],
  balatonLand: [46.2, 17.7],
  victoria: [-1, 33],
  victoriaLand: [-1, 30.5],
  superior: [47.7, -87.5],
  superiorLand: [49.5, -87.5],
  budapest: [47.5, 19.04],
  start: [-30, 26],
  pacific: [0, -150],
} as const satisfies Record<string, [number, number]>;

/** Opens an empty page that has the same origin as the game. */
async function openEmptyPage(page: Page) {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
}

/**
 * Draws every point with a new globe and a new renderer, so each picture is a first frame.
 * Input: the page and the drawing.
 * Returns the middle pixel of each picture, how many pixels show the background, and the
 * lake colour of the game.
 */
function draw(page: Page, drawing: Drawing) {
  return page.evaluate(async ({ maps, points, extent = 0.002 }) => {
    const paths = [
      ...["/@id/three", "/src/earth/createEarth.ts", "/src/earth/material.ts"],
      ...["/src/earth/assets.ts", "/src/flight.ts"],
    ];
    const [THREE, { createEarth }, { LAKE_COLOR }, assets, { latLonToVector }] =
      (await Promise.all(paths.map((path) => import(path)))) as [
        typeof import("three"),
        typeof import("../src/earth/createEarth.ts"),
        typeof import("../src/earth/material.ts"),
        typeof import("../src/earth/assets.ts"),
        typeof import("../src/flight.ts"),
      ];
    const size = 32;
    const middles: number[][] = [];
    let background = 0;
    for (const [lat, lon] of points) {
      const textures = {} as Record<MapName, import("three").Texture>;
      for (const name of Object.keys(maps) as MapName[]) {
        const map = maps[name];
        if (typeof map === "string") {
          textures[name] = (await assets.createEarthLoader().load(map))[name];
          continue;
        }
        textures[name] = new THREE.DataTexture(
          new Uint8Array([...map, 255]),
          1,
          1,
        );
        if (name === "land" || name === "ocean")
          textures[name].colorSpace = THREE.SRGBColorSpace;
        textures[name].needsUpdate = true;
      }
      const renderer = new THREE.WebGLRenderer();
      renderer.setSize(size, size);
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0xff00ff);
      scene.add(createEarth(textures, 1));
      const camera = new THREE.OrthographicCamera(
        ...([-extent, extent, extent, -extent, 1, 30] as const),
      );
      camera.position
        .copy(
          latLonToVector(
            THREE.MathUtils.degToRad(lat),
            THREE.MathUtils.degToRad(lon),
          ),
        )
        .multiplyScalar(20);
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
      const gl = renderer.getContext();
      const pixels = new Uint8Array(size * size * 4);
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      const middle = (size * (size / 2) + size / 2) * 4;
      middles.push([...pixels.slice(middle, middle + 3)]);
      for (let i = 0; i < pixels.length; i += 4)
        if (pixels[i] > 250 && pixels[i + 1] < 5 && pixels[i + 2] > 250)
          background++;
      renderer.dispose();
      renderer.forceContextLoss();
    }
    return {
      middles,
      background,
      lake: new THREE.Color(LAKE_COLOR)
        .toArray()
        .map((_, i) => (LAKE_COLOR >> (16 - 8 * i)) & 255) as Rgb,
    };
  }, drawing);
}

/** Mixes two sRGB colours in linear light, like the shader. The share belongs to b. */
function mix(a: Rgb, b: Rgb, share: number): Rgb {
  const toLinear = (value: number) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const toSrgb = (c: number) =>
    255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
  return a.map((value, i) =>
    toSrgb(toLinear(value) * (1 - share) + toLinear(b[i]) * share),
  ) as Rgb;
}
/** Returns the largest difference of the channels. */
const difference = (a: readonly number[], b: readonly number[]) =>
  Math.max(...a.map((value, i) => Math.abs(value - b[i])));

test("KAN-37 AC1: the red channel of the surface mixes land and ocean", async ({
  page,
}) => {
  await openEmptyPage(page);
  for (const [surface, share] of [
    [[255, 0, 0], 1],
    [[0, 0, 0], 0],
    [[128, 0, 0], 128 / 255],
    // Green and blue are the shore distance and the depth: they must not matter.
    [[128, 255, 255], 128 / 255],
    [[0, 255, 255], 0],
  ] as [Rgb, number][]) {
    const maps = { land, ocean, surface, lakes: [0, 0, 0] as Rgb };
    const { middles } = await draw(page, { maps, points: [places.start] });
    expect(
      difference(middles[0], mix(ocean, land, share)),
      `surface ${surface}: ${middles[0]}`,
    ).toBeLessThanOrEqual(2);
  }
});

test("KAN-37 AC2: the lake cover of 116/255 at the Balaton is kept", async ({
  page,
}) => {
  await openEmptyPage(page);
  await page.route("**/4k/lakes.png", (route) =>
    route.fulfill({ path: join(masks, "lakes-4k.png") }),
  );
  // The value that the game's own loader decodes from the real 4K mask.
  const mask = await page.evaluate(async () => {
    const path = "/src/earth/assets.ts";
    const { createEarthLoader } = (await import(
      path
    )) as typeof import("../src/earth/assets.ts");
    const { lakes, surface } = await createEarthLoader().load("4k");
    const bitmap = lakes.image as ImageBitmap;
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    // The first row of a loaded map is the south.
    const x = Math.floor(((17.72 + 180) / 360) * bitmap.width);
    const y = Math.floor(((46.84 + 90) / 180) * bitmap.height);
    return {
      width: bitmap.width,
      cover: context.getImageData(x, y, 1, 1).data[0],
      colorSpaces: [lakes.colorSpace, surface.colorSpace],
    };
  });
  expect(mask).toEqual({ width: 4096, cover: 116, colorSpaces: ["", ""] });

  // The shader keeps the partial cover: no threshold, no colour conversion.
  const colors: number[][] = [];
  for (const cover of [0, 116, 255]) {
    const lakes: Rgb = [cover, cover, cover];
    const maps = { land, ocean, surface: [255, 0, 0] as Rgb, lakes };
    const { middles, lake } = await draw(page, {
      maps,
      points: [places.start],
    });
    expect(
      difference(middles[0], mix(land, lake, cover / 255)),
      `cover ${cover}: ${middles[0]}`,
    ).toBeLessThanOrEqual(2);
    colors.push(middles[0]);
  }
  expect(difference(colors[1], colors[0])).toBeGreaterThan(10);
  expect(difference(colors[1], colors[2])).toBeGreaterThan(10);
});

test("KAN-37 AC3: the real 4K mask puts the three lakes in their places", async ({
  page,
}) => {
  await openEmptyPage(page);
  await page.route("**/4k/lakes.png", (route) =>
    route.fulfill({ path: join(masks, "lakes-4k.png") }),
  );
  const { middles, lake } = await draw(page, {
    maps: { land, ocean, surface: [255, 0, 0], lakes: "4k" },
    points: [
      ...[places.balaton, places.victoria, places.superior],
      ...[places.balatonLand, places.victoriaLand, places.superiorLand],
    ],
  });
  for (const [i, color] of middles.entries()) {
    const [expected, other] = i < 3 ? [lake, land] : [land, lake];
    expect(difference(color, expected), `point ${i}: ${color}`).toBeLessThan(
      difference(color, other) / 2,
    );
  }
});

for (const level of Object.keys(sizes) as Level[])
  test(`KAN-37 AC3: the lakes stand out on the first frame of the real ${level} maps`, async ({
    page,
  }, testInfo) => {
    test.skip(!existsSync(realPackage), "The Earth package is not installed.");
    await openEmptyPage(page);
    await page.route(/\/earth\/v[^/]+\/(1k|2k|4k)\//, (route) => {
      const [, path] = route
        .request()
        .url()
        .split(/\/earth\/v[^/]+\//);
      return route.fulfill({ path: join(realPackage, path) });
    });
    const maps = { land: level, ocean: level, surface: level, lakes: level };
    const names = ["victoria", "superior"] as (
      "balaton" | "victoria" | "superior"
    )[];
    // At 1K the Balaton is only two pale pixels.
    if (level !== "1k") names.push("balaton");
    const { middles, lake } = await draw(page, {
      maps,
      points: names.flatMap((name) => [places[name], places[`${name}Land`]]),
    });
    await testInfo.attach("colors", {
      body: JSON.stringify({ names, middles, lake }),
    });
    for (const [i, name] of names.entries()) {
      const [water, shore] = [middles[2 * i], middles[2 * i + 1]];
      // Bluer than the shore, and clearly different from it.
      const blue = ([r, , b]: number[]) => b - r;
      expect(
        blue(water) - blue(shore),
        `${name}: ${water} | ${shore}`,
      ).toBeGreaterThan(40);
    }
  });

test("KAN-37 AC4: Budapest and the start are land, the Pacific is ocean", async ({
  page,
}) => {
  await openEmptyPage(page);
  await page.route("**/1k/surface.png", (route) =>
    route.fulfill({ path: join(masks, "surface-1k.png") }),
  );
  const { middles } = await draw(page, {
    maps: { land, ocean, surface: "1k", lakes: [0, 0, 0] },
    points: [places.budapest, places.start, places.pacific],
  });
  for (const [i, expected] of [land, land, ocean].entries())
    expect(
      difference(middles[i], expected),
      `point ${i}: ${middles[i]}`,
    ).toBeLessThanOrEqual(2);
});

test("KAN-37 AC4: there is no gap or step at the date line", async ({
  page,
}) => {
  await openEmptyPage(page);
  const maps = {
    land,
    ocean,
    surface: [255, 0, 0] as Rgb,
    lakes: [0, 0, 0] as Rgb,
  };
  // Both sides of 180° from pole to pole; the background would shine through a gap.
  const points: Drawing["points"] = [];
  for (let lat = -90; lat <= 90; lat += 15) points.push([lat, 180]);
  const { background } = await draw(page, { maps, points, extent: 0.5 });
  expect(background).toBe(0);

  // A coarse land map that is continuous around the Earth and steep at the date line.
  const row = await page.evaluate(async () => {
    const paths = ["/@id/three", "/src/earth/createEarth.ts"];
    const [THREE, { createEarth }] = (await Promise.all(
      paths.map((path) => import(path)),
    )) as [
      typeof import("three"),
      typeof import("../src/earth/createEarth.ts"),
    ];
    const columns = 16;
    /** Creates a map with one row. Input: the grey value of a column. */
    const map = (value: (column: number) => number) => {
      const data = new Uint8Array(columns * 4).fill(255);
      for (let x = 0; x < columns; x++) data.fill(value(x), x * 4, x * 4 + 3);
      const texture = new THREE.DataTexture(data, columns, 1);
      texture.magFilter = texture.minFilter = THREE.LinearFilter;
      texture.needsUpdate = true;
      return texture;
    };
    const wave = map(
      (x) => 128 + 100 * Math.sin(((x + 0.5) / columns) * 2 * Math.PI),
    );
    const size = 256;
    const renderer = new THREE.WebGLRenderer();
    renderer.setSize(size, size);
    const scene = new THREE.Scene();
    scene.add(
      createEarth(
        {
          land: wave,
          ocean: wave,
          surface: map(() => 255),
          lakes: map(() => 0),
        },
        1,
      ),
    );
    const camera = new THREE.OrthographicCamera(-5, 5, 5, -5, 1, 30);
    // The date line is at -X and in the middle of the picture.
    camera.position.set(-20, 0, 0);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    const gl = renderer.getContext();
    const pixels = new Uint8Array(size * 4);
    gl.readPixels(0, size / 2, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return Array.from({ length: size }, (_, x) => pixels[x * 4]);
  });
  const steps = row.slice(1).map((value, x) => Math.abs(value - row[x]));
  const seam = steps.splice(row.length / 2 - 4, 8);
  expect(Math.max(...row) - Math.min(...row)).toBeGreaterThan(50);
  expect(Math.max(...seam)).toBeLessThanOrEqual(Math.max(...steps) + 1);
});

test.describe("the build without the Earth package", () => {
  let dist = "";
  test.beforeAll(() => {
    dist = mkdtempSync(join(tmpdir(), "earth-picture-"));
    const env: NodeJS.ProcessEnv = { ...process.env };
    // Playwright may set it, and it would turn on the development code.
    delete env.NODE_ENV;
    execFileSync(
      process.execPath,
      [
        ...[join(root, "node_modules/vite/bin/vite.js"), "build"],
        ...["--outDir", dist, "--emptyOutDir"],
        // Every worker builds for itself, and Vite allows one build per project.
        "--bypass-lock",
      ],
      { cwd: root, env: { ...env, VITE_EARTH_ASSET_SOURCE: "local" } },
    );
  });
  test.afterAll(() => rmSync(dist, { recursive: true, force: true }));

  test("KAN-37 AC6: it flies with earth.png, and a failure can be retried", async ({
    page,
    baseURL,
  }) => {
    const requests: string[] = [];
    let fail = true;
    await openEmptyPage(page);
    const picture = await magentaPicture(page);
    // The built files take the place of the test server.
    await page.route(`${baseURL}/**`, (route) => {
      const { pathname } = new URL(route.request().url());
      requests.push(pathname);
      if (pathname === "/earth.png")
        return route.fulfill(fail ? { status: 500 } : picture);
      const file = join(dist, pathname === "/" ? "index.html" : pathname);
      return existsSync(file)
        ? route.fulfill({ path: file })
        : route.fulfill({ status: 404 });
    });
    await page.goto("/");
    await page.getByRole("radio", { name: /– 1K/ }).check();
    await page.getByRole("button", { name: "Start flight" }).click();
    await expect(page.locator("#loading").getByRole("status")).toHaveText(
      "Loading failed Could not load earth.png (HTTP 500).",
    );
    fail = false;
    await page.getByRole("button", { name: "Retry" }).click();
    await expect(page.locator("#speed")).toBeVisible();
    await expect(page.locator("#loading")).toBeHidden();
    // Without the package there is no city list (KAN-56 AC9).
    await expect(page.locator("#destination-open")).toBeHidden();
    await expect(page.locator("#guide")).toBeHidden();
    // No names of cities either (KAN-57 AC9).
    await expect(page.locator("#city-names > *")).toHaveCount(0);
    await expect(page.locator("#city-names-toggle")).toBeHidden();
    // No rivers either (KAN-50).
    await expect(page.locator("#rivers-toggle")).toBeHidden();
    expect(requests.join()).not.toContain("rivers");
    // No city lights either, but the time of the day can be changed (KAN-55).
    await page.getByRole("button", { name: "Time of day" }).click();
    await expect(page.locator("#day-night")).toBeVisible();
    await expect(page.locator("#city-lights-toggle")).toBeHidden();
    await page.getByRole("button", { name: "Time of day" }).click();
    // The camera is tilted here too: space shows in the upper corner (KAN-56 AC10).
    const image = (await page.screenshot()).toString("base64");
    const corner = await page.evaluate(async (data) => {
      const shot = new Image();
      shot.src = `data:image/png;base64,${data}`;
      await shot.decode();
      const context = document.createElement("canvas").getContext("2d")!;
      context.drawImage(shot, 0, 0);
      return [...context.getImageData(1, 1, 1, 1).data.slice(0, 3)];
    }, image);
    expect(corner).toEqual([7, 30, 49]);
    // The globe shows the picture.
    expect(await magentaShare(page)).toBeGreaterThan(0.3);
    expect(requests.filter((path) => path === "/earth.png")).toHaveLength(2);
    expect(requests.filter((path) => path.startsWith("/earth/"))).toEqual([]);
  });

  test("KAN-37 AC7: it does not contain the test masks", () => {
    const names = readdirSync(masks).filter((name) => name.endsWith(".png"));
    expect(names).toHaveLength(2);
    const built = readdirSync(dist, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => readFileSync(join(entry.parentPath, entry.name)));
    for (const name of names) {
      const mask = readFileSync(join(masks, name));
      expect(
        built.some((file) => file.equals(mask)),
        name,
      ).toBe(false);
    }
  });
});
