import { expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

test.use({ viewport: { width: 1280, height: 720 } });

type SmokeWindow = { __flightSmoke?: () => { frames: number } };
const frames = (page: Page) =>
  page.evaluate(
    () => (window as unknown as SmokeWindow).__flightSmoke?.().frames ?? 0,
  );
const ready = async (page: Page) => {
  await startGame(page);
  await expect.poll(() => frames(page)).toBeGreaterThan(1);
};
const dialAngle = (page: Page) =>
  page.locator("#compass-rose").evaluate((element) => {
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
  expect(box!.width / box!.height).toBeCloseTo(1, 2);
});

test("AC3: pontosan az N, E, S, W jelölések", async ({ page }) => {
  await ready(page);
  const labels = await page.locator("#compass text.cardinal").allTextContents();
  expect(labels.map((label) => label.trim()).sort()).toEqual([
    "E",
    "N",
    "S",
    "W",
  ]);
});

test("AC23: fokszámok 20°-onként, a saját irányszögüknél", async ({ page }) => {
  await ready(page);
  // A szög a számlap közepéből mérve.
  const degrees = await page
    .locator("#compass-rose text.degree")
    .evaluateAll((elements) =>
      elements.map((element) => {
        const text = element as SVGTextElement;
        const matrix = text.transform.baseVal.consolidate()!.matrix;
        const y = Number(text.getAttribute("y"));
        const angle = Math.atan2(matrix.c * y, -matrix.d * y);
        return {
          label: text.textContent,
          angle: Math.round((angle * 180) / Math.PI + 360) % 360,
        };
      }),
    );
  expect(degrees).toEqual(
    Array.from({ length: 18 }, (_, i) => ({
      label: String(i * 20),
      angle: i * 20,
    })),
  );
});

test("AC24: az N piros, a többi égtáj zöld, a fokszámok fehérek", async ({
  page,
}) => {
  await ready(page);
  const fill = (selector: string) =>
    page
      .locator(selector)
      .evaluateAll((elements) =>
        elements.map((element) => getComputedStyle(element).fill),
      );
  expect(await fill("#compass-north")).toEqual(["rgb(255, 77, 77)"]);
  expect(await page.locator("#compass-north").textContent()).toBe("N");
  expect(await fill("#compass .cardinal:not(#compass-north)")).toEqual(
    Array(3).fill("rgb(93, 240, 110)"),
  );
  expect(new Set(await fill("#compass .degree"))).toEqual(
    new Set(["rgb(255, 255, 255)"]),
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

test("AC6, AC19: D alatt a számlap és a repülő együtt forog, a tok áll", async ({
  page,
}) => {
  await ready(page);
  const tok = page.locator("#compass-case");
  const caseBox = await tok.boundingBox();
  const start = await dialAngle(page);
  expect(Number.isFinite(start)).toBe(true);
  await page.keyboard.down("d");
  // Jobbra forduláskor a CSS-szög csökken (óramutatóval ellentétes forgás).
  await expect.poll(() => dialAngle(page)).toBeLessThan(start - 5);
  const mid = await dialAngle(page);
  await expect.poll(() => dialAngle(page)).toBeLessThan(mid);
  expect(await tok.boundingBox()).toEqual(caseBox);
  await page.keyboard.up("d");
});

test("AC21: az iránytű mellett a renderelés folyamatos", async ({ page }) => {
  await ready(page);
  const before = await frames(page);
  await expect.poll(() => frames(page)).toBeGreaterThan(before + 10);
});

test("AC1, AC6: a számlap elforgatva is középen marad", async ({ page }) => {
  await ready(page);
  await page.keyboard.down("d");
  // Legalább 30°-os elfordulásig várunk, hogy a rossz forgáspont látszódjon.
  await expect
    .poll(async () => Math.abs(await dialAngle(page)))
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
      dial: center(document.querySelector("#compass-rose .tick-major")!),
    };
  });
  expect(Math.abs(centers.dial.x - centers.compass.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(centers.dial.y - centers.compass.y)).toBeLessThanOrEqual(1);
});

test("AC25: a tok képe betöltődik, és forgás közben áll", async ({ page }) => {
  const image = page.waitForResponse(/compass-case\.webp/);
  await ready(page);
  const response = await image;
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toContain("image/webp");
  const tok = page.locator("#compass-case");
  const before = await tok.boundingBox();
  const start = await dialAngle(page);
  await page.keyboard.down("d");
  await expect.poll(() => dialAngle(page)).toBeLessThan(start - 5);
  await page.keyboard.up("d");
  expect(await tok.boundingBox()).toEqual(before);
});

test("AC26: a középső repülő a számlappal együtt forog, az orra az N felé néz", async ({
  page,
}) => {
  const image = page.waitForResponse(/compass-plane\.webp/);
  await ready(page);
  const response = await image;
  expect(response.ok()).toBe(true);
  expect(response.headers()["content-type"]).toContain("image/webp");
  await expect(page.locator("[id^=compass-needle]")).toHaveCount(0);
  await page.keyboard.down("d");
  await expect
    .poll(async () => Math.abs(await dialAngle(page)))
    .toBeGreaterThan(30);
  await page.keyboard.up("d");
  // Képernyő-koordinátákban: a repülő orra és az N ugyanabban az irányban van.
  const result = await page.evaluate(() => {
    const pick = <T extends Element>(selector: string) =>
      document.querySelector<T>(selector)!;
    const origin = pick<SVGSVGElement>("#compass").getScreenCTM()!;
    const offset = (element: SVGGraphicsElement, x: number, y: number) => {
      const point = new DOMPoint(x, y).matrixTransform(element.getScreenCTM()!);
      return { x: point.x - origin.e, y: origin.f - point.y };
    };
    const angle = (point: { x: number; y: number }) =>
      Math.atan2(point.x, point.y);
    const plane = pick<SVGImageElement>("#compass-plane");
    const north = pick<SVGTextElement>("#compass-north");
    const box = plane.getBBox();
    const middle = box.x + box.width / 2;
    return {
      nose: angle(offset(plane, middle, box.y)),
      north: angle(offset(north, 0, Number(north.getAttribute("y")))),
      center: offset(plane, middle, box.y + box.height / 2),
    };
  });
  expect(Math.abs(result.nose - result.north)).toBeLessThan(0.01);
  expect(Math.abs(result.nose)).toBeGreaterThan(0.4);
  expect(Math.hypot(result.center.x, result.center.y)).toBeLessThanOrEqual(1);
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
    // A HUD csak az első képkockától látható (KAN-35).
    await startGame(page);
    await expect(page.locator("#compass")).toBeVisible();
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

test("AC28: a mellékégtájak a saját irányszögüknél állnak", async ({
  page,
}) => {
  await ready(page);
  const labels = await page
    .locator("#compass-rose text.intercardinal")
    .evaluateAll((elements) =>
      elements.map((element) => [
        element.textContent,
        element.getAttribute("transform"),
      ]),
    );
  expect(labels).toEqual([
    ["NE", "rotate(45)"],
    ["SE", "rotate(135)"],
    ["SW", "rotate(225)"],
    ["NW", "rotate(315)"],
  ]);
});
