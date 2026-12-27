// Loads the smoke sample with the real browser decoder. The game does not use the
// loader yet, so the tests import the module on an empty page of the test server.
import { expect, test, type Page } from "@playwright/test";

const levels = ["1k", "2k", "4k"] as const;
type Loader = typeof import("../src/earth/assets.ts");

/** Opens an empty page that has the same origin as the game. */
async function openEmptyPage(page: Page) {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
}

for (const level of levels)
  test(`KAN-31 AC11: the ${level} sample loads from the test server`, async ({
    page,
    baseURL,
  }) => {
    await openEmptyPage(page);
    const requests: string[] = [];
    page.on("request", (request) => {
      if (/\/(1k|2k|4k)\/|\.bin|r2\.dev/.test(request.url()))
        requests.push(request.url());
    });
    const result = await page.evaluate(async (resolution) => {
      const path = "/src/earth/assets.ts";
      const { createEarthLoader } = (await import(path)) as Loader;
      const events: number[] = [];
      const layers = await createEarthLoader().load(resolution, {
        onProgress: ({ completed }) => events.push(completed),
      });
      const { land, ocean, surface, lakes, terrain } = layers;
      const sizes = [land, ocean, surface, lakes].map(({ image }) => {
        const bitmap = image as ImageBitmap;
        return bitmap instanceof ImageBitmap && bitmap.width > 0;
      });
      const samples = terrain.length;
      layers.dispose();
      return {
        events,
        sizes,
        samples,
        closed: (land.image as ImageBitmap).width,
      };
    }, level);
    expect(result).toEqual({
      events: [1, 2, 3, 4, 5],
      sizes: [true, true, true, true],
      samples: 513 * 257,
      closed: 0,
    });
    expect(requests.sort()).toEqual(
      ["lakes.png", "land.webp", "ocean.webp", "surface.png"]
        .map((name) => `${baseURL}/earth/v1.3.0/${level}/${name}`)
        .concat(`${baseURL}/earth/v1.3.0/terrain.bin`),
    );
  });

test("KAN-31 AC11: the top of a map is drawn at v = 1", async ({ page }) => {
  await openEmptyPage(page);
  // A picture with a red upper and a blue lower half replaces one of the maps.
  const picture = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 8;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#f00";
    context.fillRect(0, 0, 8, 4);
    context.fillStyle = "#00f";
    context.fillRect(0, 4, 8, 4);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.route("**/1k/land.webp", (route) =>
    route.fulfill({
      contentType: "image/png",
      body: Buffer.from(picture, "base64"),
    }),
  );
  const pixels = await page.evaluate(async () => {
    const paths = ["/src/earth/assets.ts", "/@id/three"];
    const { createEarthLoader } = (await import(paths[0])) as Loader;
    const THREE = (await import(paths[1])) as typeof import("three");
    const { land } = await createEarthLoader().load("1k");
    const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true });
    renderer.setSize(8, 8);
    const scene = new THREE.Scene();
    // On a plane v = 1 is the upper edge.
    scene.add(
      new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.MeshBasicMaterial({ map: land }),
      ),
    );
    renderer.render(scene, new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1));
    const gl = renderer.getContext();
    // WebGL counts the rows from the bottom.
    return [7, 0].map((row) => {
      const pixel = new Uint8Array(4);
      gl.readPixels(4, row, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return [...pixel];
    });
  });
  expect(pixels).toEqual([
    [255, 0, 0, 255],
    [0, 0, 255, 255],
  ]);
});
