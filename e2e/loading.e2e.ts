// The quality screen before the flight and the graphics probe behind it.
import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 800, height: 600 } });

type Probe = typeof import("../src/earth/graphicsProbe.ts");
interface TestWindow {
  /** Milliseconds between two frames; 0 stops the frames. */
  __pace: number;
  __flightSmoke?: () => { frames: number; resolution: string; bank: number };
}

const auto = (page: Page) => page.getByRole("radio", { name: /Automatic/ });
const level = (page: Page, name: "1K" | "2K" | "4K") =>
  page.getByRole("radio", { name: new RegExp(`– ${name}`) });
const startButton = (page: Page) =>
  page.getByRole("button", { name: "Start flight" });
const measuring = (page: Page) =>
  page.getByText("Measuring graphics performance…").filter({ visible: true });
const state = (page: Page) =>
  page.evaluate(
    () => (window as unknown as TestWindow).__flightSmoke?.() ?? null,
  );
const setPace = (page: Page, pace: number) =>
  page.evaluate((value) => {
    (window as unknown as TestWindow).__pace = value;
    sessionStorage.setItem("pace", String(value));
  }, pace);

/** Collects the requests for the pictures of the Earth. */
function earthRequests(page: Page) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (/^\/earth(\.png$|\/)/.test(pathname)) requests.push(pathname);
  });
  return requests;
}

/**
 * Opens the game with a clock that only the test moves, so the speed of the software
 * renderer does not matter.
 * Input: milliseconds between two frames (0: no frames) and MAX_TEXTURE_SIZE.
 */
async function openWithClock(page: Page, pace: number, maxTextureSize = 4096) {
  await page.clock.install({ time: 0 });
  await page.addInitScript(
    ([initialPace, textureSize]) => {
      const testWindow = window as unknown as TestWindow;
      testWindow.__pace = Number(sessionStorage.getItem("pace") ?? initialPace);
      window.requestAnimationFrame = (callback) =>
        testWindow.__pace
          ? window.setTimeout(
              () => callback(performance.now()),
              testWindow.__pace,
            )
          : 0;
      window.cancelAnimationFrame = (id) => window.clearTimeout(id);
      // The recommendation must not depend on the machine that runs the tests.
      for (const [name, value] of [
        ["hardwareConcurrency", 8],
        ["deviceMemory", 8],
        ["connection", undefined],
      ])
        Object.defineProperty(navigator, name as string, { get: () => value });
      const original = WebGL2RenderingContext.prototype.getParameter;
      WebGL2RenderingContext.prototype.getParameter = function (name) {
        return name === this.MAX_TEXTURE_SIZE
          ? textureSize
          : original.call(this, name);
      };
    },
    [pace, maxTextureSize],
  );
  await page.clock.pauseAt(1000);
  await page.goto("/");
}

/** Lets the probe reach its time limit. */
async function finishProbe(page: Page) {
  await expect(measuring(page)).toBeVisible();
  await page.clock.runFor(2100);
  await expect(measuring(page)).toBeHidden();
}

for (const [pace, expected] of [
  [16, "4K"],
  [30, "2K"],
  [50, "1K"],
] as const)
  test(`AC1, AC4: frames of ${pace} ms give ${expected} on the screen`, async ({
    page,
  }) => {
    await openWithClock(page, pace);
    await expect(auto(page)).toBeChecked();
    await expect(startButton(page)).toBeDisabled();
    await finishProbe(page);
    await expect(auto(page)).toBeChecked();
    await expect(auto(page)).toHaveAccessibleName(
      `Automatic – recommended: ${expected}`,
    );
    await expect(startButton(page)).toBeEnabled();
  });

test("AC3: nothing of the Earth is requested before the start", async ({
  page,
}) => {
  const requests = earthRequests(page);
  await openWithClock(page, 16);
  await finishProbe(page);
  expect(requests).toEqual([]);
  await startButton(page).click();
  await page.clock.resume();
  await expect.poll(() => requests).toEqual(["/earth.png"]);
  await expect.poll(async () => (await state(page))?.resolution).toBe("4k");
});

test("AC7: a limit of 2048 disables 4K and recommends 2K", async ({ page }) => {
  await openWithClock(page, 16, 2048);
  await expect(level(page, "4K")).toBeDisabled();
  await expect(level(page, "4K")).toHaveAccessibleName(/not supported/);
  await expect(level(page, "2K")).toBeEnabled();
  await finishProbe(page);
  await expect(auto(page)).toHaveAccessibleName("Automatic – recommended: 2K");
});

test("AC8: without 1K support an error replaces the screen", async ({
  page,
}) => {
  const requests = earthRequests(page);
  await openWithClock(page, 16, 1023);
  await expect(page.getByRole("alert")).toHaveText(
    "Az eszköz grafikája nem támogatja a játékhoz szükséges legkisebb (1K) felbontást.",
  );
  await page.clock.runFor(2100);
  await expect(startButton(page)).toBeHidden();
  await expect(measuring(page)).toBeHidden();
  expect(requests).toEqual([]);
});

test("AC9: without frames the time limit gives 2K and the game starts", async ({
  page,
}) => {
  await openWithClock(page, 0);
  await expect(measuring(page)).toBeVisible();
  await page.clock.runFor(1900);
  await expect(measuring(page)).toBeVisible();
  await finishProbe(page);
  await expect(auto(page)).toHaveAccessibleName("Automatic – recommended: 2K");
  for (const name of ["1K", "2K", "4K"] as const)
    await expect(level(page, name)).toBeEnabled();
  await setPace(page, 16);
  await startButton(page).click();
  await page.clock.resume();
  await expect
    .poll(async () => (await state(page))?.frames ?? 0)
    .toBeGreaterThan(1);
  expect((await state(page))?.resolution).toBe("2k");
});

test("AC10: the result of the probe does not change a manual choice", async ({
  page,
}) => {
  await openWithClock(page, 16);
  await expect(measuring(page)).toBeVisible();
  await level(page, "1K").check();
  await finishProbe(page);
  await expect(level(page, "1K")).toBeChecked();
  await expect(auto(page)).toHaveAccessibleName("Automatic – recommended: 4K");
});

test("AC10: starting during the probe keeps the manual choice", async ({
  page,
}) => {
  await openWithClock(page, 16);
  await expect(measuring(page)).toBeVisible();
  await level(page, "1K").check();
  await startButton(page).click();
  await page.clock.resume();
  await expect
    .poll(async () => (await state(page))?.frames ?? 0)
    .toBeGreaterThan(1);
  // Well after the time limit of the probe.
  await page.clock.runFor(2500);
  expect((await state(page))?.resolution).toBe("1k");
  await expect(startButton(page)).toBeHidden();
});

test("AC11: the keyboard is enough, and the flight waits for the start", async ({
  page,
}) => {
  await openWithClock(page, 16);
  await finishProbe(page);
  expect((await state(page))?.frames ?? 0).toBe(0);
  await page.keyboard.press("Tab");
  await expect(auto(page)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(level(page, "1K")).toBeChecked();
  // The checkbox is between the levels and the button.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(startButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await page.clock.resume();
  await expect(startButton(page)).toBeHidden();
  await expect
    .poll(async () => (await state(page))?.frames ?? 0)
    .toBeGreaterThan(1);
  await page.keyboard.down("a");
  await expect
    .poll(async () => (await state(page))?.bank ?? 0)
    .toBeGreaterThan(0.2);
  await page.keyboard.up("a");
});

test("AC12: a reload measures again", async ({ page }) => {
  await openWithClock(page, 50);
  await finishProbe(page);
  await expect(auto(page)).toHaveAccessibleName("Automatic – recommended: 1K");
  await setPace(page, 16);
  await page.reload();
  await finishProbe(page);
  await expect(auto(page)).toHaveAccessibleName("Automatic – recommended: 4K");
});

/** Opens an empty page that has the same origin as the game. */
async function openEmptyPage(page: Page) {
  await page.route("**/empty.html", (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
  );
  await page.goto("/empty.html");
}

test("AC1, AC2: the warm-up and the background are not in the samples", async ({
  page,
}) => {
  await openEmptyPage(page);
  const result = await page.evaluate(async () => {
    const paths = ["/src/earth/graphicsProbe.ts", "/@id/three"];
    const { measureFrameTimes } = (await import(paths[0])) as Probe;
    const THREE = (await import(paths[1])) as typeof import("three");
    let frame: FrameRequestCallback | undefined;
    window.requestAnimationFrame = (callback) => {
      frame = callback;
      return 1;
    };
    let visibility = "visible";
    Object.defineProperty(document, "visibilityState", {
      get: () => visibility,
    });
    Object.defineProperty(document, "hidden", {
      get: () => visibility === "hidden",
    });
    const show = (value: string) => {
      visibility = value;
      document.dispatchEvent(new Event("visibilitychange"));
    };
    let time = 1000;
    /** Draws a frame the given milliseconds after the previous one. */
    const draw = (interval: number) => {
      time += interval;
      const callback = frame;
      frame = undefined;
      callback?.(time);
    };
    const renderer = new THREE.WebGLRenderer();
    renderer.setSize(64, 64);
    let triangles = 0;
    const render = renderer.render.bind(renderer);
    renderer.render = (scene, camera) => {
      render(scene, camera);
      triangles = Math.max(triangles, renderer.info.render.triangles);
    };
    const done = measureFrameTimes(renderer, new AbortController().signal);
    draw(0);
    for (let i = 0; i < 5; i++) draw(300);
    for (let i = 0; i < 20; i++) draw(11);
    show("hidden");
    show("visible");
    draw(5000);
    draw(77);
    for (let i = 0; i < 45; i++) draw(12);
    return { samples: await done, triangles };
  });
  expect(result.triangles).toBeGreaterThan(100);
  expect(result.samples).toEqual([
    ...Array<number>(20).fill(11),
    ...Array<number>(40).fill(12),
  ]);
});

for (const ending of ["complete", "timeout", "abort", "error"] as const)
  test(`AC3: the probe frees its scene after ${ending}`, async ({ page }) => {
    await openEmptyPage(page);
    const result = await page.evaluate(async (how) => {
      const paths = ["/src/earth/graphicsProbe.ts", "/@id/three"];
      const { measureFrameTimes } = (await import(paths[0])) as Probe;
      const THREE = (await import(paths[1])) as typeof import("three");
      const renderer = new THREE.WebGLRenderer();
      renderer.setSize(64, 64);
      const loaded = performance.getEntriesByType("resource").length;
      const count = () => {
        const { geometries, textures } = renderer.info.memory;
        return { geometries, textures };
      };
      const before = count();
      let during = before;
      let frames = 0;
      const controller = new AbortController();
      const render = renderer.render.bind(renderer);
      renderer.render = (scene, camera) => {
        render(scene, camera);
        during = count();
        frames++;
        if (frames < 3) return;
        if (how === "abort") controller.abort(new Error("stopped"));
        if (how === "error") throw new Error("broken");
      };
      // The frames come quickly, or stop after the third one.
      let time = 0;
      window.requestAnimationFrame = (callback) =>
        how === "timeout" && frames >= 3
          ? 0
          : window.setTimeout(() => callback((time += 10)), 0);
      const start = performance.now();
      const outcome = await measureFrameTimes(renderer, controller.signal).then(
        (samples) => samples.length,
        (cause: Error) => cause.message,
      );
      return {
        ...{ before, during, after: count(), outcome },
        elapsed: performance.now() - start,
        requests: performance.getEntriesByType("resource").length - loaded,
      };
    }, ending);
    expect(result.requests).toBe(0);
    expect(result.during.geometries).toBeGreaterThan(result.before.geometries);
    expect(result.during.textures).toBeGreaterThan(result.before.textures);
    expect(result.after).toEqual(result.before);
    expect(result.outcome).toBe(
      { complete: 60, timeout: 0, abort: "stopped", error: "broken" }[ending],
    );
    if (ending === "timeout") expect(result.elapsed).toBeGreaterThan(1900);
    expect(result.elapsed).toBeLessThan(3000);
  });

test("AC6: the game passes VITE_EARTH_RESOLUTION to the recommendation", async ({
  page,
}) => {
  // Vite puts the variables at the top of every module that uses them.
  await page.route("**/src/main.ts*", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(
      "import.meta.env = {",
      'import.meta.env = {"VITE_EARTH_RESOLUTION": "1k", ',
    );
    await route.fulfill({ response, body });
  });
  await openWithClock(page, 16);
  await finishProbe(page);
  await expect(auto(page)).toHaveAccessibleName("Automatic – recommended: 1K");
  await expect(level(page, "4K")).toBeEnabled();
});

// KAN-33: data sizes, reasons of the disabled levels and the ways to start.
const size = (page: Page) => page.getByText(/^Data package size:/);
const sizes = { "1K": "0.63 MiB", "2K": "1.45 MiB", "4K": "4.10 MiB" } as const;
const levelNames = ["1K", "2K", "4K"] as const;
/** Lets the clock run and waits for the flight. Returns the level it started with. */
async function startedLevel(page: Page) {
  await page.clock.resume();
  await expect
    .poll(async () => (await state(page))?.frames ?? 0)
    .toBeGreaterThan(1);
  return (await state(page))?.resolution;
}

test("KAN-33 AC1: the status and the size wait for the measurement", async ({
  page,
}) => {
  await openWithClock(page, 16);
  await expect(measuring(page)).toBeVisible();
  await expect(size(page)).toHaveText(
    "Data package size: known after the measurement",
  );
  // Screen readers announce the changes of the size.
  await expect(size(page)).toHaveAttribute("aria-live", "polite");
  await expect(auto(page)).toBeChecked();
  await finishProbe(page);
  await expect(auto(page)).toBeChecked();
  await expect(auto(page)).toHaveAccessibleName("Automatic – recommended: 4K");
});

for (const [pace, recommended] of [
  [16, "4K"],
  [30, "2K"],
  [50, "1K"],
] as const)
  test(`KAN-33 AC2: the size follows the choice and the recommended ${recommended}`, async ({
    page,
  }) => {
    await openWithClock(page, pace);
    await finishProbe(page);
    await expect(size(page)).toHaveText(
      `Data package size: ${sizes[recommended]}`,
    );
    for (const name of levelNames) {
      await expect(level(page, name)).toHaveAccessibleName(
        new RegExp(`– ${name} · ${sizes[name]}$`),
      );
      await level(page, name).check();
      await expect(size(page)).toHaveText(`Data package size: ${sizes[name]}`);
    }
    await auto(page).check();
    await expect(size(page)).toHaveText(
      `Data package size: ${sizes[recommended]}`,
    );
  });

for (const [criterion, limit, disabled, enabled] of [
  ["AC3", 1024, { "2K": 2048, "4K": 4096 }, ["1K"]],
  ["AC9", 2048, { "4K": 4096 }, ["1K", "2K"]],
] as const)
  test(`KAN-33 ${criterion}: a limit of ${limit} disables levels with a reason`, async ({
    page,
  }) => {
    await openWithClock(page, 16, limit);
    for (const [name, needed] of Object.entries(disabled)) {
      const option = level(page, name as "2K" | "4K");
      await expect(option).toBeDisabled();
      const reason = `(not supported on this device: it needs ${needed}-pixel textures, the device limit is ${limit})`;
      await expect(page.getByText(reason)).toBeVisible();
      expect(await option.evaluate(labelText)).toContain(reason);
    }
    for (const name of enabled) {
      await expect(level(page, name)).toBeEnabled();
      await expect(level(page, name)).not.toHaveAccessibleName(/supported/);
    }
    await finishProbe(page);
    await expect(auto(page)).toHaveAccessibleName(
      `Automatic – recommended: ${enabled.at(-1)}`,
    );
  });

/** Returns the text of the label of an option, with single spaces. */
function labelText(input: Element) {
  const label = (input as HTMLInputElement).labels?.[0];
  return label?.textContent.replace(/\s+/g, " ") ?? "";
}

test("KAN-33 AC4: a supported level above the recommendation can be started", async ({
  page,
}) => {
  await openWithClock(page, 30);
  await finishProbe(page);
  await expect(auto(page)).toHaveAccessibleName("Automatic – recommended: 2K");
  await level(page, "4K").check();
  await expect(size(page)).toHaveText("Data package size: 4.10 MiB");
  await startButton(page).click();
  expect(await startedLevel(page)).toBe("4k");
});

test("KAN-33 AC5: a late result keeps the manual choice and its size", async ({
  page,
}) => {
  await openWithClock(page, 16);
  await expect(measuring(page)).toBeVisible();
  await level(page, "1K").check();
  await finishProbe(page);
  await expect(auto(page)).toHaveAccessibleName("Automatic – recommended: 4K");
  await expect(level(page, "1K")).toBeChecked();
  await expect(size(page)).toHaveText("Data package size: 0.63 MiB");
  await startButton(page).click();
  expect(await startedLevel(page)).toBe("1k");
});

test("KAN-33 AC6: the keyboard starts the game with the chosen level", async ({
  page,
}) => {
  await openWithClock(page, 16);
  await finishProbe(page);
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(level(page, "2K")).toBeChecked();
  await expect(size(page)).toHaveText("Data package size: 1.45 MiB");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(startButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await startedLevel(page)).toBe("2k");
});

test.describe("on a touchscreen", () => {
  test.use({ hasTouch: true });

  test("KAN-33 AC6: touching starts the game with the chosen level", async ({
    page,
  }) => {
    await openWithClock(page, 16);
    await level(page, "2K").tap();
    await expect(size(page)).toHaveText("Data package size: 1.45 MiB");
    await startButton(page).tap();
    expect(await startedLevel(page)).toBe("2k");
  });
});

test("KAN-33 AC7: choosing and showing sizes requests nothing of the Earth", async ({
  page,
}) => {
  const requests = earthRequests(page);
  await openWithClock(page, 16);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  await expect(size(page)).toBeVisible();
  for (const name of levelNames) await level(page, name).check();
  await finishProbe(page);
  for (const name of levelNames) await level(page, name).check();
  await auto(page).check();
  await expect(size(page)).toHaveText("Data package size: 4.10 MiB");
  await page.waitForLoadState("networkidle");
  expect(requests).toEqual([]);
  await startButton(page).click();
  await page.clock.resume();
  await expect.poll(() => requests).toEqual(["/earth.png"]);
});

// KAN-34: the saved mode, the starts without the quality screen and the way back.
const remember = (page: Page) =>
  page.getByRole("checkbox", { name: "Remember my choice" });
const changeButton = (page: Page) =>
  page.getByRole("button", { name: "Change quality" });
const option = (page: Page, mode: string) =>
  mode === "auto" ? auto(page) : level(page, mode.toUpperCase() as "1K");
/** Returns everything that the game stored. */
const stored = (page: Page) =>
  page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
/** Waits until the flight is ready, without moving the clock. Returns its level. */
const readyLevel = async (page: Page) => {
  await expect.poll(() => state(page)).not.toBeNull();
  return (await state(page))?.resolution;
};
/** Tells whether the quality screen was visible at any time since the page opened. */
const chooserSeen = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __chooserSeen?: boolean }).__chooserSeen,
  );

/**
 * Opens the game with a saved value. The clock stands, see openWithClock().
 * Input: the value or null, the pace of the frames and MAX_TEXTURE_SIZE.
 */
async function openSaved(
  page: Page,
  value: string | null,
  pace = 16,
  maxTextureSize = 4096,
) {
  await page.addInitScript(() => {
    new MutationObserver((records) => {
      for (const { target } of records)
        if (
          (target as Element).id === "quality" &&
          !(target as HTMLElement).hidden
        )
          Object.assign(window, { __chooserSeen: true });
    }).observe(document, { subtree: true, attributeFilter: ["hidden"] });
  });
  await openWithClock(page, pace, maxTextureSize);
  await expect(startButton(page)).toBeVisible();
  await page.evaluate((saved) => {
    if (saved !== null) localStorage.setItem("earth-quality", saved);
  }, value);
  // A test may hold back the picture of the Earth, so the page may never finish loading.
  await page.reload({ waitUntil: "commit" });
}

for (const mode of ["auto", "1k", "2k", "4k"])
  test(`KAN-34 AC1: starting with the checkbox saves ${mode}`, async ({
    page,
  }) => {
    await openWithClock(page, 16);
    await finishProbe(page);
    await expect(remember(page)).not.toBeChecked();
    await option(page, mode).check();
    await remember(page).check();
    expect(await stored(page)).toEqual({});
    await startButton(page).click();
    await readyLevel(page);
    expect(await stored(page)).toEqual({ "earth-quality": mode });
  });

test("KAN-34 AC1: starting without the checkbox saves nothing", async ({
  page,
}) => {
  await openWithClock(page, 16);
  await level(page, "2K").check();
  await expect(remember(page)).not.toBeChecked();
  await startButton(page).click();
  expect(await readyLevel(page)).toBe("2k");
  expect(await stored(page)).toEqual({});
});

for (const mode of ["1k", "2k", "4k"])
  test(`KAN-34 AC2: a saved ${mode} starts without the screen and the probe`, async ({
    page,
  }) => {
    // The recommendation would be 2K. The clock stands, so a probe could not end.
    await openSaved(page, mode, 30);
    expect(await readyLevel(page)).toBe(mode);
    await expect(measuring(page)).toBeHidden();
    expect(await chooserSeen(page)).toBeUndefined();
    expect(await startedLevel(page)).toBe(mode);
  });

test("KAN-34 AC2: a saved automatic mode measures at every start", async ({
  page,
}) => {
  const requests = earthRequests(page);
  await openSaved(page, "auto", 50);
  for (const [pace, expected] of [
    [50, "1k"],
    [16, "4k"],
    [0, "2k"],
  ] as const) {
    await setPace(page, pace);
    await page.reload();
    await expect(measuring(page)).toBeVisible();
    await expect(measuring(page)).toHaveRole("status");
    expect(requests).toEqual([]);
    await finishProbe(page);
    expect(await readyLevel(page)).toBe(expected);
    expect(await chooserSeen(page)).toBeUndefined();
    expect(requests.splice(0)).toEqual(["/earth.png"]);
  }
  expect(await stored(page)).toEqual({ "earth-quality": "auto" });
});

test("KAN-34 AC2: a lost WebGL context stops the automatic start", async ({
  page,
}) => {
  const requests = earthRequests(page);
  await openSaved(page, "auto");
  await expect(measuring(page)).toBeVisible();
  await page.locator("#app canvas").evaluate((canvas) => {
    const gl = (canvas as HTMLCanvasElement).getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  });
  await expect(page.getByRole("alert")).toBeVisible();
  await page.clock.runFor(2500);
  expect(await chooserSeen(page)).toBeUndefined();
  expect(requests).toEqual([]);
  expect(await state(page)).toBeNull();
});

test("KAN-34 AC3: a missing or wrong value brings back the screen", async ({
  page,
}) => {
  const requests = earthRequests(page);
  await openSaved(page, null);
  for (const value of [null, "8k", "4K", "", '{"mode":"4k"}']) {
    await page.evaluate((saved) => {
      if (saved !== null) localStorage.setItem("earth-quality", saved);
    }, value);
    await page.reload();
    await expect(startButton(page)).toBeVisible();
    await expect(auto(page)).toBeChecked();
    await expect(remember(page)).not.toBeChecked();
    await finishProbe(page);
    await expect(startButton(page)).toBeVisible();
  }
  expect(requests).toEqual([]);
});

test("KAN-34 AC3: a saved 4K that does not fit brings back the screen", async ({
  page,
}) => {
  const requests = earthRequests(page);
  await openSaved(page, "4k", 16, 2048);
  await expect(startButton(page)).toBeVisible();
  await expect(level(page, "4K")).toBeDisabled();
  await expect(auto(page)).toBeChecked();
  await expect(remember(page)).toBeChecked();
  await finishProbe(page);
  expect(requests).toEqual([]);
  await startButton(page).click();
  expect(await readyLevel(page)).toBe("2k");
  expect(await stored(page)).toEqual({ "earth-quality": "auto" });
});

for (const broken of ["access", "getItem", "setItem", "removeItem"])
  test(`KAN-34 AC4, AC5: the flight starts if ${broken} of the storage fails`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript((name) => {
      const fail = () => {
        throw new DOMException("denied", "SecurityError");
      };
      if (name === "access")
        Object.defineProperty(window, "localStorage", { get: fail });
      else Object.assign(Storage.prototype, { [name]: fail });
      // The test itself uses the session storage.
      const values = new Map<string, string>();
      Object.defineProperty(window, "sessionStorage", {
        value: { getItem: (key: string) => values.get(key) ?? null },
      });
    }, broken);
    await openWithClock(page, 16);
    for (const checked of [true, false]) {
      await level(page, "1K").check();
      await remember(page).setChecked(!checked);
      await remember(page).setChecked(checked);
      await startButton(page).click();
      expect(await readyLevel(page)).toBe("1k");
      await expect(page.getByRole("alert")).toBeHidden();
      // The way back does not need the storage.
      await changeButton(page).click();
      await expect(startButton(page)).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

test("KAN-34 AC5: the button in the flight changes the saved mode", async ({
  page,
}) => {
  await openSaved(page, "1k");
  expect(await startedLevel(page)).toBe("1k");
  await changeButton(page).click();
  await expect(startButton(page)).toBeVisible();
  await expect(changeButton(page)).toBeHidden();
  await expect(level(page, "1K")).toBeChecked();
  await expect(remember(page)).toBeChecked();
  expect(await stored(page)).toEqual({ "earth-quality": "1k" });
  await level(page, "2K").check();
  await startButton(page).click();
  expect(await readyLevel(page)).toBe("2k");
  expect(await stored(page)).toEqual({ "earth-quality": "2k" });
  await page.reload();
  expect(await readyLevel(page)).toBe("2k");
  expect(await chooserSeen(page)).toBeUndefined();
});

test("KAN-34 AC5: the button works during the measurement", async ({
  page,
}) => {
  const requests = earthRequests(page);
  await openSaved(page, "auto");
  await expect(measuring(page)).toBeVisible();
  await changeButton(page).click();
  await expect(startButton(page)).toBeVisible();
  await expect(auto(page)).toBeChecked();
  await expect(remember(page)).toBeChecked();
  await finishProbe(page);
  await expect(startButton(page)).toBeVisible();
  expect(requests).toEqual([]);
  // Without a decision the next start follows the saved mode again.
  await page.reload();
  await finishProbe(page);
  expect(await readyLevel(page)).toBe("4k");
  expect(await chooserSeen(page)).toBeUndefined();
});

test("KAN-34 AC5: the button works while the Earth is loading", async ({
  page,
}) => {
  let requested = false;
  // The answer never arrives.
  await page.route("**/earth.png", () => {
    requested = true;
  });
  await openSaved(page, "1k");
  await expect.poll(() => requested).toBe(true);
  await changeButton(page).click();
  await expect(startButton(page)).toBeVisible();
  await expect(level(page, "1K")).toBeChecked();
  await expect(page.getByRole("alert")).toBeHidden();
  expect(await state(page)).toBeNull();
});

test("KAN-34 AC6: clearing the checkbox removes the saved mode at once", async ({
  page,
}) => {
  await openSaved(page, "2k");
  await changeButton(page).click();
  await expect(remember(page)).toBeChecked();
  await remember(page).uncheck();
  expect(await stored(page)).toEqual({});
  await page.reload();
  await expect(startButton(page)).toBeVisible();
  await expect(remember(page)).not.toBeChecked();
});

test("KAN-34 AC6: starting without the checkbox removes a wrong value", async ({
  page,
}) => {
  await openSaved(page, "8k");
  await level(page, "1K").check();
  await expect(remember(page)).not.toBeChecked();
  await startButton(page).click();
  expect(await readyLevel(page)).toBe("1k");
  expect(await stored(page)).toEqual({});
});

test("KAN-34 AC8: the keyboard is enough to save and to change", async ({
  page,
}) => {
  await openWithClock(page, 16);
  await finishProbe(page);
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Tab");
  await expect(remember(page)).toBeFocused();
  await page.keyboard.press("Space");
  await page.keyboard.press("Tab");
  await expect(startButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await readyLevel(page)).toBe("1k");
  expect(await stored(page)).toEqual({ "earth-quality": "1k" });
  await page.keyboard.press("Tab");
  await expect(changeButton(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(startButton(page)).toBeVisible();
});

for (const [width, height] of [
  [320, 568],
  [1280, 720],
])
  test.describe(`on a touchscreen of ${width} × ${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true });

    test("KAN-34 AC8: touching is enough, and the button covers nothing", async ({
      page,
    }) => {
      await openWithClock(page, 16);
      await expect(changeButton(page)).toBeHidden();
      await level(page, "1K").tap();
      await remember(page).tap();
      await expect(remember(page)).toBeChecked();
      await startButton(page).tap();
      expect(await readyLevel(page)).toBe("1k");
      await expect(changeButton(page)).toBeInViewport({ ratio: 1 });
      const button = (await changeButton(page).boundingBox())!;
      for (const selector of ["#compass", "#speed"]) {
        const other = (await page.locator(selector).boundingBox())!;
        const apart =
          button.x + button.width <= other.x ||
          other.x + other.width <= button.x ||
          button.y + button.height <= other.y ||
          other.y + other.height <= button.y;
        expect(apart, selector).toBe(true);
      }
      await changeButton(page).tap();
      await expect(startButton(page)).toBeVisible();
      await expect(changeButton(page)).toBeHidden();
    });
  });
