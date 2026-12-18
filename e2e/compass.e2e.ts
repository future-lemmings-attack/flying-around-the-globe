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
const roseAngle = (page: Page) =>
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
  expect(Math.abs(right - 50)).toBeLessThanOrEqual(5);
  expect(Math.abs(bottom - 50)).toBeLessThanOrEqual(5);
};

test("AC1: az iránytű a jobb alsó sarokban, ~50 px-re látható", async ({
  page,
}) => {
  await ready(page);
  await expect(page.locator("#compass")).toBeVisible();
  await expectCorner(page);
});

test("AC2: legfeljebb ~100 × 100 px", async ({ page }) => {
  await ready(page);
  const box = await page.locator("#compass").boundingBox();
  expect(box!.width).toBeLessThanOrEqual(102);
  expect(box!.height).toBeLessThanOrEqual(102);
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
  // A szög a skála saját koordinátáiban mérve, így a forgástól független.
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
    [30, 60, 120, 150, 210, 240, 300, 330].map((angle) => ({
      label: String(angle),
      angle,
    })),
  );
});

test("AC24: az N piros, a többi égtáj fehér, a jelölő sárga", async ({
  page,
}) => {
  await ready(page);
  const fill = (selector: string) =>
    page
      .locator(selector)
      .evaluateAll((elements) =>
        elements.map((element) => getComputedStyle(element).fill),
      );
  expect(await fill("#compass-north")).toEqual(["rgb(255, 82, 82)"]);
  expect(await page.locator("#compass-north").textContent()).toBe("N");
  expect(await fill("#compass text:not(.degree):not(#compass-north)")).toEqual(
    Array(3).fill("rgb(255, 255, 255)"),
  );
  expect(await fill("#compass-marker")).toEqual(["rgb(255, 179, 71)"]);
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

test("AC6, AC19: D alatt a skála képkockánként forog, a jelölő áll", async ({
  page,
}) => {
  await ready(page);
  const marker = page.locator("#compass-marker");
  const markerBox = await marker.boundingBox();
  const start = await roseAngle(page);
  expect(Number.isFinite(start)).toBe(true);
  await page.keyboard.down("d");
  // Jobbra forduláskor a CSS-szög csökken (óramutatóval ellentétes forgás).
  await expect.poll(() => roseAngle(page)).toBeLessThan(start - 5);
  expect(await marker.boundingBox()).toEqual(markerBox);
  const mid = await roseAngle(page);
  await expect.poll(() => roseAngle(page)).toBeLessThan(mid);
  expect(await marker.boundingBox()).toEqual(markerBox);
  await page.keyboard.up("d");
});

test("AC21: az iránytű mellett a renderelés folyamatos", async ({ page }) => {
  await ready(page);
  const before = await frames(page);
  await expect.poll(() => frames(page)).toBeGreaterThan(before + 10);
});

test("AC1, AC6: a skála elforgatva is a #compass közepén marad", async ({
  page,
}) => {
  await ready(page);
  await page.keyboard.down("d");
  // Legalább 30°-os elfordulásig várunk, hogy a rossz forgáspont látszódjon.
  await expect
    .poll(async () => Math.abs(await roseAngle(page)))
    .toBeGreaterThan(30);
  await page.keyboard.up("d");
  const centers = await page.evaluate(() => {
    const center = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    };
    return {
      compass: center(document.querySelector("#compass")!),
      rose: center(document.querySelector("#compass-rose circle")!),
    };
  });
  expect(Math.abs(centers.rose.x - centers.compass.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(centers.rose.y - centers.compass.y)).toBeLessThanOrEqual(1);
});
