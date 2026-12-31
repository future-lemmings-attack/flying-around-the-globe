// Tests of the control scheme detection in src/controls/deviceDetection.ts, with the
// signals that real browsers report.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test, vi } from "vitest";

/** Imported on demand, so that every test fails on its own while it is missing. */
const detection = () => import("../src/controls/deviceDetection.ts");

const agents = {
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  ipad: "Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1",
  androidPhone:
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
  androidTablet:
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
  linux:
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  chromeOs:
    "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
  windows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0",
};
const phone = { userAgent: agents.androidPhone, platform: "Linux armv81" };
const windows = { userAgent: agents.windows, platform: "Win32" };
const mac = { userAgent: agents.mac, platform: "MacIntel" };
const linux = { userAgent: agents.linux, platform: "Linux x86_64" };
const chromeOs = { userAgent: agents.chromeOs, platform: "Linux x86_64" };

/** Only a finger is available. */
const touch = {
  maxTouchPoints: 5,
  finePointer: false,
  coarsePointer: true,
  hover: false,
  anyFinePointer: false,
};
/** A mouse or a touchpad is the main input. */
const mouse = {
  maxTouchPoints: 0,
  finePointer: true,
  coarsePointer: false,
  hover: true,
  anyFinePointer: true,
};
/** A laptop with a touchscreen. */
const hybrid = { ...mouse, maxTouchPoints: 10 };

test.each([
  ["iPhone", { ...touch, userAgent: agents.iphone, platform: "iPhone" }],
  ["Android phone", { ...touch, ...phone }],
  ["Android tablet", { ...touch, ...phone, userAgent: agents.androidTablet }],
  ["iPad", { ...touch, userAgent: agents.ipad, platform: "iPad" }],
  ["iPad that looks like a Mac", { ...touch, ...mac }],
  ["Android tablet in desktop mode", { ...touch, ...linux }],
])("AC1: %s starts with the joystick", async (_name, signals) => {
  const { detectControlScheme } = await detection();
  assert.equal(detectControlScheme(signals), "joystick");
});

test.each([
  ["Windows desktop", { ...mouse, ...windows }],
  ["Mac", { ...mouse, ...mac }],
  ["Linux desktop", { ...mouse, ...linux }],
  ["Windows laptop with a touchscreen", { ...hybrid, ...windows }],
  ["Linux laptop with a touchscreen", { ...hybrid, ...linux }],
  ["ChromeOS laptop with a touchscreen", { ...hybrid, ...chromeOs }],
  ["Windows laptop that reports only touch", { ...touch, ...windows }],
])("AC2: %s starts with the keyboard", async (_name, signals) => {
  const { detectControlScheme } = await detection();
  assert.equal(detectControlScheme(signals), "keyboard");
});

test.each([
  ["Android with a mouse", { ...hybrid, ...phone }, "keyboard"],
  ["phone that reports hover", { ...touch, ...phone, hover: true }, "joystick"],
  [
    "phone with a stylus but no hover",
    { ...touch, ...phone, finePointer: true, anyFinePointer: true },
    "joystick",
  ],
  [
    "mobile name without touch",
    { ...touch, ...phone, maxTouchPoints: 0 },
    "keyboard",
  ],
  [
    "Mac with one touch point",
    { ...touch, ...mac, maxTouchPoints: 1 },
    "keyboard",
  ],
  [
    "Linux with a fine pointer besides touch",
    { ...touch, ...linux, anyFinePointer: true },
    "keyboard",
  ],
  [
    "Linux with touch and hover",
    { ...touch, ...linux, hover: true },
    "keyboard",
  ],
  [
    "Linux without a coarse pointer",
    { ...touch, ...linux, coarsePointer: false },
    "keyboard",
  ],
  ["ChromeOS tablet", { ...touch, ...chromeOs }, "keyboard"],
  ["Windows tablet", { ...touch, ...windows }, "keyboard"],
  [
    "no signals at all",
    {
      userAgent: "",
      platform: "",
      maxTouchPoints: 0,
      finePointer: false,
      coarsePointer: false,
      hover: false,
      anyFinePointer: false,
    },
    "keyboard",
  ],
])("AC5: %s", async (_name, signals, expected) => {
  const { detectControlScheme } = await detection();
  assert.equal(detectControlScheme(signals), expected);
});

afterEach(() => vi.unstubAllGlobals());

test("readInputSignals reads the browser", async () => {
  const { readInputSignals } = await detection();
  vi.stubGlobal("navigator", { ...phone, maxTouchPoints: 5 });
  vi.stubGlobal("window", {
    matchMedia: (query: string) => ({ matches: query === "(pointer: coarse)" }),
  });
  assert.deepEqual(readInputSignals(), {
    ...phone,
    maxTouchPoints: 5,
    finePointer: false,
    coarsePointer: true,
    hover: false,
    anyFinePointer: false,
  });
});

test("AC7: the controls document covers the detection", () => {
  const read = (path: string) =>
    readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const text = read("docs/controls.md");
  for (const topic of [
    ...["src/controls/deviceDetection.ts", "detectControlScheme("],
    ...["maxTouchPoints", "userAgent", "pointer: fine", "pointer: coarse"],
    ...["hover: hover", "any-pointer: fine", "Windows", "ChromeOS", "iPad"],
    ...["controlScheme", "Firefox", "reload", "real touchscreen laptop"],
  ])
    assert.ok(text.includes(topic), topic);
  const prose = text.replace(/```[\s\S]*?```|`[^`]*`/g, "");
  assert.doesNotMatch(prose, /[áéíóöőúüű]/i);
  const module = "src/controls/deviceDetection.ts";
  for (const path of ["vitest.config.ts", "docs/architecture.md"])
    assert.ok(read(path).includes(module), path);
  assert.ok(read("README.md").includes("(docs/controls.md)"));
  assert.ok(
    read("docs/browser-tests.md").includes("e2e/device-detection.e2e.ts"),
  );
});
