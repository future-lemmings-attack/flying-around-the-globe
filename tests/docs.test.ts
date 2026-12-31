// Checks the developer documentation: the required topics, the links between the
// documents and the list of the measured modules.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");

/** The new documents and what each of them must mention. */
const documents: Record<string, string[]> = {
  "docs/architecture.md": [
    ...["src/main.ts", "start()", "setAnimationLoop", "stepFlight()"],
    ...["earth.png", "camera", "showError()", "webglcontextlost"],
    ...readdirSync(join(root, "src"))
      .filter((name) => name.endsWith(".ts"))
      .map((name) => `src/${name}`),
  ],
  "docs/browser-tests.md": [
    ...["npm run test:smoke", "playwright.config.ts", "--mode smoke"],
    ...["__flightSmoke", "SwiftShader", "e2e/", "npx playwright install"],
  ],
  "docs/workflows.md": [
    ...["release.yml", "protect-main.yml", "pr-title.yml", "codeql.yml"],
    ...["scripts/validate-release-tag.mjs", "npm audit", "develop"],
  ],
  "docs/development.md": [
    ...["start.sh", "scripts/graphify-build.sh", "--full", "nvm"],
    ...["Node.js 24", "npm run dev"],
  ],
};

test("KAN-31 AC13: the missing developer documents exist in English", () => {
  const readme = read("README.md");
  for (const [path, topics] of Object.entries(documents)) {
    assert.ok(existsSync(join(root, path)), `${path} is missing`);
    const text = read(path);
    for (const topic of topics)
      assert.ok(text.includes(topic), `${path}: ${topic}`);
    // Quoted messages of the application may be Hungarian, the text may not.
    const prose = text.replace(/```[\s\S]*?```|`[^`]*`/g, "");
    assert.doesNotMatch(prose, /[áéíóöőúüű]/i, path);
    assert.ok(readme.includes(`(${path})`), `README.md must link to ${path}`);
  }
});

test("KAN-31 AC13: links work and no merge conflict is left in the README", () => {
  const files = ["README.md", "CONTRIBUTING.md"].concat(
    readdirSync(join(root, "docs"))
      .filter((name) => name.endsWith(".md"))
      .map((name) => `docs/${name}`),
  );
  for (const file of files)
    for (const [, target] of read(file).matchAll(/\]\(([^)#\s]+)[^)]*\)/g)) {
      if (/^[a-z]+:/.test(target)) continue;
      const path = join(root, dirname(file), target);
      assert.ok(existsSync(path), `${file}: ${target}`);
    }
  assert.doesNotMatch(read("docs/ci.md"), /docs\/stories/);
  const readme = read("README.md");
  assert.doesNotMatch(readme, /^<{7}|^={7}$|^>{7}|^(> ){7}|Stashed changes/m);
  assert.doesNotMatch(readme, /[áéíóöőúüű]/i);
});

test("KAN-31 AC13: the coverage document lists every measured module", () => {
  const measured = read("vitest.config.ts").match(/src\/[\w/]+\.ts/g) ?? [];
  assert.ok(measured.length > 0);
  const coverage = read("docs/COVERAGE.md");
  for (const path of measured) assert.ok(coverage.includes(path), path);
});

test("KAN-37 AC8: the globe of the maps is documented", () => {
  const surface = read("docs/earth-surface.md");
  for (const topic of [
    ...["createEarth()", "earth.vert.glsl", "earth.frag.glsl", "surface.png"],
    ...["lakes.png", "LAKE_COLOR", "linear", "sRGB", "date line"],
    ...["earth.png", "e2e/fixtures/earth-masks", "SHA-256"],
  ])
    assert.ok(surface.includes(topic), topic);
  assert.doesNotMatch(surface, /[áéíóöőúüű]/i);
  assert.ok(read("README.md").includes("(docs/earth-surface.md)"));
  const architecture = read("docs/architecture.md");
  for (const file of ["src/earth/createEarth.ts", "src/earth/material.ts"])
    assert.ok(architecture.includes(file), file);
  // Sentences that were true only until this change.
  assert.doesNotMatch(
    ["architecture", "earth-assets", "graphics-quality", "loading-screen"]
      .map((name) => read(`docs/${name}.md`))
      .join("\n"),
    /still drawn from `earth\.png`|no visible effect yet|uses only `earth\.png` yet|\(KAN-37\)/,
  );
});

test("KAN-38 AC11: the terrain is documented", () => {
  const terrain = read("docs/terrain.md");
  for (const topic of [
    ...["raiseTerrain()", "createGlobeGeometry()", "terrain.bin", "513"],
    ...["north to south", "west to east", "TERRAIN_HEIGHT", "surfaceRadius"],
    ...["date line", "pole", "normals", "RELIEF_STRENGTH"],
  ])
    assert.ok(terrain.includes(topic), topic);
  assert.doesNotMatch(terrain, /[áéíóöőúüű]/i);
  assert.ok(read("README.md").includes("(docs/terrain.md)"));
  assert.ok(read("docs/architecture.md").includes("src/earth/terrain.ts"));
  assert.ok(read("docs/scale.md").includes("TERRAIN_HEIGHT"));
  // Sentences that were true only until this change.
  assert.doesNotMatch(
    ["earth-surface", "loading-screen"]
      .map((name) => read(`docs/${name}.md`))
      .join("\n"),
    /The surface is smooth|the place of the terrain/,
  );
});

test("KAN-39 AC9: the flight above the terrain is documented", () => {
  const terrain = read("docs/terrain.md");
  for (const topic of [
    ...["smoothSurface()", "TERRAIN_SMOOTHING", "FLIGHT_ALTITUDE", "camera"],
    ...["## Flying above the terrain", "trail"],
  ])
    assert.ok(terrain.includes(topic), topic);
  assert.doesNotMatch(terrain, /KAN-39 changes this|Until KAN-39/);
  assert.ok(read("docs/scale.md").includes("`TERRAIN_SMOOTHING`"));
  assert.ok(read("docs/aircraft.md").includes("terrain.md"));
});

test("KAN-56 AC10: the destination is documented", () => {
  const destination = read("docs/destination.md");
  for (const topic of [
    ...["src/earth/cities.ts", "src/earth/destination.ts"],
    ...["src/destinationPanel.ts", "createDestination()", "loadCities()"],
    ...["cities/cities.json", "parseCities()", "select(", "position"],
    ...["`id`", "Retry", "night/lights.jpg", "__flightSmoke()"],
  ])
    assert.ok(destination.includes(topic), topic);
  assert.doesNotMatch(destination, /[áéíóöőúüű]/i);
  assert.ok(read("README.md").includes("(docs/destination.md)"));
  for (const file of ["cities.ts", "destination.ts"])
    assert.ok(read("docs/architecture.md").includes(`src/earth/${file}`));
});

test("KAN-56 AC11: the guide, the tilted camera and the cloud edge are documented", () => {
  const destination = read("docs/destination.md");
  for (const topic of [
    ...["src/destinationGuide.ts", "createDestinationGuide()", "routeTo()"],
    ...["ARRIVAL_DISTANCE", "onChange()", "6371"],
  ])
    assert.ok(destination.includes(topic), topic);
  assert.match(read("docs/scale.md"), /`cameraPlace\(\)`/);
  assert.match(read("docs/clouds.md"), /`REGION_FADE`.*0\.42–0\.6 rad/);
  for (const name of ["terrain", "architecture", "scale"])
    assert.doesNotMatch(read(`docs/${name}.md`), /looks straight down/);
});

test("KAN-57 AC10: the names of the cities are documented", () => {
  const destination = read("docs/destination.md");
  for (const topic of [
    ...["src/earth/cityNames.ts", "src/cityNameLayer.ts", "Show city names"],
    ...["placeOnScreen()", "layoutNames()", "horizon", "overlap"],
  ])
    assert.ok(destination.includes(topic), topic);
});

test("KAN-49 AC8: the rivers are documented", () => {
  const rivers = read("docs/rivers.md");
  for (const topic of [
    ...["src/earth/rivers.ts", "rivers/global.geojson", "loadRivers()"],
    ...["parseRivers()", "projectRivers()", "createRiverLayer()"],
    ...["setEnabled(", "surfaceRadius"],
    ...["tests/fixtures/danube.geojson", "SHA-256", "Natural Earth"],
  ])
    assert.ok(rivers.includes(topic), topic);
  assert.doesNotMatch(rivers, /[áéíóöőúüű]/i);
  assert.ok(read("README.md").includes("(docs/rivers.md)"));
  assert.ok(read("docs/architecture.md").includes("src/earth/rivers.ts"));
  assert.ok(read("docs/earth-assets.md").includes("loadRivers(options)"));
});

test("KAN-50 AC9: the drawing of the rivers is documented", () => {
  const rivers = read("docs/rivers.md");
  for (const topic of [
    ...["src/earth/riverMesh.ts", "river.vert.glsl", "river.frag.glsl"],
    ...["createRiverMesh()", "RIVER_WIDTH", "RIVER_DEPTH_LEAD", "MIN_PIXELS"],
    ...["src/riverSwitch.ts", "Show rivers", "horizon", "suite=rivers"],
  ])
    assert.ok(rivers.includes(topic), topic);
  assert.doesNotMatch(
    ["rivers", "architecture", "browser-tests"]
      .map((name) => read(`docs/${name}.md`))
      .concat(read("README.md"))
      .join("\n"),
    /not drawn yet|window\.__rivers/,
  );
  for (const name of ["RIVER_WIDTH", "RIVER_DEPTH_LEAD"])
    assert.ok(read("docs/scale.md").includes(`\`${name}\``), name);
  assert.ok(read("docs/performance.md").includes("suite=rivers"));
  assert.match(
    read("docs/performance-baseline.md"),
    /## Rivers\n[\s\S]*\| off +\|[\s\S]*\| on +\|/,
  );
});

test("KAN-51 AC11: the change of the quality during the flight is documented", () => {
  const quality = read("docs/graphics-quality.md");
  for (const topic of [
    ...["src/qualityPanel.ts", "src/earth/qualitySwitch.ts", "loadMaps()"],
    ...["createQualitySwitch()", "Restart with the quality screen", "disposed"],
    ...["one step", "stays visible", "e2e/quality-switch.e2e.ts"],
  ])
    assert.ok(quality.includes(topic), topic);
  assert.ok(read("docs/earth-assets.md").includes("loadMaps(resolution"));
  assert.ok(read("docs/earth-surface.md").includes("setMaps()"));
  const architecture = read("docs/architecture.md");
  for (const file of ["src/qualityPanel.ts", "src/earth/qualitySwitch.ts"])
    assert.ok(architecture.includes(file), file);
});

test("KAN-52 AC9: the automatic quality is documented", () => {
  const quality = read("docs/graphics-quality.md");
  for (const topic of [
    ...["## The automatic mode during the flight", "src/automaticQuality.ts"],
    ...["src/earth/adaptiveQuality.ts", "createAdaptiveQuality()", "median"],
    ...[
      "COOLDOWN_MS",
      "SETTLE_MS",
      "Not now",
      "background",
      "highestRecommended(",
    ],
    ...["performance-baseline.md#adaptive-quality"],
  ])
    assert.ok(quality.includes(topic), topic);
  assert.doesNotMatch(quality, /nothing measures the flight/);
  const architecture = read("docs/architecture.md");
  for (const file of ["automaticQuality.ts", "earth/adaptiveQuality.ts"])
    assert.ok(architecture.includes(`src/${file}`), file);
  assert.ok(read("docs/performance.md").includes("suite=adaptive"));
  assert.ok(read("docs/browser-tests.md").includes("adaptive-quality.e2e.ts"));
});

test("KAN-40 AC8: the moving water is documented", () => {
  const ocean = read("docs/ocean.md");
  for (const topic of [
    ...["createOcean()", "setWaves()", "loadWater()", "markFirstFrame()"],
    ...["wave-a.png", "wave-b.png", "ocean.glsl", "WAVES", "GLINT_STRENGTH"],
    ...["static", "FADE_IN", "waterTime", "noise.png"],
  ])
    assert.ok(ocean.includes(topic), topic);
  assert.doesNotMatch(ocean, /[áéíóöőúüű]/i);
  assert.ok(read("README.md").includes("(docs/ocean.md)"));
  assert.ok(read("docs/architecture.md").includes("src/earth/ocean.ts"));
  assert.doesNotMatch(
    read("docs/earth-surface.md"),
    /moving water is not drawn yet/,
  );
});

test("KAN-41 AC7: the foam and the glint of the lakes are documented", () => {
  const ocean = read("docs/ocean.md");
  for (const topic of [
    ...["foam.glsl", "setNoise()", "loadNoise()", "foamTime", "green channel"],
    ...["FOAM_STRENGTH", "FOAM_SIZE", "LAKE_GLINT_STRENGTH"],
  ])
    assert.ok(ocean.includes(topic), topic);
  assert.doesNotMatch(ocean, /is not downloaded/);
  assert.doesNotMatch(read("docs/earth-assets.md"), /is not requested yet/);
});

test("KAN-47 AC12: the startup report is documented", () => {
  const startup = read("docs/startup-performance.md");
  for (const topic of [
    ...["VITE_EARTH_DEBUG=true", "npm run dev", "npm run test:perf", "ETag"],
    ...["`version`", "`resolution`", "`probe`", "`probeMs`", "`attempts`"],
    ...["`loadToControllableMs`", "`cache`", "`networkBytes`", "`fileBytes`"],
    ...["`requests`", "`device`", "`view`", "import.meta.hot", "2 MiB"],
    ...["src/diagnostics/startupReport.ts", "startupRecorder.ts"],
    "scripts/diagnostics-server.ts",
  ])
    assert.ok(startup.includes(topic), topic);
  assert.doesNotMatch(startup, /[áéíóöőúüű]/i);
  assert.ok(read("README.md").includes("(docs/startup-performance.md)"));
  assert.ok(read("docs/workflows.md").includes("startup-performance.yml"));
});

test("KAN-48 AC12: the flight report and the benchmark are documented", () => {
  const guide = read("docs/performance.md");
  for (const topic of [
    ...["VITE_EARTH_DEBUG=true", "npm run benchmark", "`fps`", "`averageMs`"],
    ...["`p95Ms`", "`samples`", "`capacity`", "`drawCalls`", "`triangles`"],
    ...["`textures`", "`geometries`", "`memory`", "MiB", "ms", "phone"],
    ...["suite=overhead", "view=phone", "src/diagnostics/flightReport.ts"],
    ...["scripts/benchmark-server.ts", "e2e/benchmark/"],
  ])
    assert.ok(guide.includes(topic), topic);
  const readme = read("README.md");
  for (const name of ["performance", "performance-baseline"]) {
    assert.doesNotMatch(read(`docs/${name}.md`), /[áéíóöőúüű]/i);
    assert.ok(readme.includes(`(docs/${name}.md)`), name);
  }
});

test("KAN-48 AC1, AC3, AC4, AC5, AC9: the baseline has every result", () => {
  const baseline = read("docs/performance-baseline.md");
  for (const heading of [
    ...["## Devices", "## Flight", "## Startup", "## Retry", "## Probe"],
    ...["## Thresholds", "## Requests", "## Request limit"],
    "## Overhead of the diagnostics",
  ])
    assert.ok(baseline.includes(`${heading}\n`), heading);
  const flight = baseline.split("## Flight\n")[1].split("\n## ")[0];
  for (const level of ["1K", "2K", "4K"])
    for (const water of ["on", "off"])
      assert.match(
        flight,
        new RegExp(`\\| ${level} +\\| ${water} +\\| [\\d.]+`),
      );
});

test("KAN-46 AC6: the device checks have their steps and a row for every case", () => {
  const text = read("docs/device-checks.md");
  for (const topic of [
    ...["npm run dev -- --mode smoke --host", "WSL", "__flightSmoke()"],
    ...[
      "navigator.userAgent",
      "navigator.platform",
      "navigator.maxTouchPoints",
    ],
    ...["(pointer: fine)", "(hover: hover)", "another application"],
  ])
    assert.ok(text.includes(topic), topic);
  const rows = text
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) =>
      line
        .split("|")
        .map((cell) => cell.trim())
        .slice(1, -1),
    );
  const head = rows.findIndex((cells) => cells[0] === "Date");
  assert.deepEqual(rows[head], [
    ...["Date", "Commit", "Device and system", "Browser", "Orientation"],
    ...["Saved mode", "Result", "Differences"],
  ]);
  const records = rows.slice(head + 2);
  for (const [device, orientation] of [
    ["phone", "portrait"],
    ["phone", "landscape"],
    ["tablet", "portrait"],
    ["tablet", "landscape"],
    ["touchscreen laptop", "landscape"],
  ]) {
    const record = records.find(
      (cells) => cells[2].includes(device) && cells[4] === orientation,
    );
    assert.ok(record, `${device}, ${orientation}`);
    assert.match(record[6], /^(not tested|pass|fail)$/);
    // Nobody may write a result without telling when and on what it was seen.
    if (record[6] !== "not tested")
      for (const cell of [0, 1, 3, 5]) assert.notEqual(record[cell], "");
  }
  for (const path of ["docs/controls.md", "docs/browser-tests.md"])
    assert.ok(read(path).includes("(device-checks.md"), path);
  assert.ok(read("README.md").includes("(docs/device-checks.md)"));
});

test("KAN-53 AC7: the light of the Sun is documented", () => {
  const day = read("docs/day-night.md");
  for (const topic of [
    ...["src/earth/dayNight.ts", "createDayNight()", "setSun(", "castShadow("],
    ...["SUN_SHADER", "sunDirection", "NIGHT_LIGHT", "NEAR_NIGHT", "TWILIGHT"],
    ...["## Tuning", "## Adding a new layer", "constant day", "earth.png"],
    ...["picture.frag.glsl", "e2e/day-night.e2e.ts", "__setSun("],
  ])
    assert.ok(day.includes(topic), topic);
  assert.doesNotMatch(day, /[áéíóöőúüű]/i);
  assert.ok(read("README.md").includes("(docs/day-night.md)"));
  assert.ok(read("docs/architecture.md").includes("src/earth/dayNight.ts"));
  assert.ok(read("docs/browser-tests.md").includes("day-night.e2e.ts"));
  // Sentences that were true only until this change.
  assert.doesNotMatch(
    read("docs/earth-surface.md"),
    /does not react to the lights/,
  );
  assert.doesNotMatch(read("docs/shadows.md"), /For a future sun model/);
});

test("KAN-002 AC6: the sharding of the browser tests is documented", () => {
  const ci = read("docs/ci.md");
  for (const topic of [
    "--shard",
    "fail-fast",
    "browser-smoke (1)",
    "30 minutes",
  ])
    assert.ok(ci.includes(topic), topic);
  const tests = read("docs/browser-tests.md");
  for (const topic of ["fullyParallel", "--shard=1/4", "--workers=2"])
    assert.ok(tests.includes(topic), topic);
});

test("KAN-54 AC7: the time of the day is documented", () => {
  const day = read("docs/day-night.md");
  for (const topic of [
    ...["## The time of the day", "Constant day", "Day-night cycle"],
    ...["createSolarTime(", "createFrameClock()", "createDayNightPanel("],
    ...["src/dayNightPanel.ts", "src/frameClock.ts"],
    ...["advance(", "setMode(", "setSpeed(", "hold()", "dayPhase"],
    ...["25°", "60°", "10 minutes", "background"],
    ...["tests/solar-time.test.ts", "e2e/day-night.e2e.ts"],
  ])
    assert.ok(day.includes(topic), topic);
  assert.doesNotMatch(day, /[áéíóöőúüű]/i);
  // Sentences that were true only until this change.
  assert.doesNotMatch(day, /does not move it yet/);
  assert.doesNotMatch(day, /the player cannot control the time of the day/);
  for (const path of ["src/dayNightPanel.ts", "src/frameClock.ts"])
    assert.ok(read("docs/architecture.md").includes(path), path);
});

test("KAN-55 AC6, AC7: the lights of the cities are documented", () => {
  const day = read("docs/day-night.md");
  for (const topic of [
    ...["## The city lights", "src/earth/cityLights.ts", "night.glsl"],
    ...["src/cityLightSwitch.ts", "createCityLights(", "setEnabled("],
    ...["City lights at night", "night/lights.jpg", "CITY_LIGHT_TWILIGHT"],
    ...["CITY_LIGHT_COLOR", "e2e/city-lights.e2e.ts", "suite=lights"],
  ])
    assert.ok(day.includes(topic), topic);
  // A sentence that was true only until this change.
  assert.doesNotMatch(day, /the cities have no lights/);
  const architecture = read("docs/architecture.md");
  for (const path of ["src/earth/cityLights.ts", "src/cityLightSwitch.ts"])
    assert.ok(architecture.includes(path), path);
  assert.ok(read("docs/earth-assets.md").includes("loadLights(options)"));
  assert.ok(read("docs/browser-tests.md").includes("city-lights.e2e.ts"));
  assert.ok(read("docs/performance.md").includes("suite=lights"));
  assert.match(
    read("docs/performance-baseline.md"),
    /## City lights\n[\s\S]*\| off +\|[\s\S]*\| on +\|/,
  );
});
