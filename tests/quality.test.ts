// Tests of the graphics recommendation rules in src/earth/quality.ts. The frame times
// are simulated, so no browser is needed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";

/** Imported on demand, so that every test fails on its own while it is missing. */
const quality = () => import("../src/earth/quality.ts");

/** A desktop without any limit; the optional signals are missing. */
const desktop = { maxTextureSize: 4096, shorterSide: 1080 };
/** The same frame time repeated. */
const steady = (count: number, time: number) =>
  Array.from({ length: count }, () => time);
const fast = steady(60, 16.7);

test("AC1: the recommendation uses the median and the 95th percentile", async () => {
  const { recommendResolution } = await quality();
  // The mean is 16.7 ms in the first case and 41 ms in the second one, but only
  // the median and the percentile may count. The order of the samples is mixed.
  const threeSpikes = [...steady(3, 500), ...steady(57, 16.7)];
  assert.equal(recommendResolution(threeSpikes, desktop), "4k");
  const fourSpikes = [...steady(4, 500), ...steady(56, 16.7)];
  assert.equal(recommendResolution(fourSpikes, desktop), "1k");
});

test("AC4: smooth, medium, slow and few samples", async () => {
  const { recommendResolution } = await quality();
  const cases: [string, number[], string][] = [
    ["smooth", fast, "4k"],
    ["at the smooth limits", [...steady(56, 20), ...steady(4, 34)], "4k"],
    ["median above 20 ms", steady(60, 20.1), "2k"],
    ["percentile above 34 ms", [...steady(56, 16.7), ...steady(4, 35)], "2k"],
    ["medium", steady(60, 30), "2k"],
    ["at the slow limit", steady(60, 40), "2k"],
    ["slow", steady(60, 50), "1k"],
    ["stuttering", [...steady(56, 16.7), ...steady(4, 100)], "1k"],
    ["half of the samples", steady(30, 16.7), "2k"],
    ["one sample is missing", steady(59, 16.7), "2k"],
    ["no samples", [], "2k"],
    ["five slow samples", steady(5, 300), "1k"],
    ["four slow samples", steady(4, 300), "2k"],
    ["a spike in 19 samples", [...steady(18, 16.7), 100], "2k"],
    ["two spikes in 20 samples", [...steady(18, 16.7), 100, 100], "1k"],
  ];
  for (const [name, samples, expected] of cases)
    assert.equal(recommendResolution(samples, desktop), expected, name);
});

test("AC4: 4K needs a window with a shorter side of 600 pixels", async () => {
  const { recommendResolution } = await quality();
  const at = (shorterSide: number) =>
    recommendResolution(fast, { ...desktop, shorterSide });
  assert.equal(at(599), "2k");
  assert.equal(at(600), "4k");
});

test("AC5: missing signals do not matter, weak ones limit to 2K", async () => {
  const { recommendResolution } = await quality();
  const missing = {
    cores: undefined,
    memory: undefined,
    saveData: undefined,
    effectiveType: undefined,
  };
  const strong = { cores: 8, memory: 8, saveData: false, effectiveType: "4g" };
  const borderline = { cores: 3, memory: 4 };
  for (const signals of [{}, missing, strong, borderline])
    assert.equal(recommendResolution(fast, { ...desktop, ...signals }), "4k");
  for (const signals of [
    { cores: 2 },
    { memory: 2 },
    { saveData: true },
    { memory: 3 },
    { effectiveType: "2g" },
    { effectiveType: "slow-2g" },
    { effectiveType: "unknown" },
  ]) {
    const all = { ...desktop, ...signals };
    assert.equal(recommendResolution(fast, all), "2k", JSON.stringify(signals));
    // They are upper limits: a slow device still gets 1K.
    assert.equal(recommendResolution(steady(60, 50), all), "1k");
  }
});

test("AC6: the lower of the hardware and VITE_EARTH_RESOLUTION wins", async () => {
  const { recommendResolution } = await quality();
  for (const [maxTextureSize, configured, expected] of [
    [4096, "2k", "2k"],
    [2048, "4k", "2k"],
    [4096, "1k", "1k"],
    [4096, "4k", "4k"],
    [4096, "", "4k"],
    [4096, undefined, "4k"],
  ] as const)
    assert.equal(
      recommendResolution(fast, { ...desktop, maxTextureSize, configured }),
      expected,
      `${maxTextureSize} and ${configured}`,
    );
  for (const configured of ["8k", "4K", "auto"])
    assert.throws(
      () => recommendResolution(fast, { ...desktop, configured }),
      /VITE_EARTH_RESOLUTION/,
    );
});

test("AC7, AC8: MAX_TEXTURE_SIZE excludes the levels that do not fit", async () => {
  const { recommendResolution, supportedResolutions } = await quality();
  for (const [size, levels, expected] of [
    [16384, ["1k", "2k", "4k", "8k", "16k"], "4k"],
    [4096, ["1k", "2k", "4k"], "4k"],
    [4095, ["1k", "2k"], "2k"],
    [2048, ["1k", "2k"], "2k"],
    [2047, ["1k"], "1k"],
    [1024, ["1k"], "1k"],
    [1023, [], undefined],
  ] as const) {
    assert.deepEqual(supportedResolutions(size), levels, String(size));
    const signals = { ...desktop, maxTextureSize: size };
    assert.equal(recommendResolution(fast, signals), expected, String(size));
  }
});

test("AC13: the graphics quality document covers the probe and its limits", () => {
  const read = (path: string) =>
    readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const text = read("docs/graphics-quality.md");
  for (const topic of [
    ...["src/earth/quality.ts", "src/earth/graphicsProbe.ts"],
    ...["src/qualityScreen.ts", "MAX_TEXTURE_SIZE", "VITE_EARTH_RESOLUTION"],
    ...["2000", "median", "95th percentile", "KAN-48", "deviceMemory"],
    ...["hardwareConcurrency", "saveData", "effectiveType", "600"],
  ])
    assert.ok(text.includes(topic), topic);
  const prose = text.replace(/```[\s\S]*?```|`[^`]*`/g, "");
  assert.doesNotMatch(prose, /[áéíóöőúüű]/i);
  assert.ok(read("README.md").includes("(docs/graphics-quality.md)"));
  assert.ok(read("vitest.config.ts").includes("src/earth/quality.ts"));
  assert.ok(
    read("docs/architecture.md").includes("src/earth/graphicsProbe.ts"),
  );
  assert.ok(read("docs/browser-tests.md").includes("e2e/loading.e2e.ts"));
});

test("KAN-33 AC2: the sizes are shown in MiB with two decimals", async () => {
  const { EARTH_SIZES, formatSize } = await quality();
  assert.deepEqual(EARTH_SIZES.bytes, {
    "1k": 662_042,
    "2k": 1_519_264,
    "4k": 4_300_449,
  });
  assert.equal(formatSize(EARTH_SIZES.bytes["1k"]), "0.63 MiB");
  assert.equal(formatSize(EARTH_SIZES.bytes["2k"]), "1.45 MiB");
  assert.equal(formatSize(EARTH_SIZES.bytes["4k"]), "4.10 MiB");
});

test("KAN-33 AC3, AC9: every level knows the width of its maps", async () => {
  const { textureWidth } = await quality();
  assert.equal(textureWidth("1k"), 1024);
  assert.equal(textureWidth("2k"), 2048);
  assert.equal(textureWidth("4k"), 4096);
});

test("KAN-33 AC11: the sizes belong to the locked package version", async () => {
  const { EARTH_SIZES } = await quality();
  const lock = JSON.parse(
    readFileSync(new URL("../earth-assets.lock.json", import.meta.url), "utf8"),
  ) as { version: string };
  assert.equal(
    EARTH_SIZES.version,
    lock.version,
    "Update EARTH_SIZES in src/earth/quality.ts from the new manifest.",
  );
});

test("KAN-33 AC12: the documents cover the sizes and the control guides", () => {
  const read = (path: string) =>
    readFileSync(new URL(`../docs/${path}`, import.meta.url), "utf8");
  for (const [path, topics] of [
    ["graphics-quality.md", ["EARTH_SIZES", "0.63", "1.45", "4.10", "4096"]],
    ["controls.md", ["index.html", "data-scheme", "KAN-43"]],
    ["architecture.md", ["control guide"]],
    ["browser-tests.md", ["control guide"]],
    ["earth-assets.md", ["EARTH_SIZES"]],
  ] as const) {
    const text = read(path);
    for (const topic of topics)
      assert.ok(text.includes(topic), `${path}: ${topic}`);
    const prose = text.replace(/```[\s\S]*?```|`[^`]*`/g, "");
    assert.doesNotMatch(prose, /[áéíóöőúüű]/i, path);
  }
  assert.doesNotMatch(read("controls.md"), /no visible effect yet/);
});

test("KAN-34 AC3: only the six exact modes are valid", async () => {
  const { parseQualityMode } = await quality();
  for (const mode of ["auto", "1k", "2k", "4k", "8k", "16k"])
    assert.equal(parseQualityMode(mode), mode);
  for (const value of [null, "", "32k", "4K", " 4k", "Auto", '{"mode":"4k"}'])
    assert.equal(parseQualityMode(value), undefined, String(value));
});

test("KAN-51 AC1: the size of a change leaves out the terrain", async () => {
  const { mapBytes } = await quality();
  assert.deepEqual(
    (["1k", "2k", "4k"] as const).map((level) => mapBytes(level)),
    [398_360, 1_255_582, 4_036_767],
  );
});

test("KAN-34 AC9: the documents cover the saved mode", () => {
  const read = (path: string) =>
    readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  for (const [path, topics] of [
    [
      "docs/graphics-quality.md",
      ["earth-quality", "#choose-quality", "src/qualityStorage.ts"],
    ],
    ["docs/graphics-quality.md", ["Remember my choice", "Change quality"]],
    ["docs/architecture.md", ["src/qualityStorage.ts", "saved"]],
    ["docs/browser-tests.md", ["saved"]],
    ["docs/controls.md", ["Change quality"]],
    ["vitest.config.ts", ["src/qualityStorage.ts"]],
  ] as const) {
    const text = read(path);
    for (const topic of topics)
      assert.ok(text.includes(topic), `${path}: ${topic}`);
    const prose = text.replace(/```[\s\S]*?```|`[^`]*`/g, "");
    assert.doesNotMatch(prose, /[áéíóöőúüű]/i, path);
  }
});

test("KAN-52: the neighbours of the levels", async () => {
  const { neighbourLevel } = await quality();
  assert.equal(neighbourLevel("2k", -1), "1k");
  assert.equal(neighbourLevel("2k", 1), "4k");
  assert.equal(neighbourLevel("1k", -1), undefined);
  assert.equal(neighbourLevel("4k", 1), undefined);
});

test("G-18: 3G permits automatic 4K within device and probe limits", async () => {
  const { highestRecommended, recommendResolution } = await quality();
  const mobile = {
    ...desktop,
    effectiveType: "3g",
    cores: 3,
    memory: 4,
    shorterSide: 600,
  };
  assert.equal(highestRecommended(mobile), "4k");
  assert.equal(recommendResolution(fast, mobile), "4k");
  assert.equal(recommendResolution(fast.slice(1), mobile), "2k");
  for (const limit of [
    { saveData: true },
    { maxTextureSize: 4095 },
    { configured: "2k" },
    { cores: 2 },
    { memory: 3 },
    { shorterSide: 599 },
  ])
    assert.equal(highestRecommended({ ...mobile, ...limit }), "2k");
});

test("G-23: 8K and 16K need 8192-pixel textures", async () => {
  const { supportedResolutions, textureWidth } = await quality();
  assert.equal(textureWidth("8k"), 8192);
  // 16K is loaded as two halves of 8192 pixels.
  assert.equal(textureWidth("16k"), 8192);
  assert.deepEqual(supportedResolutions(8191), ["1k", "2k", "4k"]);
  assert.deepEqual(supportedResolutions(8192), [
    ...["1k", "2k", "4k", "8k", "16k"],
  ]);
});

test("G-23: the automatic mode never goes above 4K", async () => {
  const { highestRecommended, recommendResolution, neighbourLevel } =
    await quality();
  const strong = { ...desktop, maxTextureSize: 16384 };
  assert.equal(highestRecommended(strong), "4k");
  assert.equal(recommendResolution(fast, strong), "4k");
  assert.throws(
    () => highestRecommended({ ...strong, configured: "8k" }),
    /VITE_EARTH_RESOLUTION/,
  );
  assert.equal(neighbourLevel("4k", 1), undefined);
  assert.equal(neighbourLevel("8k", 1), undefined);
  assert.equal(neighbourLevel("16k", -1), undefined);
});
