// The picture of the rivers (KAN-50): unbroken from every distance, hidden behind the ground,
// and as wide as their data and the view tell. The tests need no game: they draw the layer on
// an empty page. See docs/rivers.md.
import { existsSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { MathUtils, Vector3 } from "three";
import { CAMERA_TILT, FLIGHT_ALTITUDE, RADIUS } from "../src/scale.ts";

const [WIDTH, HEIGHT] = [640, 480];
const FIELD_OF_VIEW = 42;
const COLUMNS = 513;
const sample = JSON.parse(
  readFileSync(
    new URL("../tests/fixtures/danube.geojson", import.meta.url),
    "utf8",
  ),
);
/** The developer's copy of the heights; CI does not have it. */
const realTerrain = new URL(
  "../local-assets/earth-v1.3.0/terrain.bin",
  import.meta.url,
);

type Point = [x: number, y: number, z: number];
interface Drawing {
  /** The content of terrain.bin as base64. */
  terrain: string;
  /** The rivers as GeoJSON. */
  rivers: unknown;
  shots: { camera: Point; target: Point; up: Point }[];
  /** The part of the rivers whose middle must be visible: a place and an angle in radians. */
  watch?: { place: Point; angle: number };
}

const place = (lat: number, lon: number) => {
  const [a, b] = [MathUtils.degToRad(lat), MathUtils.degToRad(lon)];
  return new Vector3(
    Math.cos(a) * Math.cos(b),
    Math.sin(a),
    -Math.cos(a) * Math.sin(b),
  );
};
/** Creates a terrain. Input: the sample of each row and column. */
function terrain(sampleAt: (row: number, column: number) => number) {
  const samples = Uint16Array.from({ length: COLUMNS * 257 }, (_, i) =>
    sampleAt(Math.floor(i / COLUMNS), i % COLUMNS),
  );
  return Buffer.from(samples.buffer).toString("base64");
}
const flat = terrain(() => 0);
/** Hills with slopes like those of the Alps. */
const hills = terrain(
  (row, column) =>
    16_000 + 9000 * Math.sin(column * 1.3) + 6000 * Math.cos(row * 1.7),
);
/** Creates a river along a meridian. */
const meridian = (width: number, lon = 0, name: string | null = null) => ({
  type: "Feature",
  properties: { id: `${lon} ${width}`, name, width },
  geometry: {
    type: "LineString",
    coordinates: [
      [lon, -5],
      [lon, 5],
    ],
  },
});
const collection = (...features: unknown[]) => ({
  ...{ type: "FeatureCollection", features },
});
/** Looks straight down. Input: the place and the distance from the smooth globe. */
const above = (lat: number, lon: number, distance: number) => ({
  camera: place(lat, lon)
    .multiplyScalar(RADIUS + distance)
    .toArray(),
  target: [0, 0, 0] as Point,
  up: [0, 1, 0] as Point,
});

/**
 * Draws a red globe with the rivers.
 * Returns for every shot how many of the watched points there are and how many of them do not
 * show the river, and the width of the river in the middle row of the picture, in pixels.
 */
async function draw(page: Page, drawing: Drawing) {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
  return page.evaluate(
    async ({ terrain, rivers, shots, watch, width, height, fov }) => {
      const paths = ["/@id/three", "/src/earth/rivers.ts"];
      const [THREE, { createRiverLayer, parseRivers }] = (await Promise.all(
        paths.map((path) => import(path)),
      )) as [typeof import("three"), typeof import("../src/earth/rivers.ts")];
      const terrainPath = "/src/earth/terrain.ts";
      const { createGlobeGeometry, raiseTerrain } = (await import(
        terrainPath
      )) as typeof import("../src/earth/terrain.ts");
      const bytes = Uint8Array.from(atob(terrain), (c) => c.charCodeAt(0));
      const geometry = createGlobeGeometry();
      const surface = raiseTerrain(geometry, new Uint16Array(bytes.buffer));

      const renderer = new THREE.WebGLRenderer({ antialias: true });
      renderer.setSize(width, height);
      const scene = new THREE.Scene();
      scene.add(
        new THREE.Mesh(
          geometry,
          new THREE.MeshBasicMaterial({ color: 0xff0000 }),
        ),
      );
      const layer = createRiverLayer(
        () => Promise.resolve(parseRivers(rivers)),
        surface,
      );
      scene.add(layer.group);
      await layer.setEnabled(true);

      // The points of the lines, and the middles between them.
      const watched: import("three").Vector3[] = [];
      if (watch) {
        const middle = new THREE.Vector3(...watch.place);
        for (const { points } of layer.lines)
          for (let i = 3; i < points.length; i += 3) {
            const point = new THREE.Vector3().fromArray(points, i);
            if (point.angleTo(middle) > watch.angle) continue;
            const before = new THREE.Vector3().fromArray(points, i - 3);
            watched.push(point, before.lerp(point, 0.5));
          }
      }
      const camera = new THREE.PerspectiveCamera(
        fov,
        width / height,
        0.05,
        100,
      );
      const gl = renderer.getContext();
      const pixels = new Uint8Array(width * height * 4);
      const results = shots.map((shot) => {
        camera.position.set(...shot.camera);
        camera.up.set(...shot.up);
        camera.lookAt(...shot.target);
        renderer.render(scene, camera);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        const blue = (x: number, y: number) => pixels[(y * width + x) * 4 + 2];
        let missing = 0;
        for (const point of watched) {
          const { x, y } = point.clone().project(camera);
          const column = Math.floor(((x + 1) / 2) * width);
          const row = Math.floor(((y + 1) / 2) * height);
          // The river has 181 blue and the ground 0; a thin line may share its pixel.
          if (blue(column, row) < 40) missing++;
        }
        let covered = 0;
        for (let x = 0; x < width; x++) covered += blue(x, height / 2) / 181;
        return { watched: watched.length, missing, covered };
      });
      renderer.dispose();
      renderer.forceContextLoss();
      return results;
    },
    { ...drawing, width: WIDTH, height: HEIGHT, fov: FIELD_OF_VIEW },
  );
}

for (const [name, heights] of [
  ["hills", () => hills],
  ["the real terrain", () => readFileSync(realTerrain).toString("base64")],
] as const)
  test(`AC1: the Danube at Budapest is unbroken from every distance on ${name}`, async ({
    page,
  }) => {
    test.skip(name !== "hills" && !existsSync(realTerrain), "no real package");
    const budapest = place(47.5, 19.05);
    const north = new Vector3(0, 1, 0)
      .addScaledVector(budapest, -budapest.y)
      .normalize();
    const target = budapest.clone().multiplyScalar(RADIUS + FLIGHT_ALTITUDE);
    // The tilted camera of the game moves away in small steps.
    const shots = Array.from({ length: 80 }, (_, i) => {
      const distance = 2 * 6 ** (i / 79);
      return {
        camera: target
          .clone()
          .addScaledVector(budapest, distance * Math.cos(CAMERA_TILT))
          .addScaledVector(north, -distance * Math.sin(CAMERA_TILT))
          .toArray(),
        target: target.toArray(),
        up: north.toArray(),
      };
    });
    const pictures = await draw(page, {
      ...{ terrain: heights(), rivers: sample, shots },
      watch: { place: budapest.toArray(), angle: MathUtils.degToRad(1) },
    });
    expect(pictures[0].watched).toBeGreaterThan(40);
    // One missing point in a single picture would be a flicker.
    expect(pictures.map(({ missing }) => missing)).toEqual(
      Array(shots.length).fill(0),
    );
  });

test("AC2: a river without a name is drawn like the Danube", async ({
  page,
}) => {
  const widths: number[] = [];
  for (const name of ["Danube", "Nile", null]) {
    const [{ covered }] = await draw(page, {
      ...{ terrain: flat, rivers: collection(meridian(1, 0, name)) },
      shots: [above(0, 0, 4)],
    });
    widths.push(covered);
  }
  expect(widths[0]).toBeGreaterThan(3);
  expect(widths[1]).toBe(widths[0]);
  expect(widths[2]).toBe(widths[0]);
});

test("AC3: the width follows the data and the view", async ({ page }) => {
  /** Returns the widths from near to far. Input: the width in the data. */
  const measure = async (width: number) =>
    (
      await draw(page, {
        ...{ terrain: flat, rivers: collection(meridian(width)) },
        shots: [2, 4, 40].map((distance) => above(0, 0, distance)),
      })
    ).map(({ covered }) => covered);
  const wide = await measure(2);
  const narrow = await measure(1);
  // Near: twice the data is twice the width, and half the distance too.
  expect(wide[1] / narrow[1]).toBeCloseTo(2, 0);
  expect(wide[0] / wide[1]).toBeCloseTo(2, 0);
  expect(narrow[1]).toBeGreaterThan(3);
  // Far: without the smallest width these would be 0.9 and 0.5 pixels.
  expect(wide[2]).toBeGreaterThan(2.5);
  expect(narrow[2]).toBeGreaterThan(1.5);
  expect(wide[2]).toBeGreaterThan(narrow[2] + 0.5);
});

test("AC7: the globe and the mountains hide a river", async ({ page }) => {
  const rivers = collection(meridian(2));
  // Low above the ground, looking to the east at the river.
  const low = {
    camera: place(0, -20).multiplyScalar(11.5).toArray(),
    target: place(0, 0).multiplyScalar(RADIUS).toArray(),
    up: place(0, 0).toArray(),
  };
  const shots = [low, above(0, 180, 4), above(0, 100, 20)];
  /** Returns the rows of river pixels as seen from the side. */
  const visible = async (heights: string) =>
    (
      await draw(page, {
        ...{ terrain: heights, rivers, shots },
        watch: { place: place(0, 0).toArray(), angle: 0.02 },
      })
    ).map(({ watched, missing }) => (watched - missing) / watched);
  expect(await visible(flat)).toEqual([1, 0, 0]);
  // A ridge 2.8 degrees in front of the river.
  const ridge = terrain((_, column) => (column === 252 ? 65_535 : 0));
  expect(await visible(ridge)).toEqual([0, 0, 0]);
});
