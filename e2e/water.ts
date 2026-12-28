// Shared by the browser tests of the water: draws the globe on an empty page, and reads the
// state of the flying game.
import { expect, type Page } from "@playwright/test";

export type Rgb = [number, number, number];
const land: Rgb = [160, 120, 80];
export const ocean: Rgb = [20, 60, 160];
const none: Rgb = [0, 0, 0];
const full: Rgb = [255, 255, 255];
/** A map is one colour, or a level that the game's loader downloads. */
type Level = "1k" | "2k" | "4k";
export interface Cover {
  surface: Rgb | Level;
  lakes: Rgb | Level;
}
/** What covers the whole globe. */
const covers: Record<string, Cover> = {
  ocean: { surface: none, lakes: none },
  land: { surface: full, lakes: none },
  lake: { surface: full, lakes: full },
};

/** One picture. The camera looks at the place from the given direction. */
export interface Shot {
  at: [lat: number, lon: number];
  /** Seconds after the waves were set; the shots are in the order of time. */
  time: number;
  /** Degrees between the camera and straight up, towards the shadows. */
  tilt?: number;
}
export interface Scenery {
  cover: "ocean" | "land" | "lake" | Cover;
  /** The layers that have a pattern; the others are flat. Undefined: no textures. */
  layers?: ("a" | "b")[];
  /** Whether the noise of the foam has arrived; it has a pattern. */
  noise?: boolean;
  shots: Shot[];
  /** Half of the width of the picture in scene units. */
  extent?: number;
}

/** Opens an empty page that has the same origin as the game. */
export async function openEmptyPage(page: Page) {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
}

/** Draws the shots with one globe. Returns the colours of each, 32 × 32 pixels. */
export const draw = (page: Page, scenery: Scenery) =>
  page.evaluate(
    async ({ layers, noise, shots, extent = 0.3, maps }) => {
      const paths = [
        ...["/@id/three", "/src/earth/createEarth.ts", "/src/earth/ocean.ts"],
        ...["/src/flight.ts", "/src/shadows.ts", "/src/earth/assets.ts"],
      ];
      const [
        THREE,
        { createEarth },
        { createOcean },
        { latLonToVector },
        { calculateShadowOffset },
        { createEarthLoader },
      ] = (await Promise.all(paths.map((path) => import(path)))) as [
        typeof import("three"),
        typeof import("../src/earth/createEarth.ts"),
        typeof import("../src/earth/ocean.ts"),
        typeof import("../src/flight.ts"),
        typeof import("../src/shadows.ts"),
        typeof import("../src/earth/assets.ts"),
      ];
      const color = (value: readonly number[], srgb: boolean) => {
        const data = new Uint8Array([...value, 255]);
        const texture = new THREE.DataTexture(data, 1, 1);
        if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
        texture.needsUpdate = true;
        return texture;
      };
      /** One of the two masks: a colour, or the file of a level. */
      const mask = async (name: "surface" | "lakes") => {
        const value = maps[name];
        return typeof value === "string"
          ? (await createEarthLoader().load(value))[name]
          : color(value, false);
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
          surface: await mask("surface"),
          lakes: await mask("lakes"),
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
      // The red channel of the round hills is as good as a real noise.
      if (noise) water.setNoise(wave(true));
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
    {
      ...scenery,
      maps: {
        land,
        ocean,
        ...(typeof scenery.cover === "string"
          ? covers[scenery.cover]
          : scenery.cover),
      },
    },
  );
/** Returns the largest difference of two pictures, from 0 to 255. */
export const difference = (a: number[], b: number[]) =>
  a.reduce((most, value, i) => Math.max(most, Math.abs(value - b[i])), 0);
/** Returns the average of the red, green and blue of a picture. */
export const brightness = (picture: number[]) =>
  picture.reduce((sum, value, i) => sum + (i % 4 < 3 ? value : 0), 0) /
  ((picture.length / 4) * 3);

interface WaterState {
  frames: number;
  gameTime: number;
  bank: number;
  /** Seconds since the water moves; 0 if it is static. */
  waterTime: number;
  /** Seconds since the foam is visible; 0 without its noise. */
  foamTime: number;
}
export const state = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as { __flightSmoke?: () => WaterState }
      ).__flightSmoke?.() ?? null,
  );
/** Checks that the time goes on and that the A key turns the plane. */
export async function expectFlying(page: Page) {
  const before = (await state(page))!.gameTime;
  await page.keyboard.down("a");
  await expect.poll(async () => (await state(page))!.bank).toBeGreaterThan(0.2);
  await page.keyboard.up("a");
  expect((await state(page))!.gameTime).toBeGreaterThan(before);
  await expect(page.locator("#error")).toBeHidden();
}
