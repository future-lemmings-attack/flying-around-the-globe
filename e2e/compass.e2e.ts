import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 1280, height: 720 } });

type SmokeWindow = { __flightSmoke?: () => { frames: number } };
const frames = (page: Page) =>
  page.evaluate(
    () => (window as unknown as SmokeWindow).__flightSmoke?.().frames ?? 0,
  );
const ready = async (page: Page) => {
  expect((await page.goto("/"))?.ok()).toBe(true);
  await expect.poll(() => frames(page)).toBeGreaterThan(1);
};
const needleAngle = (page: Page) =>
  page.locator("#compass-needle").evaluate((element) => {
    const match = /rotate\((-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)deg\)/.exec(
      (element as SVGElement).style.transform,
    );
    return match ? Number(match[1]) : Number.NaN;
  });
const expectCorner = async (page: Page) => {
  const box = await page.locator("#compass").boundingBox();
  const viewport = page.viewportSize();
  expect(box && viewport).toBeTruthy();
  const right = viewport!.width - (box!.x + box!.width);
  const bottom = viewport!.height - (box!.y + box!.height);
  const expected = 0.055 * Math.min(viewport!.width, viewport!.height);
  expect(Math.abs(right - expected)).toBeLessThanOrEqual(1);
  expect(Math.abs(bottom - expected)).toBeLessThanOrEqual(1);
};

test("AC1: az iránytű a jobb alsó sarokban látható", async ({ page }) => {
  await ready(page);
  await expect(page.locator("#compass")).toBeVisible();
  await expectCorner(page);
});

test("AC2: a szélessége az ablak rövidebb oldalának 18%-a", async ({
  page,
}) => {
  await ready(page);
  const box = await page.locator("#compass").boundingBox();
  expect(Math.abs(box!.width - 0.18 * 720)).toBeLessThanOrEqual(1);
  expect(box!.width / box!.height).toBeCloseTo(102.4 / 132, 2);
});

test("AC3: pontosan az N, E, S, W jelölések", async ({ page }) => {
  await ready(page);
  const labels = await page
    .locator("#compass text:not(.degree)")
    .allTextContents();
  expect(labels.map((label) => label.trim()).sort()).toEqual([
    "E",
    "N",
    "S",
    "W",
  ]);
});

test("AC23: fokszámok 30°-onként, a saját irányszögüknél", async ({ page }) => {
  await ready(page);
  // A szög a számlap közepéből mérve.
  const degrees = await page
    .locator("#compass-rose text.degree")
    .evaluateAll((elements) =>
      elements.map((element) => {
        const text = element as SVGTextElement;
        const x = Number(text.getAttribute("x"));
        const y = Number(text.getAttribute("y"));
        const angle = Math.atan2(x, -y);
        return {
          label: text.textContent,
          angle: Math.round((angle * 180) / Math.PI + 360) % 360,
        };
      }),
    );
  expect(degrees).toEqual(
    [30, 60, 120, 150, 210, 240, 300, 330].map((angle) => ({
      label: String(angle),
      angle,
    })),
  );
});

test("AC24: az N piros, a többi égtáj sötét", async ({ page }) => {
  await ready(page);
  const fill = (selector: string) =>
    page
      .locator(selector)
      .evaluateAll((elements) =>
        elements.map((element) => getComputedStyle(element).fill),
      );
  expect(await fill("#compass-north")).toEqual(["rgb(198, 40, 40)"]);
  expect(await page.locator("#compass-north").textContent()).toBe("N");
  expect(await fill("#compass text:not(.degree):not(#compass-north)")).toEqual(
    Array(3).fill("rgb(43, 36, 24)"),
  );
});

test("AC4: nem fogja el az egérműveleteket", async ({ page }) => {
  await ready(page);
  const result = await page.evaluate(() => {
    const compass = document.querySelector("#compass")!;
    const all = [compass, ...compass.querySelectorAll("*")];
    const rect = compass.getBoundingClientRect();
    const hit = document.elementFromPoint(
      rect.x + rect.width / 2,
      rect.y + rect.height / 2,
    );
    return {
      events: [...new Set(all.map((e) => getComputedStyle(e).pointerEvents))],
      hitInside: !!hit?.closest("#compass"),
      hitTag: hit?.tagName,
    };
  });
  expect(result.events).toEqual(["none"]);
  expect(result.hitInside).toBe(false);
  expect(result.hitTag).toBe("CANVAS");
});

test("AC5: átméretezés után is a sarokban marad", async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 800, height: 600 });
  await expectCorner(page);
  await page.setViewportSize({ width: 1600, height: 900 });
  await expectCorner(page);
});

test("AC6, AC19: D alatt a tű képkockánként forog, a számlap áll", async ({
  page,
}) => {
  await ready(page);
  const north = page.locator("#compass-north");
  const northBox = await north.boundingBox();
  const start = await needleAngle(page);
  expect(Number.isFinite(start)).toBe(true);
  await page.keyboard.down("d");
  // Jobbra forduláskor a CSS-szög nő (óramutató szerinti forgás).
  await expect.poll(() => needleAngle(page)).toBeGreaterThan(start + 5);
  expect(await north.boundingBox()).toEqual(northBox);
  const mid = await needleAngle(page);
  await expect.poll(() => needleAngle(page)).toBeGreaterThan(mid);
  expect(await north.boundingBox()).toEqual(northBox);
  await page.keyboard.up("d");
});

test("AC21: az iránytű mellett a renderelés folyamatos", async ({ page }) => {
  await ready(page);
  const before = await frames(page);
  await expect.poll(() => frames(page)).toBeGreaterThan(before + 10);
});

test("AC1, AC6: a tű elforgatva is a számlap közepén marad", async ({
  page,
}) => {
  await ready(page);
  await page.keyboard.down("d");
  // Legalább 30°-os elfordulásig várunk, hogy a rossz forgáspont látszódjon.
  await expect
    .poll(async () => Math.abs(await needleAngle(page)))
    .toBeGreaterThan(30);
  await page.keyboard.up("d");
  const centers = await page.evaluate(() => {
    const center = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    };
    // A viewBox (0,0) pontja a tok számlapjának közepe.
    const origin = document
      .querySelector<SVGSVGElement>("#compass")!
      .getScreenCTM()!;
    return {
      compass: { x: origin.e, y: origin.f },
      needle: center(document.querySelector("#compass-needle .pivot")!),
    };
  });
  expect(Math.abs(centers.needle.x - centers.compass.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(centers.needle.y - centers.compass.y)).toBeLessThanOrEqual(1);
});

test("AC25: a tok képe betöltődik, és forgás közben áll", async ({ page }) => {
  const image = page.waitForResponse(/compass-case\.webp/);
  await ready(page);
  const response = await image;
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toContain("image/webp");
  const tok = page.locator("#compass-case");
  const before = await tok.boundingBox();
  const start = await needleAngle(page);
  await page.keyboard.down("d");
  await expect.poll(() => needleAngle(page)).toBeGreaterThan(start + 5);
  await page.keyboard.up("d");
  expect(await tok.boundingBox()).toEqual(before);
});

test("AC26: csak a tű van, a piros fele 0°-nál az N felé mutat", async ({
  page,
}) => {
  await ready(page);
  await expect(page.locator("#compass-marker")).toHaveCount(0);
  const needle = await page
    .locator("#compass-needle #compass-needle-north")
    .evaluate((element) => {
      const { x, y, width, height } = (element as SVGGElement).getBBox();
      const fills = [...element.children].map((e) => getComputedStyle(e).fill);
      return { center: x + width / 2, top: y, bottom: y + height, fills };
    });
  // A tű saját koordinátáiban az N a negatív y irányban van.
  expect(needle.center).toBeCloseTo(0, 3);
  expect(needle.top).toBeLessThan(-15);
  expect(needle.bottom).toBeLessThanOrEqual(0);
  expect(needle.fills).toContain("rgb(198, 40, 40)");
});

test("AC27: böngészőnagyításkor a mérete és a helye nem változik", async ({
  browser,
  baseURL,
}) => {
  // A böngésző a nagyítást így valósítja meg: kevesebb CSS-képpont, nagyobb
  // devicePixelRatio. A fizikai méretnek (CSS px × arány) állandónak kell lennie.
  const physicalBox = async (zoom: number) => {
    const page = await browser.newPage({
      baseURL,
      viewport: { width: 1280 / zoom, height: 720 / zoom },
      deviceScaleFactor: zoom,
    });
    await page.goto("/");
    const box = (await page.locator("#compass").boundingBox())!;
    await page.close();
    return [box.x, box.y, box.width, box.height].map((value) => value * zoom);
  };
  const normal = await physicalBox(1);
  for (const zoom of [0.5, 2]) {
    const zoomed = await physicalBox(zoom);
    zoomed.forEach((value, i) =>
      expect(Math.abs(value - normal[i])).toBeLessThanOrEqual(2),
    );
  }
});
