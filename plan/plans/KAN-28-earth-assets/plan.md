Spec: plan/spec/KAN-28/spec.md
Execution: subagents (feladatonként egy új megvalósító és egy átnéző subagent, sorban, párhuzamosítás nélkül)

# KAN-28 megvalósítás: Validate Earth Asset Packages

## Hatáselemzés (graphify)

- `scripts` (`package.json`): két új bejegyzés, a meglévők nem változnak. A
  `quality-hooks.test.ts`, `branch-hooks.test.ts` és `commit-message.test.ts`
  a `package.json` másolatával dolgozik. Alacsony kockázat.
- `check-coverage-ratchet.mjs` és `coverage-ratchet.test.ts`: csak minták, nem
  változnak.
- `src/`: érintetlen. A feladatok nem módosítanak god node-ot, és nincs magas
  kockázatú feladat.
- A `vitest.config.ts` coverage listája nem bővül: a szkript külön folyamatban
  fut, a V8 provider nem méri.

## Szabályok minden subagentnek

- Kódkeresés előtt `graphify query "<kérdés>"`, nyers fájlt csak a gráf által
  megtalált részeknél olvass. Kódmódosítás után `graphify update .`.
- Előbb a teszt (piros), utána a kód (zöld). Új függvényhez angol komment: cél,
  bemenet, visszatérési érték.
- Az `.mjs` fájlokhoz az ESLint nem ad Node-globálisokat: a `process`, a `log` és
  az `error` importból jön, mint a `check-coverage-ratchet.mjs` fájlban.
- Az átnéző a specet és a feladat diffjét veti össze, és maga is lefuttatja az
  ellenőrző parancsot. A következő feladat csak a hibái javítása után indul.
- Commit csak a fejlesztő kérésére, `feature/<név>` ágon (a `develop` tiltott).

## Rögzített kimeneti szerződés

- Siker, `--local`: `Verified 22 files`, majd felbontásonként egy sor:
  `1k: <összeg> bytes`, `2k: …`, `4k: …`, ezreselválasztó nélkül (stdout).
- Hiba: a stderren `Earth asset check failed:` kezdet, benne a fájl vagy mező
  neve, eltérésnél `expected <elvárt>, received <tényleges>`.
- Hibás kapcsoló: a stderren `Usage:` kezdetű sor.

## 1. AC-tesztek (piros) — kész

**Fájl:** új `tests/earth-assets.test.ts`, az alábbi tartalommal.

**Kritériumok:** AC1–AC11.

**Piros:** mind a 11 teszt elbukik, mert nincs lockfájl, szkript, npm parancs és
dokumentáció. **Zöld:** a 2–5. feladat végére mind sikeres.

```ts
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
```

**Ellenőrzés:** `npx vitest run tests/earth-assets.test.ts` (11 piros),
`npm run typecheck`, `npx eslint tests/earth-assets.test.ts`,
`npx prettier --check tests/earth-assets.test.ts`.

## 2. Verziórögzítés és `--lock-only` mód — kész

**Fájlok:** új `earth-assets.lock.json`, új `scripts/check-earth.mjs`,
`package.json`, `tests/earth-assets.test.ts`.

**Változás:**

- A lockfájl a specben rögzített két értékkel.
- A szkript kapcsolókezelése, a lock beolvasása és formátumának ellenőrzése, az
  egységes hibakiírás és kilépési kód. A `--local` ebben a feladatban még
  „nem támogatott” hibával áll le, sikert nem jelezhet.
- A `check:earth` és a `check:earth:lock` parancs a `scripts` objektumban.

**Kritériumok:** AC1, AC2, AC10, az AC11 parancsai.

**Tesztek:** `AC1`, `AC2`, `AC10` zöld. Kis teszt:

- `lock-only ignores the package setting`: nem létező `EARTH_LOCAL_DIR` és
  érvényes lock → 0-s kód.

**Ellenőrzés:** `npx vitest run tests/earth-assets.test.ts -t "AC1:|AC2:|AC10:|lock-only"`,
`npm run check:earth:lock`, lint és formátum a módosított fájlokon.

## 3. Csomag helye és a manifest ellenőrzése — kész

**Fájlok:** `scripts/check-earth.mjs`, `tests/earth-assets.test.ts`.

**Változás:**

- A könyvtár feloldása a spec sorrendjében. A `.env.development.local`
  értelmezése a Node.js beépített `util.parseEnv` függvényével, új függőség
  nélkül. A hiányzó `.env.development.local` nem hiba.
- A nyers manifest hashének ellenőrzése, majd a JSON, a `version`, a
  `schemaVersion`, a `files` tömb, a bejegyzések, a 16 szükséges fájl és a
  `terrain.bin` bejegyzett méretének vizsgálata.
- A `--local` a fájlok ellenőrzéséig (4. feladat) továbbra sem jelez sikert.

**Kritériumok:** AC3 és AC8 hibaágai, AC4.

**Tesztek:** `AC4` zöld. Az `AC3` és az `AC8` a sikeres ág miatt a 4. feladatig
piros marad. Kis tesztek:

- `rejects invalid manifest entries`: `bytes` = `-1`, `1.5`, `"10"`, illetve
  `sha256` = 63 karakter → hiba a bejegyzés `path` értékével. Üres `path` →
  hiba `path` szöveggel.
- `rejects malformed manifest structure`: egyező hashű `{`, illetve
  `files: {}` → hiba `manifest.json`, illetve `files` szöveggel.

**Ellenőrzés:** `npx vitest run tests/earth-assets.test.ts -t "AC4:|rejects"`,
lint és formátum a módosított fájlokon.

## 4. Fájlok ellenőrzése és méretösszesítés — kész

**Fájlok:** `scripts/check-earth.mjs`, `tests/earth-assets.test.ts`.

**Változás:**

- Minden felsorolt fájl létezése, a feloldott valódi útvonal csomagon belülisége,
  a méret, majd a SHA-256. A hibák összegyűjtése és közös kiírása.
- Siker esetén a fájlszám és a három méretösszeg kiírása.

**Kritériumok:** AC3, AC5, AC6, AC7, AC8, AC9.

**Tesztek:** `AC3`, `AC5`–`AC9` zöld. Kis tesztek:

- `rejects a symlink that leaves the package`: a `noise.png` azonos tartalmú
  külső fájlra mutat → hiba `noise.png` névvel.
- `ignores unlisted files`: egy plusz `notes.txt` a csomagban → 0-s kód.

**Ellenőrzés:** `npx vitest run tests/earth-assets.test.ts` (csak az `AC11` piros),
lint és formátum a módosított fájlokon, valamint a valódi csomaggal
`npm run check:earth`: 0-s kód, `Verified 22 files`, `1k: 662042 bytes`,
`2k: 1519264 bytes`, `4k: 4300449 bytes`.

## 5. Fejlesztői dokumentáció (angolul) — kész

**Fájlok:** új `docs/earth-assets.md`, `README.md`.

**Változás:**

- `docs/earth-assets.md`: a két parancs, a lock mezői, a csomag helyének
  feloldása, az ellenőrzés lépései, a gyakori hibák és a kézi verzióváltás.
- `README.md`, „Checks” szakasz: rövid bekezdés a két paranccsal és a részletes
  leírás linkjével. A fájlban most feloldatlan merge-jelölők vannak
  (`<<<<<<< Updated upstream`), ezekhez ez a feladat nem nyúl.

**Kritériumok:** AC11.

**Tesztek:** `AC11` zöld. A leírás tartalmát az átnéző veti össze a szkripttel.

**Ellenőrzés:** `npx vitest run tests/earth-assets.test.ts` (minden zöld),
`npx prettier --check README.md docs/earth-assets.md`.

## 6. Záró ellenőrzés — kész

**Fájlok:** nincs új módosítás, csak a talált hibák javítása.

**Kritériumok:** AC1–AC11.

**Ellenőrzés:** `npx vitest run tests/earth-assets.test.ts`, `npm run lint`,
`npm run typecheck`, `npm run format:check`, `npm run check:earth:lock`,
`npm run check:earth`, `graphify update .`. A jelentés minden kritériumhoz
megadja a tesztet és a tényleges eredményt.

## Lefedettség

| AC   | Feladat | Teszt vagy bizonyíték                                        |
| ---- | ------- | ------------------------------------------------------------ |
| AC1  | 1, 2    | `AC1: …` + `npm run check:earth` a valódi csomaggal          |
| AC2  | 1, 2    | `AC2: …`, `lock-only ignores the package setting`            |
| AC3  | 1, 3, 4 | `AC3: …`, `rejects …` tesztek + `npm run check:earth`        |
| AC4  | 1, 3    | `AC4: …` + `npm run check:earth`                             |
| AC5  | 1, 4    | `AC5: …` + `npm run check:earth`                             |
| AC6  | 1, 4    | `AC6: …`                                                     |
| AC7  | 1, 4    | `AC7: …`, `ignores unlisted files` + `npm run check:earth`   |
| AC8  | 1, 3, 4 | `AC8: …`                                                     |
| AC9  | 1, 4    | `AC9: …`                                                     |
| AC10 | 1, 2    | `AC10: …`                                                    |
| AC11 | 1, 2, 5 | `AC11: …` + `lint`, `typecheck`, `format:check` a 6. pontban |

## Graphify queries

- 1\. feladat: `graphify explain "coverage-ratchet.test.ts"`
- 2\. feladat: `graphify query "earth assets manifest lock validation check script"`,
  `graphify explain "scripts"`
- 3–4. feladat: `graphify explain "06-fold-betoltes"`
- 5\. feladat: `graphify query "tests reading package.json scripts and README"`
- 6\. feladat: `graphify query "npm scripts vitest config eslint CI workflow"`
