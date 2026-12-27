import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 1280, height: 720 } });

interface SmokeState {
  controls: {
    accelerate: boolean;
    brake: boolean;
    left: boolean;
    right: boolean;
  };
  bank: number;
  frames: number;
}

declare global {
  interface Window {
    __flightSmoke?: () => SmokeState;
  }
}

test("renders with SwiftShader and responds to flight controls without browser errors", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));

  const response = await page.goto("/");
  expect(response?.ok()).toBe(true);
  const canvas = page.locator("#app canvas");
  await expect(canvas).toBeVisible();
  const state = () => page.evaluate(() => window.__flightSmoke?.());
  await expect
    .poll(async () => (await state())?.frames ?? 0)
    .toBeGreaterThan(1);

  const graphics = await canvas.evaluate((element) => {
    const gl = (element as HTMLCanvasElement).getContext("webgl2");
    const debug = gl?.getExtension("WEBGL_debug_renderer_info");
    return {
      available: !!gl && !gl.isContextLost(),
      renderer:
        gl && debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : "",
    };
  });
  expect(graphics.available).toBe(true);
  expect(graphics.renderer).toMatch(/swiftshader/i);

  expect((await state())?.bank).toBe(0);
  for (const [key, control] of [
    ["w", "accelerate"],
    ["s", "brake"],
  ] as const) {
    await page.keyboard.down(key);
    await expect
      .poll(async () => (await state())?.controls[control])
      .toBe(true);
    await page.keyboard.up(key);
    await expect
      .poll(async () => (await state())?.controls[control])
      .toBe(false);
  }

  await page.keyboard.down("a");
  await expect.poll(async () => (await state())?.controls.left).toBe(true);
  await expect
    .poll(async () => (await state())?.bank ?? 0)
    .toBeGreaterThan(0.2);
  await page.keyboard.up("a");
  await expect.poll(async () => (await state())?.controls.left).toBe(false);

  await page.keyboard.down("d");
  await expect.poll(async () => (await state())?.controls.right).toBe(true);
  await expect.poll(async () => (await state())?.bank ?? 0).toBeLessThan(-0.2);
  await page.keyboard.up("d");
  await expect.poll(async () => (await state())?.controls.right).toBe(false);

  expect(errors).toEqual([]);
});
