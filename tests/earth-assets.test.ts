// Behaviour tests for scripts/check-earth.mjs and for the browser loader in
// src/earth/assets.ts. The script runs in temporary projects with a small generated
// package, so the real Earth package is not needed. The loader gets fake responses.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { NoColorSpace, RedFormat, SRGBColorSpace, Texture } from "three";
import { afterEach, test, vi } from "vitest";
import {
  defaultPackage,
  lockName,
  packageFiles,
  put,
  requiredFiles,
  sha256,
  terrainBytes,
  writePackage,
  type Entry,
  type Manifest,
} from "./earth-fixture.ts";
import { tileFiles } from "../src/earth/availability.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const checker = join(root, "scripts/check-earth.mjs");

type RunOptions = { env?: Record<string, string>; nodeArgs?: string[] };

/** Runs the callback in a temporary project folder, then removes the folder. */
function withProject(run: (project: string) => void) {
  const project = mkdtempSync(join(tmpdir(), "earth-assets-"));
  try {
    run(project);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
}

/** Finds a manifest entry that the fixture must contain. */
function entry(manifest: Manifest, path: string): Entry {
  const found = manifest.files.find((file) => file.path === path);
  assert.ok(found, `missing fixture entry: ${path}`);
  return found;
}

/**
 * Runs the real script in a separate process, without the caller's setting.
 * An empty EARTH_LOCAL_DIR option is passed on. Color settings are removed,
 * because Node.js can print a warning about them to stderr.
 */
function check(project: string, args: string[], options: RunOptions = {}) {
  const env = { ...process.env, ...options.env };
  if (options.env?.EARTH_LOCAL_DIR === undefined) delete env.EARTH_LOCAL_DIR;
  delete env.NO_COLOR;
  delete env.FORCE_COLOR;
  const result = spawnSync(
    process.execPath,
    [...(options.nodeArgs ?? []), checker, ...args],
    { cwd: project, encoding: "utf8", env },
  );
  if (result.error) throw result.error;
  return result;
}

/** Expects a reported failure whose message contains every given text. */
function assertFails(
  result: ReturnType<typeof check>,
  ...expected: (string | number)[]
) {
  assert.notEqual(result.status, 0, result.stdout);
  assert.match(result.stderr, /^Earth asset check failed:/m);
  for (const text of expected)
    assert.ok(
      result.stderr.includes(String(text)),
      `"${text}" is missing from: ${result.stderr}`,
    );
}

function assertPasses(result: ReturnType<typeof check>) {
  assert.equal(result.status, 0, result.stderr);
}

test("AC1: the committed lock pins v1.3.0 and its raw manifest hash", () => {
  assert.deepEqual(JSON.parse(readFileSync(join(root, lockName), "utf8")), {
    version: "v1.3.0",
    manifestSha256:
      "2b6659ea05d1fa3b5fac49e705900de44579ba6c73a1707adc55b5e411750935",
  });
});

test("AC2: lock-only mode needs no package and rejects invalid locks", () => {
  withProject((project) => {
    const lock = join(project, lockName);
    const valid = { version: "v1.3.0", manifestSha256: "a".repeat(64) };

    assertFails(check(project, ["--lock-only"]), lockName);
    writeFileSync(lock, "{");
    assertFails(check(project, ["--lock-only"]), lockName);

    writeFileSync(lock, JSON.stringify(valid));
    assertPasses(check(project, ["--lock-only"]));

    for (const [field, value] of [
      ["version", undefined],
      ["version", "1.3.0"],
      ["version", "v1.3"],
      ["version", "v1.3.0/../x"],
      ["manifestSha256", undefined],
      ["manifestSha256", "a".repeat(63)],
      ["manifestSha256", "A".repeat(64)],
      ["manifestSha256", 1],
    ] as const) {
      writeFileSync(lock, JSON.stringify({ ...valid, [field]: value }));
      assertFails(check(project, ["--lock-only"]), field);
    }
  });
});

// Starts the script about 30 times, which can take over 5 seconds on a busy machine.
test("AC3: local mode rejects a wrong manifest and counts all 22 files", () => {
  withProject((project) => {
    writePackage(project);
    const result = check(project, ["--local"]);
    assertPasses(result);
    assert.match(result.stdout, /^Verified 22 files$/m);

    // One extra byte: the hash check stops the run before JSON validation.
    const path = join(project, defaultPackage, "manifest.json");
    const raw = readFileSync(path, "utf8");
    writeFileSync(path, `${raw}\n`);
    assertFails(
      check(project, ["--local"]),
      "manifest.json",
      sha256(raw),
      sha256(`${raw}\n`),
    );

    const cases: [(manifest: Manifest) => void, ...string[]][] = [
      [(m) => (m.version = "v1.2.0"), "version", "v1.3.0", "v1.2.0"],
      [(m) => (m.schemaVersion = 2), "schemaVersion"],
      [(m) => m.files.push(entry(m, "noise.png")), "noise.png"],
      ...requiredFiles.map((path): [(manifest: Manifest) => void, string] => [
        (m) => (m.files = m.files.filter((f) => f.path !== path)),
        path,
      ]),
    ];
    for (const [change, ...expected] of cases) {
      writePackage(project, change);
      assertFails(check(project, ["--local"]), ...expected);
    }

    // Matching content exists where each path leads, whether it is resolved or
    // joined to the package folder, so only the path check can reject it.
    const folder = join(project, defaultPackage);
    for (const bad of [
      "../outside.bin",
      join(project, "outside.bin"),
      "a\\b",
      "./c",
      "a//b",
    ]) {
      writePackage(project, (m) => (entry(m, "LICENSE").path = bad));
      put(resolve(folder, bad), "LICENSE");
      put(join(folder, bad), "LICENSE");
      assertFails(check(project, ["--local"]), bad);
    }
  });
}, 30_000);

test("AC4: terrain.bin must be listed with 263682 bytes", () => {
  withProject((project) => {
    // The file and its manifest entry agree, only the fixed size is wrong.
    const short = Buffer.alloc(terrainBytes - 2, 1);
    writePackage(project, (manifest) => {
      const terrain = entry(manifest, "terrain.bin");
      terrain.bytes = short.length;
      terrain.sha256 = sha256(short);
    });
    writeFileSync(join(project, defaultPackage, "terrain.bin"), short);
    assertFails(check(project, ["--local"]), "terrain.bin", 263682, 263680);
  });
});

test("AC5: local mode prints the startup size for each resolution", () => {
  withProject((project) => {
    writePackage(project);
    const { stdout } = check(project, ["--local"]);
    // Four maps of 10, 20 or 40 bytes plus the 263682-byte terrain.
    assert.match(stdout, /^1k: 263722 bytes$/m);
    assert.match(stdout, /^2k: 263762 bytes$/m);
    assert.match(stdout, /^4k: 263842 bytes$/m);
  });
});

test("AC6: damaged files are named and the lock stays untouched", () => {
  withProject((project) => {
    const land = "4k/land.webp";
    const file = join(project, defaultPackage, land);
    const original = packageFiles().get(land) as Buffer;
    const swapped = Buffer.alloc(original.length, "x");

    for (const [damage, ...expected] of [
      [() => rmSync(file), land],
      [() => writeFileSync(file, "short"), land, "expected 40, received 5"],
      [
        () => writeFileSync(file, swapped),
        land,
        sha256(original),
        sha256(swapped),
      ],
      [
        () => {
          rmSync(file);
          rmSync(join(project, defaultPackage, "night/lights.jpg"));
        },
        land,
        "night/lights.jpg",
      ],
    ] as [() => void, ...(string | number)[]][]) {
      writePackage(project);
      const lock = readFileSync(join(project, lockName));
      damage();
      assertFails(check(project, ["--local"]), ...expected);
      assert.deepEqual(readFileSync(join(project, lockName)), lock);
    }
  });
});

test("AC7: a valid package exits with code 0", () => {
  withProject((project) => {
    writePackage(project);
    const result = check(project, ["--local"]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, "");
  });
});

test("AC8: environment, then .env.development.local, then the default", () => {
  withProject((project) => {
    const envFile = join(project, ".env.development.local");
    writePackage(project);
    assertPasses(check(project, ["--local"]));

    // A configured folder is used even while the default package is valid.
    const missing = { env: { EARTH_LOCAL_DIR: "no-such-package" } };
    assertFails(check(project, ["--local"], missing), "no-such-package");
    writeFileSync(envFile, "EARTH_LOCAL_DIR=no-such-package\n");
    assertFails(check(project, ["--local"]), "no-such-package");

    // An empty value in the file means the default folder.
    writeFileSync(envFile, "EARTH_LOCAL_DIR=\n");
    assertPasses(check(project, ["--local"]));
    rmSync(envFile);

    // The default folder is gone: only the configured folder can succeed.
    renameSync(join(project, defaultPackage), join(project, "custom"));
    assertFails(check(project, ["--local"]), defaultPackage, "EARTH_LOCAL_DIR");
    writeFileSync(envFile, "EARTH_LOCAL_DIR=custom\n");
    assertPasses(check(project, ["--local"]));

    // An empty value in the process environment means the file's value.
    const empty = { env: { EARTH_LOCAL_DIR: "" } };
    assertPasses(check(project, ["--local"], empty));

    // The process environment wins over the file, in both directions.
    assertFails(check(project, ["--local"], missing), "no-such-package");
    writeFileSync(envFile, "EARTH_LOCAL_DIR=no-such-package\n");
    const custom = { env: { EARTH_LOCAL_DIR: join(project, "custom") } };
    assertPasses(check(project, ["--local"], custom));
  });
});

test("AC9: local mode works with network access blocked", () => {
  withProject((project) => {
    writePackage(project);
    const blocker = join(project, "block-network.mjs");
    writeFileSync(
      blocker,
      `import net from "node:net";
import dns from "node:dns";
const block = () => process.exit(99);
net.Socket.prototype.connect = block;
dns.lookup = block;
globalThis.fetch = block;
`,
    );
    const nodeArgs = ["--import", blocker];
    // Proves that the blocker works before relying on it.
    const probe = spawnSync(process.execPath, [
      ...nodeArgs,
      "--input-type=module",
      "-e",
      'import net from "node:net"; net.connect(9, "127.0.0.1");',
    ]);
    assert.equal(probe.status, 99);
    assertPasses(check(project, ["--local"], { nodeArgs }));
  });
});

test("AC10: missing, unknown or combined modes print the usage", () => {
  withProject((project) => {
    writePackage(project);
    for (const args of [[], ["--unknown"], ["--local", "--lock-only"]]) {
      const result = check(project, args);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /^Usage:/m);
    }
  });
});

test("AC11: both npm commands exist and are documented", () => {
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  const { scripts } = JSON.parse(read("package.json"));
  assert.equal(scripts["check:earth"], "node scripts/check-earth.mjs --local");
  assert.equal(
    scripts["check:earth:lock"],
    "node scripts/check-earth.mjs --lock-only",
  );
  for (const path of ["README.md", "docs/earth-assets.md"]) {
    assert.match(read(path), /npm run check:earth(?!:)/, path);
    assert.match(read(path), /npm run check:earth:lock/, path);
  }
  const guide = read("docs/earth-assets.md");
  for (const text of ["EARTH_LOCAL_DIR", ".env.development.local", lockName])
    assert.ok(guide.includes(text), text);
});

test("lock-only ignores the package setting", () => {
  withProject((project) => {
    const lock = { version: "v1.3.0", manifestSha256: "a".repeat(64) };
    writeFileSync(join(project, lockName), JSON.stringify(lock));
    const missing = { env: { EARTH_LOCAL_DIR: "no-such-package" } };
    assertPasses(check(project, ["--lock-only"], missing));
  });
});

test("rejects invalid manifest entries", () => {
  withProject((project) => {
    for (const [change, expected] of [
      [{ bytes: -1 }, "LICENSE"],
      [{ bytes: 1.5 }, "LICENSE"],
      [{ bytes: "10" }, "LICENSE"],
      [{ sha256: "a".repeat(63) }, "LICENSE"],
      [{ path: "" }, "path"],
      [{ path: 1 }, "path"],
    ] as const) {
      writePackage(project, (m) => Object.assign(entry(m, "LICENSE"), change));
      const [field] = Object.keys(change);
      assertFails(check(project, ["--local"]), `Invalid ${field}`, expected);
    }
    for (const bad of [null, "LICENSE"]) {
      writePackage(project, (m) => m.files.push(bad as unknown as Entry));
      assertFails(check(project, ["--local"]), "files[22]", "object");
    }
  });
});

test("rejects malformed manifest structure", () => {
  withProject((project) => {
    writePackage(project);
    for (const [raw, expected] of [
      ["{", "manifest.json"],
      ["null", "version"],
      ['{"version":"v1.3.0","schemaVersion":1,"files":{}}', "files"],
    ] as const) {
      // The lock matches the raw bytes, so the run gets past the hash check.
      writeFileSync(join(project, defaultPackage, "manifest.json"), raw);
      writeFileSync(
        join(project, lockName),
        JSON.stringify({ version: "v1.3.0", manifestSha256: sha256(raw) }),
      );
      assertFails(check(project, ["--local"]), expected);
    }
  });
});

test("rejects a symlink that leaves the package", () => {
  withProject((project) => {
    writePackage(project);
    // The content matches and the folder name only extends the package's name.
    const outside = join(project, `${defaultPackage}-other`, "noise.png");
    const link = join(project, defaultPackage, "noise.png");
    put(outside, readFileSync(link));
    rmSync(link);
    symlinkSync(outside, link);
    const result = check(project, ["--local"]);
    assertFails(result, "noise.png", "outside the package");
    assert.equal(result.stdout, "");
  });
});

test("ignores unlisted files", () => {
  withProject((project) => {
    writePackage(project);
    put(join(project, defaultPackage, "notes.txt"), "notes");
    assertPasses(check(project, ["--local"]));
  });
});

test("the smoke sample is a valid package", () => {
  withProject((project) => {
    // The sample has its own lock, because its manifest is not the real one.
    const sample = join(root, "e2e/fixtures/earth");
    put(join(project, lockName), readFileSync(join(sample, lockName)));
    const result = check(project, ["--local"], {
      env: { EARTH_LOCAL_DIR: sample },
    });
    assertPasses(result);
    assert.match(result.stdout, /^Verified 18 files$/m);
  });
});

// --- KAN-31: the browser loader in src/earth/assets.ts ---

/** Imported on demand, so that the KAN-28 tests above do not depend on it. */
const loaderModule = () => import("../src/earth/assets.ts");
const levels = ["1k", "2k", "4k"] as const;
const maps = ["land.webp", "ocean.webp", "surface.png", "lakes.png"];
const startupFiles = (level: string) => [
  ...maps.map((name) => `${level}/${name}`),
  "terrain.bin",
];
const prefix = "/earth/v1.3.0/";

/** A request that the test answers by hand. */
interface FakeRequest {
  file: string;
  url: string;
  init: RequestInit;
  respond: (status?: number, body?: BodyInit) => void;
  fail: (cause: Error) => void;
}

/** A decoded image; the test can see whether it was closed. */
interface FakeBitmap {
  file: string;
  closed: number;
  options: ImageBitmapOptions;
}

/**
 * Replaces fetch() and createImageBitmap() until the end of the test.
 * Input: files whose decoding waits for finishDecoding().
 * Returns the requests and the decoded bitmaps, in the order they happened.
 */
function fakeBrowser(heldFiles: string[] = []) {
  const requests: FakeRequest[] = [];
  const bitmaps: FakeBitmap[] = [];
  const held = new Map<string, () => void>();
  vi.stubGlobal("fetch", (url: string, init: RequestInit = {}) => {
    const file = url.split("/v1.3.0/")[1];
    return new Promise<Response>((resolve, reject) => {
      const abort = () => reject(init.signal?.reason);
      if (init.signal?.aborted) return abort();
      init.signal?.addEventListener("abort", abort);
      requests.push({
        ...{ file, url, init, fail: reject },
        respond: (status = 200, body) =>
          resolve(
            new Response(
              body ??
                (file === "terrain.bin" ? new Uint8Array(terrainBytes) : file),
              { status },
            ),
          ),
      });
    });
  });
  vi.stubGlobal(
    "createImageBitmap",
    async (blob: Blob, options: ImageBitmapOptions) => {
      const file = await blob.text();
      if (file === "damaged") throw new Error("cannot decode");
      if (heldFiles.includes(file))
        await new Promise<void>((resolve) => held.set(file, resolve));
      const bitmap = { file, closed: 0, options, close: () => bitmap.closed++ };
      bitmaps.push(bitmap);
      return bitmap;
    },
  );
  const find = (file: string) => {
    const found = requests.find((request) => request.file === file);
    assert.ok(found, `no request for ${file}`);
    return found;
  };
  return {
    requests,
    bitmaps,
    find,
    files: () => requests.map(({ file }) => file).sort(),
    respondAll: () => requests.forEach(({ respond }) => respond()),
    finishDecoding: (file: string) => held.get(file)?.(),
  };
}

/** Lets every already possible promise step finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

/** Returns what the promise was rejected with; fails if it was fulfilled. */
async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => assert.fail("the operation must fail"),
    (cause) => cause,
  );
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("KAN-31 AC1: each level requests its four maps and the shared terrain", async () => {
  const { createEarthLoader } = await loaderModule();
  const { version } = JSON.parse(readFileSync(join(root, lockName), "utf8"));
  for (const settings of [
    { source: "local" },
    { source: "" },
    { source: "remote", baseUrl: "/earth" },
  ])
    for (const level of levels) {
      const browser = fakeBrowser();
      const loading = createEarthLoader(settings).load(level);
      browser.respondAll();
      await loading;
      assert.deepEqual(
        browser.requests.map(({ url }) => url).sort(),
        startupFiles(level)
          .map((file) => `/earth/${version}/${file}`)
          .sort(),
      );
    }
  const nested = fakeBrowser();
  const loading = createEarthLoader({
    source: "local",
    appBase: "/game/",
  }).load("1k");
  nested.respondAll();
  await loading;
  for (const { url } of nested.requests)
    assert.ok(url.startsWith(`/game/earth/${version}/`), url);
});

test("KAN-31 AC2: all five requests start before the first response", async () => {
  const { createEarthLoader } = await loaderModule();
  const browser = fakeBrowser();
  const loading = createEarthLoader({ source: "local" }).load("2k");
  await settle();
  assert.deepEqual(browser.files(), startupFiles("2k").sort());
  browser.respondAll();
  await loading;
  assert.equal(browser.requests.length, 5);
});

test("KAN-31 AC3: colours are sRGB, data layers are decoded unchanged", async () => {
  const { createEarthLoader } = await loaderModule();
  const browser = fakeBrowser();
  const loader = createEarthLoader({ source: "local" });
  const loading = loader.load("4k");
  browser.respondAll();
  const { land, ocean, surface, lakes } = await loading;
  loader.markFirstFrame();
  const loadingWater = loader.loadWater();
  browser.respondAll();
  const { waveA, waveB } = await loadingWater;

  for (const texture of [land, ocean])
    assert.equal(texture.colorSpace, SRGBColorSpace);
  for (const texture of [surface, lakes, waveA, waveB])
    assert.equal(texture.colorSpace, NoColorSpace);
  assert.equal(browser.bitmaps.length, 6);
  for (const { file, options } of browser.bitmaps) {
    assert.equal(options.colorSpaceConversion, "none", file);
    assert.equal(options.premultiplyAlpha, "none", file);
    assert.equal(options.imageOrientation, "flipY", file);
  }
  // Each layer holds its own image, and Three.js uploads it.
  const layers = { land, ocean, surface, lakes };
  for (const [name, texture] of Object.entries(layers)) {
    const image = texture.image as unknown as FakeBitmap;
    assert.match(image.file, new RegExp(`^4k/${name}\\.`));
    assert.ok(texture.version > 0, name);
  }
});

test("KAN-31 AC4: every prepared file is counted once, in completion order", async () => {
  const { createEarthLoader } = await loaderModule();
  const browser = fakeBrowser(["1k/lakes.png"]);
  const events: { file: string; completed: number; total: number }[] = [];
  let done = false;
  const loading = createEarthLoader({ source: "local" })
    .load("1k", { onProgress: (event) => events.push({ ...event }) })
    .then(() => (done = true));

  const reversed = startupFiles("1k").reverse();
  for (const file of reversed) {
    browser.find(file).respond();
    await settle();
  }
  // lakes.png has arrived but is not decoded yet, so it is not counted.
  const others = reversed.filter((file) => file !== "1k/lakes.png");
  assert.deepEqual(
    events.map(({ file }) => file),
    others,
  );
  assert.equal(done, false);

  browser.finishDecoding("1k/lakes.png");
  await loading;
  assert.deepEqual(
    events,
    [...others, "1k/lakes.png"].map((file, index) => ({
      file,
      completed: index + 1,
      total: 5,
    })),
  );
});

test("KAN-51 AC4, AC7: the maps of a level load without the terrain, all or none", async () => {
  const { createEarthLoader, EarthAssetError } = await loaderModule();
  const maps = startupFiles("2k").filter((file) => file !== "terrain.bin");
  const browser = fakeBrowser();
  const loader = createEarthLoader({ source: "local" });
  const totals: number[] = [];
  const loading = loader.loadMaps("2k", {
    onProgress: ({ total }) => totals.push(total),
  });
  assert.deepEqual(browser.files(), [...maps].sort());
  browser.respondAll();
  const { land, ocean, surface, lakes, dispose } = await loading;
  assert.deepEqual(totals, [4, 4, 4, 4]);
  for (const [name, map] of Object.entries({ land, ocean, surface, lakes })) {
    assert.match((map.image as unknown as FakeBitmap).file, RegExp(name));
    assert.equal(
      map.colorSpace,
      /land|ocean/.test(name) ? SRGBColorSpace : NoColorSpace,
    );
  }
  dispose();
  assert.ok(browser.bitmaps.every(({ closed }) => closed === 1));

  // The last map fails after the others are ready.
  const second = fakeBrowser();
  const failure = rejection(loader.loadMaps("4k"));
  for (const { file, respond } of second.requests)
    if (file !== "4k/lakes.png") respond();
  await settle();
  second.find("4k/lakes.png").respond(404, "missing");
  assert.ok((await failure) instanceof EarthAssetError);
  assert.equal(second.bitmaps.length, 3);
  assert.ok(second.bitmaps.every(({ closed }) => closed === 1));
});

test("KAN-31 AC5: cancelling stops the requests and frees every resource", async () => {
  const { createEarthLoader } = await loaderModule();
  const dispose = vi.spyOn(Texture.prototype, "dispose");
  const browser = fakeBrowser(["2k/surface.png"]);
  const loader = createEarthLoader({ source: "local" });
  const controller = new AbortController();
  const onProgress = vi.fn();
  const failure = rejection(
    loader.load("2k", { onProgress, signal: controller.signal }),
  );
  for (const file of ["2k/land.webp", "2k/ocean.webp", "terrain.bin"])
    browser.find(file).respond();
  browser.find("2k/surface.png").respond();
  await settle();
  assert.equal(onProgress.mock.calls.length, 3);

  const reason = new Error("the player left");
  controller.abort(reason);
  assert.equal(await failure, reason);
  for (const { file, init } of browser.requests)
    assert.equal(init.signal?.aborted, true, file);
  assert.equal(dispose.mock.calls.length, 2);
  assert.deepEqual(
    browser.bitmaps.map(({ file, closed }) => [file, closed]),
    [
      ["2k/land.webp", 1],
      ["2k/ocean.webp", 1],
    ],
  );
  // The image whose decoding ends after the cancellation is closed too.
  browser.finishDecoding("2k/surface.png");
  await settle();
  assert.equal(browser.bitmaps.length, 3);
  assert.equal(browser.bitmaps[2].closed, 1);
  assert.equal(onProgress.mock.calls.length, 3);

  // A signal that is already cancelled starts nothing.
  const count = browser.requests.length;
  const early = loader.load("2k", { signal: controller.signal });
  assert.equal(await rejection(early), reason);
  assert.equal(browser.requests.length, count);

  // After a successful load the textures belong to the caller.
  const next = new AbortController();
  const second = fakeBrowser();
  const loading = loader.load("2k", { signal: next.signal });
  second.respondAll();
  const layers = await loading;
  next.abort();
  await settle();
  assert.ok(second.bitmaps.every(({ closed }) => closed === 0));
  layers.dispose();
  layers.dispose();
  assert.ok(second.bitmaps.every(({ closed }) => closed === 1));
});

test("KAN-31 AC6: an error names the file and the HTTP status", async () => {
  const { createEarthLoader, EarthAssetError } = await loaderModule();
  const cases: [string, (request: FakeRequest) => void, number | undefined][] =
    [
      ["4k/lakes.png", ({ respond }) => respond(404, "missing"), 404],
      ["terrain.bin", ({ respond }) => respond(429, "wait"), 429],
      ["4k/land.webp", ({ fail }) => fail(new TypeError("offline")), undefined],
      ["4k/surface.png", ({ respond }) => respond(200, "damaged"), 200],
      ["terrain.bin", ({ respond }) => respond(200, "short"), 200],
    ];
  for (const [file, answer, status] of cases) {
    const browser = fakeBrowser();
    const failure = rejection(
      createEarthLoader({ source: "local" }).load("4k"),
    );
    browser.find("4k/ocean.webp").respond();
    await settle();
    answer(browser.find(file));
    const error = await failure;
    assert.ok(error instanceof EarthAssetError, String(error));
    assert.equal(error.file, file);
    assert.equal(error.status, status);
    assert.ok(error.message.includes(file), error.message);
    if (status) assert.ok(error.message.includes(String(status)));
    for (const request of browser.requests)
      assert.equal(request.init.signal?.aborted, true, request.file);
    assert.ok(browser.bitmaps.length > 0);
    assert.ok(browser.bitmaps.every(({ closed }) => closed === 1));
  }
});

test("KAN-31 AC7: a retry requests the same addresses", async () => {
  const { createEarthLoader } = await loaderModule();
  vi.stubEnv("VITE_EARTH_ASSET_SOURCE", "remote");
  vi.stubEnv("VITE_EARTH_ASSET_BASE_URL", "/earth");
  const loader = createEarthLoader();
  const first = fakeBrowser();
  const failure = rejection(loader.load("1k"));
  first.find("1k/land.webp").respond(404, "missing");
  await failure;
  await settle();
  // No other address is tried after the failure.
  assert.equal(first.requests.length, 5);

  vi.stubEnv("VITE_EARTH_ASSET_SOURCE", "local");
  vi.stubEnv("VITE_EARTH_ASSET_BASE_URL", "/other");
  vi.stubEnv("BASE_URL", "/moved/");
  const second = fakeBrowser();
  const loading = loader.load("1k");
  second.respondAll();
  await loading;
  const urls = (browser: typeof first) =>
    browser.requests.map(({ url }) => url);
  assert.deepEqual(urls(second), urls(first));
});

test("KAN-31 AC8: the water layers wait for the first playable frame", async () => {
  const { createEarthLoader } = await loaderModule();
  const browser = fakeBrowser();
  const loader = createEarthLoader({ source: "local" });
  const loading = loader.load("1k");
  browser.respondAll();
  await loading;
  assert.match(String(await rejection(loader.loadWater())), /first frame/i);
  assert.equal(browser.requests.length, 5);

  loader.markFirstFrame();
  const water = loader.loadWater();
  assert.deepEqual(
    browser.requests.slice(5).map(({ url }) => url),
    // The noise has its own operation, see KAN-41 AC3.
    ["wave-a.png", "wave-b.png"].map((file) => prefix + file),
  );
  browser.respondAll();
  await water;
});

test("KAN-41 AC3, AC4: the noise waits for the first frame and fails alone", async () => {
  const { createEarthLoader, EarthAssetError } = await loaderModule();
  const browser = fakeBrowser();
  const loader = createEarthLoader({ source: "local" });
  assert.match(String(await rejection(loader.loadNoise())), /first frame/i);
  assert.equal(browser.requests.length, 0);

  loader.markFirstFrame();
  const loading = loader.loadNoise();
  assert.deepEqual(
    browser.requests.map(({ url }) => url),
    [`${prefix}noise.png`],
  );
  browser.respondAll();
  const { noise } = await loading;
  assert.equal(noise.colorSpace, NoColorSpace);

  // A failed noise does not stop the waves that are loading at the same time.
  const water = loader.loadWater();
  const failure = rejection(loader.loadNoise());
  browser.requests.at(-1)!.respond(404, "missing");
  assert.ok((await failure) instanceof EarthAssetError);
  browser.respondAll();
  assert.ok((await water).waveB instanceof Texture);
});

test("KAN-31 AC9: optional layers, the manifest and licences are not requested", async () => {
  const { createEarthLoader } = await loaderModule();
  const browser = fakeBrowser();
  const loader = createEarthLoader({ source: "local" });
  await settle();
  assert.equal(browser.requests.length, 0);
  const loading = loader.load("4k");
  browser.respondAll();
  await loading;
  loader.markFirstFrame();
  await settle();
  assert.equal(browser.requests.length, 5);
  const water = loader.loadWater();
  browser.respondAll();
  await water;
  await settle();
  assert.equal(browser.requests.length, 7);
  for (const { file } of browser.requests)
    assert.doesNotMatch(file, /manifest|LICENSE|ATTRIB|rivers|cities|night/);
});

test("KAN-56 AC1, AC7: the city list is one separate, checked request", async () => {
  const { createEarthLoader, EarthAssetError } = await loaderModule();
  const browser = fakeBrowser();
  const loader = createEarthLoader({ source: "local" });
  const city = { id: "1", name: "Budapest", country: "HU", lat: 47.5, lon: 19 };
  const answer = async (status: number, body: string) => {
    const loading = loader.loadCities();
    assert.equal(browser.requests.at(-1)!.url, `${prefix}cities/cities.json`);
    browser.requests.at(-1)!.respond(status, body);
    return loading;
  };
  assert.deepEqual(await answer(200, JSON.stringify([city])), [city]);
  for (const [status, body] of [
    [404, "missing"],
    [200, "<!doctype html>"],
    [200, JSON.stringify([{ ...city, lat: 100 }])],
  ] as const) {
    const error = await rejection(answer(status, body));
    assert.ok(error instanceof EarthAssetError);
    assert.equal(error.file, "cities/cities.json");
  }
  assert.equal(browser.requests.length, 4);
});

test("KAN-55 AC1, AC4: the city lights are one separate request", async () => {
  const { createEarthLoader, EarthAssetError } = await loaderModule();
  const browser = fakeBrowser();
  const loader = createEarthLoader({ source: "local" });
  // A list of the cities that fails at the same time does not stop the lights.
  const cities = rejection(loader.loadCities());
  const loading = loader.loadLights();
  assert.deepEqual(
    browser.requests.map(({ url }) => url),
    [`${prefix}cities/cities.json`, `${prefix}night/lights.jpg`],
  );
  browser.requests[0].respond(404, "missing");
  assert.ok((await cities) instanceof EarthAssetError);
  browser.requests[1].respond();
  const { lights, dispose } = await loading;
  assert.equal(lights.colorSpace, NoColorSpace);
  assert.equal(lights.format, RedFormat);
  dispose();
  assert.ok(browser.bitmaps.every(({ closed }) => closed === 1));

  for (const [status, body] of [
    [404, "missing"],
    [200, "damaged"],
  ] as const) {
    const failure = rejection(loader.loadLights());
    browser.requests.at(-1)!.respond(status, body);
    const error = await failure;
    assert.ok(error instanceof EarthAssetError);
    assert.equal(error.file, "night/lights.jpg");
  }
});

test("KAN-49: the rivers are one separate, checked request", async () => {
  const { createEarthLoader, EarthAssetError } = await loaderModule();
  const browser = fakeBrowser();
  const loader = createEarthLoader({ source: "local" });
  const answer = async (status: number, body: string) => {
    const loading = loader.loadRivers();
    assert.equal(
      browser.requests.at(-1)!.url,
      `${prefix}rivers/global.geojson`,
    );
    browser.requests.at(-1)!.respond(status, body);
    return loading;
  };
  const sample = readFileSync(join(root, "tests/fixtures/danube.geojson"));
  const rivers = await answer(200, sample.toString());
  assert.equal(rivers.length, 14);
  assert.equal(rivers[0].name, "Danube");
  for (const [status, body] of [
    [404, "missing"],
    [200, "<!doctype html>"],
    [200, '{"features":[{}]}'],
  ] as const) {
    const error = await rejection(answer(status, body));
    assert.ok(error instanceof EarthAssetError);
    assert.equal(error.file, "rivers/global.geojson");
  }
  assert.equal(browser.requests.length, 4);
});

test("KAN-31 AC10: only a same-origin path is accepted as the base address", async () => {
  const { createEarthLoader } = await loaderModule();
  const browser = fakeBrowser();
  for (const baseUrl of [
    "https://pub-1.r2.dev/earth",
    "//pub-1.r2.dev/earth",
    "/\\pub-1.r2.dev/earth",
    "earth",
    "",
    undefined,
  ])
    assert.throws(
      () => createEarthLoader({ source: "remote", baseUrl }),
      /VITE_EARTH_ASSET_BASE_URL/,
      String(baseUrl),
    );
  assert.throws(
    () => createEarthLoader({ source: "cdn" }),
    /VITE_EARTH_ASSET_SOURCE.*cdn/,
  );
  assert.equal(browser.requests.length, 0);

  const loader = createEarthLoader({
    source: "local",
    baseUrl: "https://pub-1.r2.dev/earth",
  });
  const loading = loader.load("1k");
  browser.respondAll();
  await loading;
  loader.markFirstFrame();
  const water = loader.loadWater();
  browser.respondAll();
  await water;
  for (const { url, init } of browser.requests) {
    assert.ok(url.startsWith(prefix), url);
    assert.equal(init.mode, "same-origin", url);
    assert.equal(init.redirect, "error", url);
  }
});

test("KAN-31 AC12: the loader is documented and its coverage is measured", () => {
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  const guide = read("docs/earth-assets.md").split(
    "\n## The browser loader\n",
  )[1];
  assert.ok(guide, "docs/earth-assets.md must describe the loader");
  for (const text of [
    ...["src/earth/assets.ts", "createEarthLoader", "load(", "onProgress"],
    ...["AbortSignal", "EarthAssetError", "status", "dispose()"],
    ...["markFirstFrame()", "loadWater("],
  ])
    assert.ok(guide.includes(text), text);
  assert.ok(read("vitest.config.ts").includes('"src/earth/assets.ts"'));
});

test("KAN-31: a trailing slash in the base address is ignored", async () => {
  const { createEarthLoader } = await loaderModule();
  const browser = fakeBrowser();
  const loading = createEarthLoader({
    source: "remote",
    baseUrl: "/earth/",
  }).load("1k");
  browser.respondAll();
  await loading;
  for (const { url } of browser.requests)
    assert.ok(url.startsWith(prefix), url);
});

test("KAN-31: terrain samples are read as little-endian", async () => {
  const { createEarthLoader } = await loaderModule();
  const browser = fakeBrowser();
  const loading = createEarthLoader({ source: "local" }).load("1k");
  const bytes = Uint8Array.from(
    { length: terrainBytes },
    (_, i) => 1 + (i % 2),
  );
  browser.find("terrain.bin").respond(200, bytes);
  browser.respondAll();
  const { terrain } = await loading;
  assert.equal(terrain.length, 131_841);
  assert.ok(terrain.every((sample) => sample === 0x0201));
});

test("KAN-31: a missing wave texture keeps the loaded layers", async () => {
  const { createEarthLoader, EarthAssetError } = await loaderModule();
  const browser = fakeBrowser();
  const loader = createEarthLoader({ source: "local" });
  const loading = loader.load("1k");
  browser.respondAll();
  await loading;
  loader.markFirstFrame();
  const failure = rejection(loader.loadWater());
  browser.find("wave-b.png").respond(404, "missing");
  const error = await failure;
  assert.ok(error instanceof EarthAssetError);
  assert.equal(error.file, "wave-b.png");
  assert.equal(browser.bitmaps.length, 4);
  assert.ok(browser.bitmaps.every(({ closed }) => closed === 0));
});

test("KAN-31: two failures report the first one", async () => {
  const { createEarthLoader, EarthAssetError } = await loaderModule();
  const browser = fakeBrowser();
  const failure = rejection(createEarthLoader({ source: "local" }).load("1k"));
  browser.find("1k/ocean.webp").respond(404, "missing");
  browser.find("1k/lakes.png").respond(403, "forbidden");
  const error = await failure;
  assert.ok(error instanceof EarthAssetError);
  assert.equal(error.file, "1k/ocean.webp");
  // Vitest fails the run if the second failure stays unhandled.
  await settle();
});

// --- KAN-36: time limit, waiting time and retry ---

/** The error of a file, as the loading screen reads it. */
interface LoadError {
  file: string;
  status: number | undefined;
  timedOut: boolean;
  retryAfter: number | undefined;
}

test("KAN-36 AC5: 20 seconds without new data stop the loading", async () => {
  vi.useFakeTimers();
  const { createEarthLoader, EarthAssetError } = await loaderModule();
  // No response at all, and a response that stops in the middle.
  for (const started of [false, true]) {
    const browser = fakeBrowser();
    const failure = rejection(
      createEarthLoader({ source: "local" }).load("2k"),
    );
    for (const { file, respond } of browser.requests)
      if (file !== "2k/lakes.png") respond();
      else if (started)
        respond(
          200,
          new ReadableStream({
            start: (body) => body.enqueue(new Uint8Array(1)),
          }),
        );
    let stopped = false;
    void failure.then(() => (stopped = true));
    await vi.advanceTimersByTimeAsync(19_900);
    assert.equal(stopped, false);
    await vi.advanceTimersByTimeAsync(200);
    const error = await failure;
    assert.ok(error instanceof EarthAssetError);
    const { file, timedOut } = error as unknown as LoadError;
    assert.deepEqual([file, timedOut], ["2k/lakes.png", true]);
    assert.ok(browser.requests.every(({ init }) => init.signal?.aborted));
    assert.equal(browser.bitmaps.length, 3);
    assert.ok(browser.bitmaps.every(({ closed }) => closed === 1));
  }
});

test("KAN-36 AC5: a slow download that keeps arriving succeeds", async () => {
  vi.useFakeTimers();
  const { createEarthLoader } = await loaderModule();
  const browser = fakeBrowser();
  let body!: ReadableStreamDefaultController<Uint8Array>;
  const loading = createEarthLoader({ source: "local" }).load("2k");
  for (const { file, respond } of browser.requests)
    if (file !== "2k/lakes.png") respond();
    else respond(200, new ReadableStream({ start: (c) => void (body = c) }));
  // 75 seconds in total, with 15 seconds between two parts.
  for (const letter of "lakes") {
    await vi.advanceTimersByTimeAsync(15_000);
    body.enqueue(new TextEncoder().encode(letter));
  }
  body.close();
  await vi.advanceTimersByTimeAsync(0);
  const { lakes } = await loading;
  // The parts are joined in the right order.
  assert.equal((lakes.image as unknown as FakeBitmap).file, "lakes");
  // No timer is left behind.
  assert.equal(vi.getTimerCount(), 0);
});

test("KAN-36 AC6: Retry-After gives the waiting time of a 429", async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 28, 10, 0, 0) });
  const { createEarthLoader } = await loaderModule();
  const cases: [string | undefined, number][] = [
    ["5", 5],
    ["Mon, 28 Dec 2026 10:00:45 GMT", 45],
    [undefined, 30],
    ["soon", 30],
    ["-5", 30],
    ["3600", 300],
    ["Tue, 29 Dec 2026 10:00:00 GMT", 300],
  ];
  for (const [header, seconds] of cases) {
    const headers =
      header === undefined ? undefined : { "Retry-After": header };
    vi.stubGlobal("fetch", async () =>
      Promise.resolve(new Response("wait", { status: 429, headers })),
    );
    const error = (await rejection(
      createEarthLoader({ source: "local" }).load("1k"),
    )) as LoadError;
    assert.deepEqual(
      [error.status, error.retryAfter, error.timedOut],
      [429, seconds, false],
      String(header),
    );
  }
});

test("KAN-36: the picture comes from the application folder", async () => {
  const { createEarthLoader } = await loaderModule();
  const browser = fakeBrowser();
  const loading = createEarthLoader({
    source: "local",
    appBase: "/game/",
  }).loadPicture();
  browser.requests[0].respond(200, "picture");
  const { picture, dispose } = await loading;
  assert.deepEqual(
    browser.requests.map(({ url }) => url),
    ["/game/earth.png"],
  );
  assert.equal(picture.colorSpace, SRGBColorSpace);
  // The picture has a colour profile, and its colours would change without it.
  assert.equal(browser.bitmaps[0].options.colorSpaceConversion, "default");
  dispose();
  assert.equal(browser.bitmaps[0].closed, 1);
});

test("KAN-36 AC9: the failure, the time limit and 429 are documented", () => {
  const screen = readFileSync(join(root, "docs/loading-screen.md"), "utf8");
  for (const topic of ["Retry", "429", "20 seconds", "showFailure"])
    assert.ok(screen.includes(topic), `docs/loading-screen.md: ${topic}`);
  assert.doesNotMatch(screen, /There is no retry yet/);
  const assets = readFileSync(join(root, "docs/earth-assets.md"), "utf8");
  for (const topic of ["timedOut", "retryAfter", "Retry-After", "loadPicture"])
    assert.ok(assets.includes(topic), `docs/earth-assets.md: ${topic}`);
  assert.doesNotMatch(assets, /The loader has no timeout/);
});

// --- KAN-37: the two real masks of the browser tests ---

test("KAN-37 AC7: the test masks are unchanged files of the locked package", () => {
  // Copied from the manifest of this version; see docs/earth-surface.md.
  const masks = {
    "lakes-4k.png": [
      "4k/lakes.png",
      "d0863ce92c7fb143b05d71f2c30f7ed72f3651c6653aee226b46df892a320874",
    ],
    "surface-1k.png": [
      "1k/surface.png",
      "f124e4aae3cf2265a61396a3fb61bbbfc9530388c987c087d725d9ab39ab0103",
    ],
  };
  const folder = join(root, "e2e/fixtures/earth-masks");
  const lock = JSON.parse(
    readFileSync(join(root, "earth-assets.lock.json"), "utf8"),
  ) as { version: string };
  assert.equal(lock.version, "v1.3.0", "replace the masks and their hashes");
  for (const [name, [, hash]] of Object.entries(masks))
    assert.equal(
      createHash("sha256")
        .update(readFileSync(join(folder, name)))
        .digest("hex"),
      hash,
      name,
    );
  assert.match(
    readFileSync(join(folder, "LICENSE"), "utf8"),
    /MIT License[\s\S]*Sebastian Lague/,
  );
  const readme = readFileSync(join(folder, "README.md"), "utf8");
  for (const [name, [source]] of Object.entries(masks))
    assert.ok(readme.includes(name) && readme.includes(source), name);

  // The developer's own package, if there is one, must have the same hashes.
  const manifest = join(
    root,
    `local-assets/earth-${lock.version}/manifest.json`,
  );
  if (!existsSync(manifest)) return;
  const { files } = JSON.parse(readFileSync(manifest, "utf8")) as {
    files: { path: string; sha256: string }[];
  };
  for (const [source, hash] of Object.values(masks))
    assert.equal(files.find(({ path }) => path === source)?.sha256, hash);
});

const detailFiles = ["terrain-1024x512.bin", "terrain-normal-4096x2048.webp"];
const detailBytes = 1025 * 513 * 2;

test("G-21: only the detail load requests the two detail files", async () => {
  const { createEarthLoader } = await loaderModule();
  const loader = createEarthLoader({ source: "local" });
  const startup = fakeBrowser();
  const start = loader.load("4k");
  startup.respondAll();
  await start;
  assert.ok(!startup.files().some((file) => detailFiles.includes(file)));

  const browser = fakeBrowser();
  const loading = loader.loadTerrainDetail();
  assert.deepEqual(browser.files(), detailFiles);
  browser.find(detailFiles[0]).respond(200, new Uint8Array(detailBytes));
  browser.find(detailFiles[1]).respond();
  const { samples, normals, dispose } = await loading;
  assert.equal(samples.length, 1025 * 513);
  assert.equal(normals.colorSpace, NoColorSpace);
  dispose();
  assert.ok(browser.bitmaps.every(({ closed }) => closed === 1));
});

test("G-21: a missing or damaged detail file rejects and frees the other", async () => {
  const { createEarthLoader, EarthAssetError } = await loaderModule();
  const loader = createEarthLoader({ source: "local" });
  for (const [status, body] of [
    [404, "missing"],
    [200, "short"],
  ] as const) {
    const browser = fakeBrowser();
    const failure = rejection(loader.loadTerrainDetail());
    browser.find(detailFiles[1]).respond();
    await settle();
    browser.find(detailFiles[0]).respond(status, body);
    const error = await failure;
    assert.ok(error instanceof EarthAssetError, String(error));
    assert.equal(error.file, detailFiles[0]);
    assert.ok(browser.bitmaps.every(({ closed }) => closed === 1));
  }
});

test("G-24: the tiles of a level are optional but all belong together", () => {
  /** Adds tile files to the package; `change` can leave one out or damage it. */
  const add = (
    project: string,
    change?: (files: Map<string, Buffer>) => void,
  ) => {
    const files = new Map<string, Buffer>();
    for (let row = 0; row < 8; row++)
      for (let column = 0; column < 16; column++) {
        const [grid, normal] = tileFiles("8k", row, column);
        files.set(grid, Buffer.alloc(129 * 129 * 2, 3));
        files.set(normal, Buffer.from(normal));
      }
    change?.(files);
    writePackage(project, (manifest) => {
      for (const [path, data] of files) {
        put(join(project, defaultPackage, path), data);
        manifest.files.push({ path, bytes: data.length, sha256: sha256(data) });
      }
    });
  };
  withProject((project) => {
    add(project);
    assertPasses(check(project, ["--local"]));
  });
  withProject((project) => {
    add(project, (files) => files.delete("terrain-tiles/8k/4-2.webp"));
    assertFails(check(project, ["--local"]), "terrain-tiles/8k/4-2.webp");
  });
  withProject((project) => {
    add(project, (files) =>
      files.set("terrain-tiles/8k/0-0.bin", Buffer.alloc(8, 1)),
    );
    assertFails(check(project, ["--local"]), "terrain-tiles/8k/0-0.bin", 33282);
  });
});

test("G-24: a tile loads both files or none", async () => {
  const { createEarthLoader } = await loaderModule();
  const loader = createEarthLoader({ source: "local" });
  const files = tileFiles("16k", 2, 3);

  const browser = fakeBrowser();
  const loading = loader.loadTile("16k", 2, 3);
  assert.deepEqual(browser.files(), files);
  browser.find(files[0]).respond(200, new Uint8Array(257 * 257 * 2));
  browser.find(files[1]).respond();
  const { samples, normals, dispose } = await loading;
  assert.equal(samples.length, 257 * 257);
  assert.equal(normals.colorSpace, NoColorSpace);
  dispose();
  assert.ok(browser.bitmaps.every(({ closed }) => closed === 1));

  const other = fakeBrowser();
  const failure = rejection(loader.loadTile("8k", 0, 0));
  other.find(tileFiles("8k", 0, 0)[1]).respond();
  await settle();
  other.find(tileFiles("8k", 0, 0)[0]).respond(200, "short");
  assert.ok((await failure) instanceof Error);
  assert.ok(other.bitmaps.every(({ closed }) => closed === 1));
});

test("G-21: the detail files are optional but belong together", () => {
  /** Adds the named files with the given size to the package and its manifest. */
  const add = (project: string, files: [string, number][]) => {
    writePackage(project, (manifest) => {
      for (const [path, bytes] of files) {
        const data = Buffer.alloc(bytes, 3);
        put(join(project, defaultPackage, path), data);
        manifest.files.push({ path, bytes, sha256: sha256(data) });
      }
    });
    const raw = readFileSync(join(project, defaultPackage, "manifest.json"));
    put(
      join(project, lockName),
      JSON.stringify({ version: "v1.3.0", manifestSha256: sha256(raw) }),
    );
  };
  withProject((project) => {
    add(project, [
      [detailFiles[0], detailBytes],
      [detailFiles[1], 8],
    ]);
    assertPasses(check(project, ["--local"]));
  });
  withProject((project) => {
    add(project, [[detailFiles[1], 8]]);
    assertFails(check(project, ["--local"]), detailFiles[0]);
  });
  withProject((project) => {
    add(project, [
      [detailFiles[0], 100],
      [detailFiles[1], 8],
    ]);
    assertFails(check(project, ["--local"]), detailFiles[0], detailBytes);
  });
});

test("G-23: a higher level is optional but must be complete", () => {
  const eight = ["8k/land.webp", "8k/surface.png", "8k/lakes.png"];
  const sixteen = ["land", "surface", "lakes"].flatMap((name) => {
    const type = name === "land" ? "webp" : "png";
    return [`16k/${name}-west.${type}`, `16k/${name}-east.${type}`];
  });
  const ocean = "8k/ocean.webp";
  /** Checks a package that also lists the given files. */
  const checkWith = (paths: string[], verify: (result: never) => void) =>
    withProject((project) => {
      writePackage(project, (manifest) => {
        for (const path of paths) {
          const data = Buffer.from(path);
          put(join(project, defaultPackage, path), data);
          manifest.files.push({
            ...{ path, bytes: data.length, sha256: sha256(data) },
          });
        }
      });
      const raw = readFileSync(join(project, defaultPackage, "manifest.json"));
      put(
        join(project, lockName),
        JSON.stringify({ version: "v1.3.0", manifestSha256: sha256(raw) }),
      );
      verify(check(project, ["--local"]) as never);
    });
  checkWith([...eight, ocean], assertPasses);
  checkWith([...sixteen, ocean], assertPasses);
  checkWith([...eight, ...sixteen, ocean], assertPasses);
  checkWith(eight, (result) => assertFails(result, ocean));
  checkWith([...sixteen.slice(1), ocean], (result) =>
    assertFails(result, sixteen[0]),
  );
});

test("G-23: 8K and 16K request their files; a held ocean is not requested again", async () => {
  const { createEarthLoader } = await loaderModule();
  const loader = createEarthLoader({ source: "local" });

  const eight = fakeBrowser();
  const progress: number[] = [];
  const first = loader.loadMaps("8k", {
    onProgress: ({ total }) => progress.push(total),
  });
  eight.respondAll();
  const maps8 = await first;
  assert.deepEqual(eight.files(), [
    ...["8k/lakes.png", "8k/land.webp", "8k/ocean.webp", "8k/surface.png"],
  ]);
  assert.deepEqual(progress, [4, 4, 4, 4]);
  assert.equal(maps8.landEast, undefined);

  const sixteen = fakeBrowser();
  const second = loader.loadMaps("16k", { ocean: maps8.ocean });
  sixteen.respondAll();
  const maps16 = await second;
  assert.deepEqual(sixteen.files(), [
    ...["16k/lakes-east.png", "16k/lakes-west.png", "16k/land-east.webp"],
    ...["16k/land-west.webp", "16k/surface-east.png", "16k/surface-west.png"],
  ]);
  assert.equal(maps16.ocean, maps8.ocean);
  const file = (map?: Texture) => (map?.image as { file: string }).file;
  assert.equal(file(maps16.land), "16k/land-west.webp");
  assert.equal(file(maps16.landEast), "16k/land-east.webp");
  assert.equal(file(maps16.surfaceEast), "16k/surface-east.png");
  assert.equal(file(maps16.lakesEast), "16k/lakes-east.png");

  // The old set leaves the shared ocean to the new one, which frees it at the end.
  const closed = (name: string) =>
    [...eight.bitmaps, ...sixteen.bitmaps]
      .filter((bitmap) => bitmap.file === name)
      .reduce((sum, bitmap) => sum + bitmap.closed, 0);
  maps8.dispose(maps8.ocean);
  assert.equal(closed("8k/land.webp"), 1);
  assert.equal(closed("8k/ocean.webp"), 0);
  maps16.dispose();
  assert.equal(closed("8k/ocean.webp"), 1);
  assert.equal(closed("16k/lakes-east.png"), 1);
});

test("G-23: the manifest is read after the first frame, and a failure offers nothing", async () => {
  const { createEarthLoader } = await loaderModule();
  const loader = createEarthLoader({ source: "local" });
  await assert.rejects(loader.loadAvailability(), /first frame/);
  loader.markFirstFrame();
  vi.spyOn(console, "warn").mockImplementation(() => {});

  const good = fakeBrowser();
  const reading = loader.loadAvailability();
  good.find("manifest.json").respond(
    200,
    JSON.stringify({
      version: "v1.3.0",
      files: [{ path: "night/lights-8k.jpg", bytes: 5 }],
    }),
  );
  assert.deepEqual([...(await reading).nights], ["night/lights-8k.jpg"]);

  for (const [status, body] of [
    [404, ""],
    [200, "not JSON"],
  ] as const) {
    const bad = fakeBrowser();
    const failed = loader.loadAvailability();
    bad.find("manifest.json").respond(status, body);
    assert.equal((await failed).nights.size, 0);
  }
});

test("G-23: the night map to load can be chosen", async () => {
  const { createEarthLoader } = await loaderModule();
  const browser = fakeBrowser();
  const loading = createEarthLoader({ source: "local" }).loadLights(
    {},
    "night/lights-8k.jpg",
  );
  browser.respondAll();
  await loading;
  assert.deepEqual(browser.files(), ["night/lights-8k.jpg"]);
});
