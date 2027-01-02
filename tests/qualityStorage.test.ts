// Tests of the saved graphics mode in src/qualityStorage.ts. The storage of the browser
// is replaced, because Node.js does not have one.
import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";

/** Imported on demand, so that every test fails on its own while it is missing. */
const storage = () => import("../src/qualityStorage.ts");

/** Puts a storage in place of localStorage. Returns its content. */
function useStorage(content: Record<string, string> = {}) {
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => content[key] ?? null,
    setItem: (key: string, value: string) => {
      content[key] = value;
    },
    removeItem: (key: string) => {
      delete content[key];
    },
  });
  return content;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("KAN-34 AC1, AC6: a mode is saved, read and removed under one key", async () => {
  const { clearQualityMode, readQualityMode, saveQualityMode } =
    await storage();
  const content = useStorage({ other: "kept" });
  assert.equal(readQualityMode(), undefined);
  for (const mode of ["auto", "1k", "2k", "4k"] as const) {
    saveQualityMode(mode);
    assert.deepEqual(content, { other: "kept", "earth-quality": mode });
    assert.equal(readQualityMode(), mode);
  }
  clearQualityMode();
  assert.deepEqual(content, { other: "kept" });
});

test("KAN-34 AC3: a wrong saved value counts as missing", async () => {
  const { readQualityMode } = await storage();
  useStorage({ "earth-quality": "32k" });
  assert.equal(readQualityMode(), undefined);
});

test("KAN-34 AC4: the errors of the storage only give a warning", async () => {
  const { clearQualityMode, readQualityMode, saveQualityMode } =
    await storage();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const fail = () => {
    throw new Error("denied");
  };
  const calls = () => {
    assert.equal(readQualityMode(), undefined);
    saveQualityMode("auto");
    clearQualityMode();
  };
  vi.stubGlobal("localStorage", {
    getItem: fail,
    setItem: fail,
    removeItem: fail,
  });
  calls();
  assert.equal(warn.mock.calls.length, 3);
  // Some browsers already refuse the access to the storage itself.
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage")!;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get: fail,
  });
  try {
    calls();
  } finally {
    Object.defineProperty(globalThis, "localStorage", original);
  }
  assert.equal(warn.mock.calls.length, 6);
});
