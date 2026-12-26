// Behaviour tests for scripts/check-earth.mjs. Each run uses a temporary project
// with a small generated package, so the real Earth package is not needed.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const checker = join(root, "scripts/check-earth.mjs");
const lockName = "earth-assets.lock.json";
const defaultPackage = "public/assets/earth-v1.3.0";
const terrainBytes = 263_682;

type Entry = { path: string; bytes: number; sha256: string };
type Manifest = { version: string; schemaVersion: number; files: Entry[] };
type RunOptions = { env?: Record<string, string>; nodeArgs?: string[] };

const sha256 = (data: string | Buffer) =>
  createHash("sha256").update(data).digest("hex");

/** The 16 layers that every manifest must list. */
const requiredFiles = [
  ...["1k", "2k", "4k"].flatMap((resolution) =>
    ["land.webp", "ocean.webp", "surface.png", "lakes.png"].map(
      (name) => `${resolution}/${name}`,
    ),
  ),
  "terrain.bin",
  "wave-a.png",
  "wave-b.png",
  "noise.png",
];

/** Contents of the 22 fixture files: 16 required and 6 optional layers. */
function packageFiles(): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  for (const [resolution, bytes] of [
    ["1k", 10],
    ["2k", 20],
    ["4k", 40],
  ] as const) {
    for (const name of ["land.webp", "ocean.webp", "surface.png", "lakes.png"])
      files.set(`${resolution}/${name}`, Buffer.alloc(bytes, name));
  }
  files.set("terrain.bin", Buffer.alloc(terrainBytes, 1));
  for (const path of [
    "wave-a.png",
    "wave-b.png",
    "noise.png",
    "rivers/global.geojson",
    "rivers/danube.geojson",
    "cities/cities.json",
    "night/lights.jpg",
    "LICENSE",
    "ATTRIBUTIONS.md",
  ])
    files.set(path, Buffer.from(path));
  return files;
}

/** Writes a file and creates its parent folders. */
function put(path: string, data: string | Buffer) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}

/** Runs the callback in a temporary project folder, then removes the folder. */
function withProject(run: (project: string) => void) {
  const project = mkdtempSync(join(tmpdir(), "earth-assets-"));
  try {
    run(project);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
}

/** Creates a valid package and a matching lock; `change` can alter the manifest. */
function writePackage(project: string, change?: (manifest: Manifest) => void) {
  const files = packageFiles();
  for (const [path, data] of files)
    put(join(project, defaultPackage, path), data);
  const manifest: Manifest = {
    version: "v1.3.0",
    schemaVersion: 1,
    files: [...files].map(([path, data]) => ({
      path,
      bytes: data.length,
      sha256: sha256(data),
    })),
  };
  change?.(manifest);
  const raw = JSON.stringify(manifest, null, 2);
  put(join(project, defaultPackage, "manifest.json"), raw);
  put(
    join(project, lockName),
    JSON.stringify({ version: "v1.3.0", manifestSha256: sha256(raw) }),
  );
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
});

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
