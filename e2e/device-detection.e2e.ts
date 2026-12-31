// The control scheme that the running game chooses on phones, tablets and laptops.
import { devices, expect, test, type Page } from "@playwright/test";
import { startGame } from "./startGame.ts";

interface DeviceState {
  controlScheme: string;
  resolution: string;
  frames: number;
  bank: number;
  controls: Record<string, boolean>;
  flip: number;
  maneuver: string | null;
  smoke: boolean;
}
const state = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as { __flightSmoke?: () => DeviceState }
      ).__flightSmoke?.() ?? null,
  );
const scheme = async (page: Page) => (await state(page))?.controlScheme;
/** Waits until the game draws, so the detection is certainly over. */
const flying = (page: Page) =>
  expect.poll(async () => (await state(page))?.frames ?? 0).toBeGreaterThan(1);

type Device = "phone" | "laptop";

/**
 * Makes the browser report the signals of a phone or of a laptop with a touchscreen.
 * Input: the page before it is opened, and the device until setDevice() changes it.
 */
async function emulate(page: Page, device: Device) {
  await page.addInitScript((initial) => {
    const signals = {
      phone: {
        userAgent: "Mozilla/5.0 (Linux; Android 10; K) Chrome/140.0.0.0 Mobile",
        platform: "Linux armv81",
        maxTouchPoints: 5,
        matching: [
          "(pointer: coarse)",
          "(any-pointer: coarse)",
          "(hover: none)",
        ],
      },
      laptop: {
        userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0",
        platform: "Win32",
        maxTouchPoints: 10,
        matching: [
          ...["(pointer: fine)", "(any-pointer: fine)", "(hover: hover)"],
          "(any-pointer: coarse)",
        ],
      },
    };
    const current = () =>
      signals[(sessionStorage.getItem("device") ?? initial) as Device];
    for (const name of ["userAgent", "platform", "maxTouchPoints"] as const)
      Object.defineProperty(navigator, name, { get: () => current()[name] });
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query) => {
      const list = original(query);
      if (/pointer|hover/.test(query))
        Object.defineProperty(list, "matches", {
          get: () => current().matching.includes(query),
        });
      return list;
    };
  }, device);
}
/** Changes the signals of an open page; they survive a reload. */
const setDevice = (page: Page, device: Device) =>
  page.evaluate((name) => {
    sessionStorage.setItem("device", name);
    window.dispatchEvent(new Event("resize"));
  }, device);

for (const name of ["iPhone 13", "Pixel 7", "iPad Pro 11"])
  test(`AC1: the game chooses the joystick on ${name}`, async ({
    browser,
    baseURL,
  }) => {
    // Playwright emulates the browser name, the touchscreen and the media queries.
    const { userAgent, viewport, isMobile, hasTouch } = devices[name];
    const page = await browser.newPage({
      ...{ baseURL, userAgent, viewport, isMobile, hasTouch },
    });
    await startGame(page);
    await flying(page);
    expect(await scheme(page)).toBe("joystick");
    await page.close();
  });

test.describe("on a laptop with a touchscreen", () => {
  test.use({ viewport: { width: 1280, height: 720 }, hasTouch: true });

  test("AC2, AC3: resizing and touching keep the keyboard", async ({
    page,
  }) => {
    await emulate(page, "laptop");
    await page.addInitScript(() => {
      window.addEventListener("touchstart", () => {
        document.documentElement.dataset.touched = "true";
      });
    });
    const touched = page.locator("html[data-touched]");
    await page.goto("/");
    // On the quality screen.
    await page.setViewportSize({ width: 390, height: 700 });
    await page.getByRole("radio", { name: /– 1K/ }).tap();
    await expect(touched).toHaveCount(1);
    await page.getByRole("button", { name: "Start flight" }).tap();
    await flying(page);
    expect(await scheme(page)).toBe("keyboard");
    // During the flight.
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.setViewportSize({ width: 390, height: 700 });
    await page.touchscreen.tap(195, 350);
    const { frames } = (await state(page))!;
    await expect
      .poll(async () => (await state(page))!.frames)
      .toBeGreaterThan(frames + 1);
    expect(await scheme(page)).toBe("keyboard");
  });

  test("KAN-45 AC6: every control of the quality screen works by touch", async ({
    page,
  }) => {
    await emulate(page, "laptop");
    await page.goto("/");
    const start = page.getByRole("button", { name: "Start flight" });
    await expect(start).toBeEnabled();
    // 1K is the last one, because it starts the fastest.
    for (const name of [/– 4K/, /– 2K/, /Automatic/, /– 1K/]) {
      const level = page.getByRole("radio", { name });
      if (await level.isDisabled()) continue;
      await level.tap();
      await expect(level).toBeChecked();
    }
    const remember = page.getByLabel("Remember my choice");
    await remember.tap();
    await expect(remember).toBeChecked();
    await remember.tap();
    await expect(remember).not.toBeChecked();
    await start.tap();
    await flying(page);
    expect((await state(page))!.resolution).toBe("1k");
    expect(await scheme(page)).toBe("keyboard");
    await expect(page.locator("#joystick")).toBeHidden();
    await expect(page.locator("#action-buttons")).toBeHidden();
  });

  test("KAN-46 AC2: resizing and touching show no touch controls", async ({
    page,
  }) => {
    await emulate(page, "laptop");
    await startGame(page);
    await flying(page);
    for (const [width, height] of [
      [390, 700],
      [1280, 720],
    ]) {
      await page.setViewportSize({ width, height });
      // The places of the joystick and of the three buttons on a phone.
      for (const [x, y] of [
        [75, height - 75],
        ...[45, 111, 177].map((up) => [width - 45, height - up]),
      ]) {
        await page.touchscreen.tap(x, y);
        await expect(page.locator("#joystick")).toBeHidden();
        await expect(page.locator("#action-buttons")).toBeHidden();
      }
      const { controls, flip, maneuver, smoke } = (await state(page))!;
      expect(Object.values(controls)).toEqual([false, false, false, false]);
      expect({ flip, maneuver, smoke }).toEqual({
        ...{ flip: 0, maneuver: null, smoke: false },
      });
      expect(await scheme(page)).toBe("keyboard");
    }
  });
});

test("AC3: signals that change after the start do not matter", async ({
  page,
}) => {
  await emulate(page, "laptop");
  await page.goto("/");
  await expect(page.getByRole("radio", { name: /– 1K/ })).toBeVisible();
  await setDevice(page, "phone");
  await page.getByRole("radio", { name: /– 1K/ }).check();
  await page.getByRole("button", { name: "Start flight" }).click();
  await flying(page);
  expect(await scheme(page)).toBe("keyboard");
  await setDevice(page, "laptop");
  await setDevice(page, "phone");
  expect(await scheme(page)).toBe("keyboard");
});

for (const [device, expected] of [
  ["phone", "joystick"],
  ["laptop", "keyboard"],
] as const)
  test(`AC4: every graphics mode starts with the ${expected} on a ${device}`, async ({
    page,
  }) => {
    // The other device comes first, so a remembered decision would be noticed.
    await emulate(page, device === "phone" ? "laptop" : "phone");
    await startGame(page);
    await flying(page);
    expect(await scheme(page)).not.toBe(expected);
    await setDevice(page, device);
    for (const [mode, level] of [
      [/Automatic/, /^[124]k$/],
      [/– 1K/, /^1k$/],
      [/– 2K/, /^2k$/],
      [/– 4K/, /^4k$/],
    ]) {
      await page.reload();
      await page.getByRole("radio", { name: mode }).check();
      await page.getByRole("button", { name: "Start flight" }).click();
      await expect.poll(() => scheme(page)).toBe(expected);
      expect((await state(page))?.resolution).toMatch(level);
    }
  });

test("AC6: the keyboard still turns the plane in joystick mode", async ({
  page,
}) => {
  await emulate(page, "phone");
  await startGame(page);
  await flying(page);
  expect(await scheme(page)).toBe("joystick");
  await page.keyboard.down("a");
  await expect
    .poll(async () => (await state(page))?.bank ?? 0)
    .toBeGreaterThan(0.2);
  await page.keyboard.up("a");
});

// KAN-33: the guide on the quality screen shows only the detected controls.
const keyboardGuide = (page: Page) =>
  page.getByRole("region", { name: "Keyboard controls" });
const touchGuide = (page: Page) =>
  page.getByRole("region", { name: "Touch controls" });

/** Checks that one guide is visible and that the player cannot choose the controls. */
async function expectOnlyGuide(page: Page, expected: "keyboard" | "touch") {
  const keyboard = expected === "keyboard";
  await expect(keyboardGuide(page)).toBeVisible({ visible: keyboard });
  await expect(touchGuide(page)).toBeVisible({ visible: !keyboard });
  await expect(page.getByText(/coming soon/i)).toHaveCount(0);
  await expect(page.getByRole("radio")).toHaveCount(4);
  await expect(page.locator("#quality select")).toHaveCount(0);
  // The only checkbox belongs to the saved graphics mode.
  await expect(page.locator("#quality [type=checkbox]")).toHaveCount(1);
  await expect(page.getByLabel("Remember my choice")).toBeVisible();
  await expect(page.locator("#quality button")).toHaveCount(1);
}

for (const [name, expected] of [
  ["iPhone 13", "touch"],
  ["iPad Pro 11", "touch"],
  ["Desktop Chrome", "keyboard"],
] as const)
  test(`KAN-33 AC8, AC10: ${name} shows only the ${expected} guide`, async ({
    browser,
    baseURL,
  }) => {
    const { userAgent, viewport, isMobile, hasTouch } = devices[name];
    const page = await browser.newPage({
      ...{ baseURL, userAgent, viewport, isMobile, hasTouch },
    });
    await page.goto("/");
    await expectOnlyGuide(page, expected);
    const guide = expected === "touch" ? touchGuide(page) : keyboardGuide(page);
    const topics =
      expected === "touch"
        ? ["joystick", "turn", "speed up", "aerobatics", "smoke"]
        : ["W", "S", "A", "D", "F", "E", "G", "turn", "aerobatics", "smoke"];
    for (const topic of topics) await expect(guide).toContainText(topic);
    await page.close();
  });

test.describe("the guide on a laptop with a touchscreen", () => {
  test.use({ viewport: { width: 1280, height: 720 }, hasTouch: true });

  test("KAN-33 AC8, AC10: touching and resizing keep the keyboard guide", async ({
    page,
  }) => {
    await emulate(page, "laptop");
    await page.goto("/");
    await expectOnlyGuide(page, "keyboard");
    await page.getByRole("radio", { name: /– 1K/ }).tap();
    await page.setViewportSize({ width: 390, height: 700 });
    await setDevice(page, "phone");
    await expectOnlyGuide(page, "keyboard");
  });
});

for (const device of ["phone", "laptop"] as const)
  test.describe(`on a small screen of a ${device}`, () => {
    test.use({ viewport: { width: 320, height: 568 } });

    test("KAN-33 AC11: the screen fits and the start button can be reached", async ({
      page,
    }) => {
      await emulate(page, device);
      // The reasons of the disabled levels are the longest texts.
      await page.addInitScript(() => {
        const original = WebGL2RenderingContext.prototype.getParameter;
        WebGL2RenderingContext.prototype.getParameter = function (name) {
          return name === this.MAX_TEXTURE_SIZE
            ? 1024
            : original.call(this, name);
        };
      });
      await page.goto("/");
      await expectOnlyGuide(page, device === "phone" ? "touch" : "keyboard");
      const overflow = await page
        .locator("#quality")
        .evaluate((form) => form.scrollWidth - form.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      const button = page.getByRole("button", { name: "Start flight" });
      await button.scrollIntoViewIfNeeded();
      await expect(button).toBeInViewport({ ratio: 1 });
    });
  });

for (const mode of ["auto", "1k", "2k", "4k"])
  test(`KAN-34 AC7: a saved ${mode} does not stop the detection`, async ({
    page,
  }) => {
    await emulate(page, "laptop");
    await page.goto("/");
    await page.evaluate((value) => {
      localStorage.setItem("earth-quality", value);
    }, mode);
    for (const [device, expected] of [
      ["phone", "joystick"],
      ["laptop", "keyboard"],
    ] as const) {
      await setDevice(page, device);
      await page.reload();
      // Nobody presses the start button.
      await expect.poll(() => scheme(page)).toBe(expected);
      expect(await page.evaluate(() => Object.entries(localStorage))).toEqual([
        ["earth-quality", mode],
      ]);
    }
  });

// KAN-46: the same device gets the same controls, whatever graphics mode is saved.
const windows = devices["Desktop Chrome"].userAgent;
const profiles = [
  { name: "phone", expected: "joystick", device: devices["Pixel 7"] },
  { name: "tablet", expected: "joystick", device: devices["iPad Pro 11"] },
  {
    name: "laptop",
    expected: "keyboard",
    device: {
      userAgent: devices["Desktop Safari"].userAgent,
      viewport: { width: 1280, height: 800 },
    },
    platform: "MacIntel",
  },
  {
    name: "touchscreen laptop",
    expected: "keyboard",
    device: {
      userAgent: windows,
      viewport: { width: 1366, height: 768 },
      hasTouch: true,
    },
    // The emulated touchscreen would hide the mouse, so emulate() sets all signals.
    signals: "laptop",
  },
  {
    name: "desktop",
    expected: "keyboard",
    device: { userAgent: windows, viewport: { width: 1920, height: 1080 } },
    platform: "Win32",
  },
] as const;

for (const profile of profiles)
  test(`KAN-46 AC1: every start on a ${profile.name} chooses the ${profile.expected}`, async ({
    browser,
    baseURL,
  }) => {
    // Five starts; the slow rendering of the CI needs more time.
    test.slow();
    const { userAgent, viewport } = profile.device;
    const context = await browser.newContext({
      ...{ baseURL, userAgent, viewport },
      isMobile: "isMobile" in profile.device && profile.device.isMobile,
      hasTouch: "hasTouch" in profile.device && profile.device.hasTouch,
    });
    const page = await context.newPage();
    if ("signals" in profile) await emulate(page, profile.signals);
    if ("platform" in profile)
      await page.addInitScript((value) => {
        Object.defineProperty(navigator, "platform", { get: () => value });
      }, profile.platform);
    // The first start: nothing is saved, the player chooses.
    await startGame(page);
    await flying(page);
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
    const chosen: Record<string, string | undefined> = {
      nothing: await scheme(page),
    };
    for (const mode of ["auto", "1k", "2k", "4k"]) {
      await page.evaluate((value) => {
        localStorage.setItem("earth-quality", value);
      }, mode);
      await page.reload();
      // Nobody presses the start button.
      await flying(page);
      await expect(page.locator("#quality")).toBeHidden();
      chosen[mode] = await scheme(page);
    }
    const { expected } = profile;
    expect(chosen).toEqual({
      ...{ nothing: expected, auto: expected },
      ...{ "1k": expected, "2k": expected, "4k": expected },
    });
    await context.close();
  });
