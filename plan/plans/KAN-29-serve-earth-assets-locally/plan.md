Spec: plan/spec/KAN-29-serve-earth-assets-locally/spec.md
Execution: inline (minden feladat a fő munkamenetben, sorban, egy átnézéssel a végén)

# KAN-29 megvalósítás: Serve Earth Assets Locally

## Hatáselemzés (graphify)

- `check-earth.mjs`: a `readManifest()` és a `resolvePackageFolder()` egyetlen
  hívója a `main()`. A kiemelésüket a KAN-28 tesztjei védik. **Közepes kockázat**,
  mert két közösséget (szkript és Vite) köt össze.
- `package.json`: egy új parancs. A hook-tesztek a fájl másolatával dolgoznak, a
  meglévő parancsok nem változnak. Alacsony kockázat.
- `vite.config.ts`: **magas kockázat**, mert minden `vite` futásra hat: dev,
  build, előnézet és a Playwright `smoke` szervere. A Vitest nem olvassa, mert a
  `vitest.config.ts` elsőbbséget élvez.
- `tsconfig.json`: a `scripts/*.ts` és a `vite.config.ts` is típusellenőrzést kap,
  így a hibájuk a buildet is megállítja.
- `src/`: érintetlen. A feladatok nem módosítanak god node-ot (`start()`,
  `createClouds()` stb.).

## Szabályok

- Kódkeresés előtt `graphify query "<kérdés>"`, kódmódosítás után
  `graphify update .`.
- Előbb a teszt (piros), utána a kód (zöld). Új fájlhoz és függvényhez angol
  komment: cél, bemenet, visszatérési érték.
- Új függőség nem kell. Commit csak a fejlesztő kérésére.

## Kísérlettel igazolt tények

A repón kívüli másolatban, Vite 8.4.2-vel kipróbálva:

- A plugin által közvetlenül a hookban regisztrált middleware megelőzi a Vite HTML
  tartalékválaszát dev és előnézeti módban is.
- A `server.fs.deny` megadása **felülírja** az alaplistát, a `configResolved`
  hookban pedig már hatástalan. A `config` hookban kell megadni, a Vite
  alapértékeivel együtt. Ezek a `resolveConfig({ configFile: false }, "serve")`
  eredményéből olvashatók ki, így nem kell őket lemásolni.
- Az URL-t nyers szövegként kell vizsgálni. A `new URL()` feloldja a `..` részt, és
  a kérés a Vite-hoz jutna 404 helyett.
- Az alábbi tesztek a kiinduló kódon pirosak (az 1. feladatban jelölt kivételekkel),
  egy eldobott prototípussal pedig mind zöldek voltak. A `tsc` és az ESLint is
  hibátlan rájuk.

## 1. AC-tesztek (piros) — kész

**Kritériumok:** AC1–AC15.

**Fájlok:**

- Új `tests/earth-fixture.ts`: a KAN-28 tesztjének mintacsomagja közös fájlban, az
  új alapkönyvtárral.
- `tests/earth-assets.test.ts`: a `sha256`, `requiredFiles`, `packageFiles`, `put`,
  `writePackage`, `lockName`, `defaultPackage`, `terrainBytes`, `Entry` és
  `Manifest` innen törlődik, és a közös fájlból importálja. A tesztek törzse nem
  változik.
- Új `tests/earth-server.test.ts`: AC1–AC8 és AC10–AC15.
- `tests/build-env.test.ts`: AC9. A meglévő KAN-17 teszt megmarad.

**Piros:**

- Az `earth-server.test.ts` mind a 14 tesztje elbukik, mert nincs `vite.config.ts`,
  `preview` parancs, minta és leírás.
- Az `earth-assets.test.ts` 11 tesztje elbukik, mert a szkript még a
  `public/assets/` mappát keresi. Ez az AC15 része.
- Az AC9 tesztje csomag nélküli klónban már most is zöld: egy meglévő tulajdonságot
  véd. Ahol a `public/assets/earth-...` létezik, ott piros, mert a csomag a
  `dist`-be kerül.

**Zöld:** a 2–6. feladat végére minden teszt sikeres.

**Ellenőrzés:** `npx vitest run tests/earth-server.test.ts tests/earth-assets.test.ts tests/build-env.test.ts`,
`npx eslint tests`, `npm run typecheck`.

`tests/earth-fixture.ts`:

```ts
// Shared fixture of the Earth asset tests: a small generated package and its lock.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const lockName = "earth-assets.lock.json";
export const defaultPackage = "local-assets/earth-v1.3.0";
export const terrainBytes = 263_682;

export type Entry = { path: string; bytes: number; sha256: string };
export type Manifest = {
  version: string;
  schemaVersion: number;
  files: Entry[];
};

export const sha256 = (data: string | Buffer) =>
  createHash("sha256").update(data).digest("hex");

/** The 16 layers that every manifest must list. */
export const requiredFiles = [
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
export function packageFiles(): Map<string, Buffer> {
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
export function put(path: string, data: string | Buffer) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}

/**
 * Creates a valid package and a matching lock; `change` can alter the manifest.
 * The folder is relative to the project.
 */
export function writePackage(
  project: string,
  change?: (manifest: Manifest) => void,
  folder = defaultPackage,
) {
  const files = packageFiles();
  for (const [path, data] of files) put(join(project, folder, path), data);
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
  put(join(project, folder, "manifest.json"), raw);
  put(
    join(project, lockName),
    JSON.stringify({ version: "v1.3.0", manifestSha256: sha256(raw) }),
  );
}
```

`tests/earth-server.test.ts`:

```ts
// Behaviour tests for the local Earth asset server. Every test starts the real
// Vite command with the project's vite.config.ts in a separate process, in a
// temporary project with a small generated package.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { request } from "node:http";
import { createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import {
  defaultPackage,
  packageFiles,
  put,
  writePackage,
} from "./earth-fixture.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const viteBin = join(root, "node_modules/vite/bin/vite.js");
const configFile = join(root, "vite.config.ts");
const sample = join(root, "e2e/fixtures/earth");
const base = "/earth/v1.3.0";
const sourceName = "VITE_EARTH_ASSET_SOURCE";
const timeout = 120_000;

type Command = "dev" | "preview";
type Env = Record<string, string>;
type Options = { env?: Env; args?: string[]; cwd?: string };
type Reply = {
  status: number;
  type: string;
  headers: Record<string, unknown>;
  body: Buffer;
};
type Server = {
  get: (path: string, method?: string) => Promise<Reply>;
  output: () => string;
};

/** Runs the callback in a temporary project with a page, a package and a lock. */
async function withProject(run: (project: string) => Promise<void>) {
  const project = realpathSync(mkdtempSync(join(tmpdir(), "earth-server-")));
  try {
    put(join(project, "index.html"), "<!doctype html><title>App</title>");
    put(join(project, "public/earth.png"), "old earth");
    writePackage(project);
    await run(project);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
}

/** The caller's environment without the Earth settings, plus the given values. */
function cleanEnv(env: Env = {}): NodeJS.ProcessEnv {
  const clean: NodeJS.ProcessEnv = { ...process.env };
  for (const name of ["EARTH_LOCAL_DIR", sourceName, "NODE_ENV", "VITEST"])
    delete clean[name];
  return { ...clean, NO_COLOR: "1", ...env };
}

/** Writes a preload script that logs and refuses every non-local connection. */
function writeBlocker(folder: string) {
  const script = join(folder, "block-network.mjs");
  const log = join(folder, "network.log");
  writeFileSync(log, "");
  writeFileSync(
    script,
    `import net from "node:net";
import { appendFileSync } from "node:fs";
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const options = typeof first === "object" ? first : { host: args[1] };
  const host = options.host ?? "localhost";
  if (options.path || ["localhost", "127.0.0.1", "::1"].includes(host))
    return connect.apply(this, args);
  appendFileSync(${JSON.stringify(log)}, host + "\\n");
  throw new Error("Blocked connection to " + host);
};
`,
  );
  return { script, log };
}

/** Runs a Vite command that must end by itself; a hanging server is killed. */
function runVite(project: string, args: string[], env?: Env) {
  return spawnSync(
    process.execPath,
    [viteBin, ...args, "--config", configFile],
    { cwd: project, encoding: "utf8", env: cleanEnv(env), timeout: 30_000 },
  );
}

/** Asks the system for a port that is free now. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });
}

/** Sends the path unchanged; fetch() would resolve ".." before sending. */
function send(port: number, path: string, method = "GET"): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const call = request(
      {
        host: "127.0.0.1",
        port,
        path,
        method,
        headers: { accept: "text/html,*/*" },
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("error", reject);
        response.on("end", () =>
          resolve({
            status: response.statusCode ?? 0,
            type: String(response.headers["content-type"] ?? ""),
            headers: response.headers,
            body: Buffer.concat(chunks),
          }),
        );
      },
    );
    call.on("error", reject);
    call.end();
  });
}

/**
 * Starts the dev or preview server, runs the callback, then stops the server.
 * The preview is built first. Every run also proves that the server process
 * made no connection to another machine.
 */
async function withServer(
  project: string,
  command: Command,
  run: (server: Server) => Promise<void>,
  options: Options = {},
) {
  const cwd = options.cwd ?? project;
  if (command === "preview") {
    const built = runVite(cwd, ["build"], options.env);
    assert.equal(built.status, 0, built.stderr);
  }
  const { script, log } = writeBlocker(project);
  const port = await freePort();
  const child = spawn(
    process.execPath,
    [
      ...["--import", script, viteBin, command, "--config", configFile],
      ...["--host", "127.0.0.1", "--port", String(port), "--strictPort"],
      ...(options.args ?? []),
    ],
    { cwd, env: cleanEnv(options.env) },
  );
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const closed = new Promise((resolve) => child.once("close", resolve));
  try {
    const deadline = Date.now() + 30_000;
    while (!output.includes(`:${port}`)) {
      assert.equal(child.exitCode, null, `the server stopped: ${output}`);
      assert.ok(Date.now() < deadline, `the server did not start: ${output}`);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    await run({
      get: (path, method) => send(port, path, method),
      output: () => output,
    });
    assert.equal(readFileSync(log, "utf8"), "", "external connection");
  } finally {
    child.kill();
    await closed;
  }
}

/** Expects a plain-text 404 that is not an HTML page. */
function assertNotFound(reply: Reply, path: string) {
  assert.equal(reply.status, 404, path);
  assert.match(reply.type, /^text\/plain/, path);
  assert.doesNotMatch(reply.body.toString(), /</, path);
}

const commands: Command[] = ["dev", "preview"];

test(
  "AC1: dev and preview return the same bytes for the same URL",
  async () => {
    const { scripts } = JSON.parse(
      readFileSync(join(root, "package.json"), "utf8"),
    );
    assert.equal(scripts.preview, "vite preview");
    await withProject(async (project) => {
      for (const command of commands)
        await withServer(project, command, async ({ get }) => {
          for (const path of ["4k/land.webp", "terrain.bin"]) {
            const reply = await get(`${base}/${path}`);
            assert.equal(reply.status, 200, `${command} ${path}`);
            const local = readFileSync(join(project, defaultPackage, path));
            assert.ok(reply.body.equals(local), `${command} ${path}`);
          }
        });
    });
  },
  timeout,
);

test(
  "AC2: environment, then .env.development.local, then the default folder",
  async () => {
    await withProject(async (project) => {
      // The manifests are equal, so all three packages match the lock. Only the
      // bytes of noise.png tell which folder was used.
      const mark = (folder: string) =>
        put(join(project, folder, "noise.png"), folder);
      for (const folder of ["from-env", "from-file"]) {
        writePackage(project, undefined, folder);
        mark(folder);
      }
      mark(defaultPackage);
      const envFile = join(project, ".env.development.local");
      const setting = "EARTH_LOCAL_DIR=from-file\nVITE_OTHER=must-not-leak\n";
      put(
        join(project, "index.html"),
        '<!doctype html><script type="module" src="/main.js"></script>',
      );
      put(
        join(project, "main.js"),
        "document.title = String(import.meta.env.VITE_OTHER);",
      );
      const cases: [string, string | undefined, string][] = [
        ["from-env", setting, "from-env"],
        ["", setting, "from-file"],
        ["", undefined, defaultPackage],
      ];
      for (const command of commands)
        for (const [value, file, expected] of cases) {
          if (file === undefined) rmSync(envFile, { force: true });
          else writeFileSync(envFile, file);
          await withServer(
            project,
            command,
            async ({ get }) => {
              const { body } = await get(`${base}/noise.png`);
              assert.equal(body.toString(), expected, command);
            },
            { env: { EARTH_LOCAL_DIR: value } },
          );
        }
      // The builds above ran while the file was present: rebuild with it.
      writeFileSync(envFile, setting);
      assert.equal(runVite(project, ["build"]).status, 0);
      const scripts = join(project, "dist/assets");
      for (const name of readdirSync(scripts))
        assert.doesNotMatch(
          readFileSync(join(scripts, name), "utf8"),
          /must-not-leak/,
        );
    });
  },
  timeout,
);

test(
  "AC3: a missing manifest names the setting and recovers without restart",
  async () => {
    await withProject(async (project) => {
      for (const command of commands) {
        const folder = join(project, defaultPackage);
        renameSync(folder, join(project, "moved"));
        await withServer(project, command, async ({ get, output }) => {
          // The error is printed at startup, before any request.
          const deadline = Date.now() + 5_000;
          while (!output().includes("EARTH_LOCAL_DIR") && Date.now() < deadline)
            await new Promise((resolve) => setTimeout(resolve, 50));
          assert.match(output(), /EARTH_LOCAL_DIR/);
          assert.ok(output().includes(join(folder, "manifest.json")));

          const reply = await get(`${base}/noise.png`);
          assert.equal(reply.status, 500);
          assert.match(reply.type, /^text\/plain/);
          assert.match(reply.body.toString(), /EARTH_LOCAL_DIR/);
          assert.equal(reply.body.includes(project), false);

          renameSync(join(project, "moved"), folder);
          assert.equal((await get(`${base}/noise.png`)).status, 200);
        });
      }
    });
  },
  timeout,
);

test(
  "AC4: GET returns the local WebP and HEAD returns only the headers",
  async () => {
    await withProject(async (project) => {
      for (const command of commands)
        await withServer(project, command, async ({ get }) => {
          const land = await get(`${base}/4k/land.webp`);
          assert.equal(land.status, 200);
          assert.equal(land.type, "image/webp");
          assert.deepEqual(land.body, packageFiles().get("4k/land.webp"));

          const terrain = await get(`${base}/terrain.bin`, "HEAD");
          assert.equal(terrain.status, 200);
          assert.equal(terrain.type, "application/octet-stream");
          assert.equal(terrain.headers["content-length"], "263682");
          assert.equal(terrain.body.length, 0);
        });
    });
  },
  timeout,
);

test(
  "AC5: the manifest and every listed file inside the package are served",
  async () => {
    await withProject(async (project) => {
      const outside = join(project, "outside.png");
      const link = join(project, defaultPackage, "wave-a.png");
      put(outside, "outside");
      rmSync(link);
      symlinkSync(outside, link);
      await withServer(project, "dev", async ({ get }) => {
        const listed = [...packageFiles().keys(), "manifest.json"];
        assert.equal(listed.length, 23);
        for (const path of listed) {
          const reply = await get(`${base}/${path}`);
          if (path === "wave-a.png") assertNotFound(reply, path);
          else assert.equal(reply.status, 200, path);
        }
      });
    });
  },
  timeout,
);

test(
  "AC6: another version and a missing file give a 404 without HTML",
  async () => {
    await withProject(async (project) => {
      rmSync(join(project, defaultPackage, "night/lights.jpg"));
      for (const command of commands)
        await withServer(project, command, async ({ get }) => {
          for (const path of [
            "/earth/v1.2.0/4k/land.webp",
            "/earth/4k/land.webp",
            "/earth/",
            `${base}/`,
            `${base}/night/lights.jpg`,
            `${base}/no-such-file.png`,
          ])
            assertNotFound(await get(path), `${command} ${path}`);
        });
    });
  },
  timeout,
);

test(
  "AC7: smoke mode serves its own sample package",
  async () => {
    const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
    const { version } = read(join(root, "earth-assets.lock.json"));
    assert.equal(read(join(sample, "manifest.json")).version, version);
    await withProject(async (project) => {
      await withServer(
        project,
        "dev",
        async ({ get }) => {
          for (const path of ["manifest.json", "4k/land.webp"]) {
            const reply = await get(`/earth/${version}/${path}`);
            assert.equal(reply.status, 200, path);
            assert.deepEqual(reply.body, readFileSync(join(sample, path)));
          }
        },
        {
          cwd: root,
          args: ["--mode", "smoke"],
          env: { EARTH_LOCAL_DIR: join(project, defaultPackage) },
        },
      );
    });
  },
  timeout,
);

test(
  "AC8: a remote or unknown source stops every command before it starts",
  async () => {
    await withProject(async (project) => {
      assert.equal(runVite(project, ["build"], { [sourceName]: "" }).status, 0);
      for (const args of [
        ["dev"],
        ["dev", "--mode", "smoke"],
        ["preview"],
        ["build"],
      ])
        for (const value of ["remote", "cdn"]) {
          const result = runVite(project, args, { [sourceName]: value });
          // A server that starts would run until the timeout: status is null.
          assert.equal(result.status, 1, `${args.join(" ")} ${value}`);
          assert.ok(result.stderr.includes(sourceName), result.stderr);
          assert.ok(result.stderr.includes(value), result.stderr);
        }
      // The value is also rejected when it comes from the developer's file.
      put(join(project, ".env.development.local"), `${sourceName}=remote\n`);
      const result = runVite(project, ["dev"]);
      assert.equal(result.status, 1);
      assert.ok(result.stderr.includes(sourceName), result.stderr);
    });
  },
  timeout,
);

test(
  "AC10: unlisted files and paths leading outside are not readable",
  async () => {
    await withProject(async (project) => {
      put(join(project, "secret.txt"), "top-secret");
      put(join(project, defaultPackage, "unlisted.txt"), "top-secret");
      for (const command of commands)
        await withServer(project, command, async ({ get }) => {
          for (const path of [
            "unlisted.txt",
            "../../secret.txt",
            "%2e%2e/%2e%2e/secret.txt",
            "..%2f..%2fsecret.txt",
            "..%5c..%5csecret.txt",
            "4k/../unlisted.txt",
            `/${project}/secret.txt`,
            "%",
          ]) {
            const reply = await get(`${base}/${path}`);
            assertNotFound(reply, `${command} ${path}`);
            assert.equal(reply.body.includes("top-secret"), false, path);
          }
        });
    });
  },
  timeout,
);

test(
  "AC11: served, missing and wrong-version requests stay on this machine",
  async () => {
    await withProject(async (project) => {
      // Proves that the blocker notices a connection before relying on it.
      const { script, log } = writeBlocker(project);
      spawnSync(process.execPath, [
        ...["--import", script, "--input-type=module", "-e"],
        'await fetch("http://192.0.2.1/").catch(() => {});',
      ]);
      assert.equal(readFileSync(log, "utf8"), "192.0.2.1\n");

      rmSync(join(project, defaultPackage, "noise.png"));
      for (const command of commands)
        // withServer() fails if the log is not empty after the requests.
        await withServer(project, command, async ({ get }) => {
          assert.equal((await get(`${base}/4k/land.webp`)).status, 200);
          assert.equal((await get(`${base}/terrain.bin`, "HEAD")).status, 200);
          assert.equal((await get(`${base}/noise.png`)).status, 404);
          assert.equal((await get("/earth/v9.9.9/noise.png")).status, 404);
        });
    });
  },
  timeout,
);

test(
  "AC12: other application paths stay with Vite and POST is refused",
  async () => {
    await withProject(async (project) => {
      for (const command of commands)
        await withServer(project, command, async ({ get }) => {
          const image = await get("/earth.png");
          assert.equal(image.status, 200);
          assert.equal(image.type, "image/png");
          assert.equal(image.body.toString(), "old earth");
          for (const path of ["/", "/some/page"]) {
            const page = await get(path);
            assert.equal(page.status, 200, path);
            assert.match(page.body.toString(), /<title>App/, path);
          }
          const post = await get(`${base}/noise.png`, "POST");
          assert.equal(post.status, 405);
          assert.equal(post.headers.allow, "GET, HEAD");
        });
    });
  },
  timeout,
);

test(
  "AC13: the dev server does not expose the package under other URLs",
  async () => {
    await withProject(async (project) => {
      renameSync(join(project, defaultPackage), join(project, "custom"));
      put(join(project, "custom/noise.png"), "top-secret");
      put(
        join(project, ".env.development.local"),
        "EARTH_LOCAL_DIR=custom\nPRIVATE_KEY=top-secret\n",
      );
      writePackage(project);
      put(join(project, defaultPackage, "noise.png"), "top-secret");
      for (const [folder, env] of [
        ["custom", {}],
        [defaultPackage, { EARTH_LOCAL_DIR: defaultPackage }],
      ] as [string, Env][])
        await withServer(
          project,
          "dev",
          async ({ get }) => {
            assert.equal((await get(`${base}/noise.png`)).status, 200);
            for (const path of [
              `/${folder}/noise.png`,
              `/@fs${project}/${folder}/noise.png`,
              "/.env.development.local",
            ]) {
              const reply = await get(path);
              assert.notEqual(reply.status, 200, path);
              assert.equal(reply.body.includes("top-secret"), false, path);
            }
          },
          { env },
        );
    });
  },
  timeout,
);

test(
  "AC14: the build stops while a package is in public/assets",
  async () => {
    await withProject(async (project) => {
      for (const name of ["earth-v1.3.0/noise.png", "earth-v1.3.0.zip"]) {
        const old = join(project, "public/assets", name);
        put(old, "old package");
        const result = runVite(project, ["build"]);
        assert.equal(result.status, 1, name);
        assert.match(result.stderr, /local-assets/);
        assert.ok(existsSync(old), name);
        assert.equal(existsSync(join(project, "dist")), false);
        rmSync(join(project, "public/assets"), { recursive: true });
      }
      assert.equal(runVite(project, ["build"]).status, 0);
    });
  },
  timeout,
);

test("AC15: the package folder and the preview are documented", () => {
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  for (const path of ["README.md", "docs/earth-assets.md"])
    for (const text of ["npm run preview", "local-assets/"])
      assert.ok(read(path).includes(text), `${path}: ${text}`);
  const guide = read("docs/earth-assets.md");
  for (const text of ["EARTH_LOCAL_DIR", sourceName, "e2e/fixtures/earth"])
    assert.ok(guide.includes(text), text);
  assert.match(read(".gitignore"), /^local-assets\/$/m);
});
```

`tests/build-env.test.ts` (teljes fájl a módosítás után):

```ts
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, test } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
// Saját Vite mód, hogy a teszt ne írja felül a fejlesztő valódi .env fájljait.
const mode = "build-env-test";
const envFile = join(root, `.env.${mode}`);
const secret = "kan17-must-not-leak";
let output = "";
// Helyi Föld-csomag és hibát adó Python: a build egyiket sem használhatja.
let local = "";
const packageMark = "kan29-package-content";

// A valódi build scriptet futtatja egy ideiglenes mappába, helyi env fájllal.
beforeAll(() => {
  output = mkdtempSync(join(tmpdir(), "build-env-"));
  local = mkdtempSync(join(tmpdir(), "kan29-local-"));
  mkdirSync(join(local, "4k"));
  writeFileSync(join(local, "4k/land.webp"), packageMark);
  mkdirSync(join(local, "bin"));
  for (const name of ["python", "python3"])
    writeFileSync(join(local, "bin", name), "#!/bin/sh\nexit 97\n", {
      mode: 0o755,
    });
  writeFileSync(envFile, `PRIVATE_KEY=${secret}\nVITE_KEY=${secret}\n`);
  const env = { ...process.env };
  delete env.NODE_ENV;
  delete env.VITE_EARTH_ASSET_SOURCE;
  // A mappában nincs manifest, így a build csomag nélkül fut.
  env.EARTH_LOCAL_DIR = local;
  env.PATH = `${join(local, "bin")}${delimiter}${env.PATH}`;
  execFileSync(
    "npm",
    ["run", "build", "--", "--mode", mode, "--outDir", output, "--emptyOutDir"],
    { cwd: root, env, stdio: "pipe" },
  );
}, 120_000);

afterAll(() => {
  rmSync(envFile, { force: true });
  for (const folder of [output, local])
    if (folder) rmSync(folder, { recursive: true, force: true });
});

test("AC11: local env files are ignored by git and absent from the build", () => {
  const ignored = execFileSync(
    "git",
    ["check-ignore", "--no-index", ".env", ".env.local", ".env.production"],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(ignored.trim().split("\n").length, 3);
  const files = readdirSync(output, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
  assert.ok(files.some((file) => file.endsWith("index.html")));
  for (const file of files) {
    assert.doesNotMatch(file, /\.env/);
    assert.equal(readFileSync(file).includes(secret), false, file);
  }
});

test("AC9: the build needs no package or Python and leaks neither path nor files", () => {
  const python = spawnSync("python3", {
    env: { PATH: join(local, "bin") },
  });
  assert.equal(python.status, 97);
  const files = readdirSync(output, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
  assert.ok(files.some((file) => file.endsWith("index.html")));
  for (const file of files) {
    assert.doesNotMatch(
      file.slice(output.length),
      /earth-v|manifest\.json|land\.webp|terrain\.bin/,
    );
    const content = readFileSync(file);
    for (const text of [local, packageMark, "local-assets", "EARTH_LOCAL_DIR"])
      assert.equal(content.includes(text), false, `${file}: ${text}`);
  }
});
```

## 2. Közös csomagmodul és új alapkönyvtár — kész

**Fájlok:** új `scripts/earth-package.ts`; `scripts/check-earth.mjs`,
`tsconfig.json`, `.gitignore`.

**Változás:** a lock, a beállítás, a könyvtár és a manifest kezelése átkerül a
modulba. A függvények a munkakönyvtár helyett projektgyökér paramétert kapnak. Az
alapérték `local-assets/earth-<version>`. A szkriptben a fájlok méret- és
hash-ellenőrzése, a kiírás és a kapcsolók maradnak, a hibaüzenetek nem változnak.
A csomagon kívülre mutató valódi útvonal vizsgálata is közös lesz, mert a
kiszolgálónak is kell. A `tsconfig.json` `include` listája bővül a
`vite.config.ts` és a `scripts` elemmel, a `.gitignore` a `local-assets/` sorral.

A fejlesztői gépen a `public/assets/earth-v1.3.0` mappa és a mellette lévő zip
átkerül a `local-assets/` alá (`mv`, felülírás nélkül). Ha a cél már létezik, a
mozgatás elmarad, és a fejlesztő dönt.

**Kritériumok:** AC2 (a `check:earth` része), AC15.

**Tesztek:** a KAN-28 mind a 16 tesztje zöld a `tests/earth-assets.test.ts`
fájlban. Az üres stderrt váró `AC7` azt is igazolja, hogy a `.ts` modul betöltése
nem ír ki figyelmeztetést.

**Ellenőrzés:** `npx vitest run tests/earth-assets.test.ts`, `npm run typecheck`,
`npx eslint scripts tests`, `npm run check:earth` (22 fájl).

## 3. Smoke mintacsomag — kész

**Fájlok:** új `e2e/fixtures/earth/` (16 kötelező fájl, `manifest.json`,
`earth-assets.lock.json`); `.prettierignore`, `.gitattributes`.

**Változás:** a képek néhány képpontos, érvényes WebP és PNG fájlok, amelyeket a
már telepített Playwright Chromium vászna állít elő egy eldobható, nem commitolt
szkripttel. A `terrain.bin` 263 682 nulla bájt. A manifest `version` mezője
egyezik a gyökérben lévő lockkal. A `.prettierignore` és a `.gitattributes`
(`-text`) megakadályozza, hogy formázás vagy sorvégcsere megváltoztassa a hasht.

**Kritériumok:** AC7.

**Tesztek** (`tests/earth-assets.test.ts`):

- `the smoke sample is a valid package`: a szkript `--local` futása egy ideiglenes
  projektben, a minta lockjával és mappájával → 0-s kód, `Verified 16 files`.

**Ellenőrzés:** `npx vitest run tests/earth-assets.test.ts`,
`npx prettier --check e2e`, `git check-attr text e2e/fixtures/earth/manifest.json`.

## 4. Kiszolgáló plugin — magas kockázat — kész

**Fájlok:** új `scripts/earth-server.ts`, új `vite.config.ts`; `package.json`
(`preview`).

**Változás:** a plugin dev és előnézeti módban ugyanazt a middleware-t
regisztrálja, a spec kéréstáblázata szerint. Induláskor beolvassa a csomagot, és a
hibát a Vite naplójába írja. Érvényes csomag után a manifestet nem olvassa újra
minden kérésnél, hiba után a következő kérés újrapróbálja. `smoke` módban a minta
mappáját és lockját használja. A projekten belüli csomagkönyvtár a tiltólistára
kerül; a glob-jeleket az útvonalban semlegesíteni kell.

**Kritériumok:** AC1–AC7, AC10–AC13.

**Tesztek:** az 1. feladat azonos számú tesztjei zöldek. Kis tesztek ugyanabban a
fájlban:

- `content types follow the package table`: egy-egy `.webp`, `.png`, `.jpg`,
  `.bin`, `.geojson`, `.json`, `.md` és `LICENSE` fájl → a specben megadott típus.
- `the query string is ignored`: `noise.png?v=1` → 200, azonos bájtok.
- `responses are not cached`: 200, 404 és 500 → `Cache-Control: no-cache`.
- `the package folder may be a symlink`: linkelt csomaggyökér → 200.
- `a wrong manifest or lock gives a 500`: egy bájttal bővített manifest, majd `{`
  tartalmú lock → a szerver elindul, a terminál megnevezi a fájlt, a válasz 500.
- `Vite's default deny list is kept`: a feloldott dev konfiguráció `fs.deny`
  listája → a Vite minden alapértéke és a csomagkönyvtár.

**Ellenőrzés:** `npx vitest run tests/earth-server.test.ts`, `npm run typecheck`,
`npx eslint scripts tests vite.config.ts`.

## 5. Forrásválasztás és buildvédelem — kész

**Fájlok:** `scripts/earth-server.ts`.

**Változás:** a plugin a konfiguráció feloldásakor elutasít minden nem üres,
`local`-tól eltérő `VITE_EARTH_ASSET_SOURCE` értéket. Buildnél hibát ad, ha a
`public/assets/` alatt `earth-` kezdetű elem van. A lockot és a csomagot a build
nem olvassa.

**Kritériumok:** AC8, AC9, AC14.

**Tesztek:** `AC8`, `AC9` és `AC14` zöld. Kis teszt:

- `the build works without a lock`: ideiglenes projekt lock és csomag nélkül →
  0-s kód.

**Ellenőrzés:** `npx vitest run tests/earth-server.test.ts tests/build-env.test.ts`,
`npm run build`.

## 6. Fejlesztői dokumentáció — kész

**Fájlok:** `docs/earth-assets.md`, `README.md`, angolul.

**Változás:** a könyvtár feloldása és az új alapérték, a régi mappa áthelyezése, a
dev és az előnézet használata, a kérések és hibák táblázata, a
`VITE_EARTH_ASSET_SOURCE` szerepe, a smoke minta felépítése. A „Changing the
version” rész kiegészül a minta manifestjének és lockjának frissítésével. Kikerül
az az állítás, hogy az alkalmazás semmilyen módon nem használja a csomagot.

**Kritériumok:** AC15.

**Tesztek:** `AC15` és a KAN-28 `AC11` zöld.

**Ellenőrzés:** `npx vitest run tests/earth-server.test.ts tests/earth-assets.test.ts`,
`npx prettier --check README.md docs/earth-assets.md`.

## 7. Záró ellenőrzés — kész

**Fájlok:** csak a talált hibák javítása.

**Kritériumok:** AC1–AC15.

**Ellenőrzés:**

- `npx vitest run tests/earth-server.test.ts tests/earth-assets.test.ts tests/build-env.test.ts tests/start.test.ts`
- `npm run lint`, `npm run typecheck`, `npm run format:check`
- `npm run test:smoke`, mert a Playwright szervere az új konfigurációval indul
- `npm run check:earth:lock`, `npm run check:earth`
- Valódi csomaggal, kikapcsolt külső hálózattal: `npm run dev`, majd
  `npm run build` és `npm run preview`; GET a `4k/land.webp`, HEAD a `terrain.bin`
  fájlra. A letöltött `land.webp` hashe egyezik a manifesttel. Ha a hálózat itt nem
  kapcsolható ki, a jelentés ezt külön jelzi.
- `graphify update .`

A jelentés minden kritériumhoz megadja a tesztet és a tényleges eredményt.

## Lefedettség

| AC   | Feladat | Teszt vagy bizonyíték                                              |
| ---- | ------- | ------------------------------------------------------------------ |
| AC1  | 1, 4    | `AC1: …` + kézi próba a valódi csomaggal                           |
| AC2  | 1, 2, 4 | `AC2: …`, a KAN-28 `AC8: …` tesztje a `check:earth` parancsra      |
| AC3  | 1, 4    | `AC3: …`, `a wrong manifest or lock gives a 500`                   |
| AC4  | 1, 4    | `AC4: …`, `content types …` + kézi próba                           |
| AC5  | 1, 4    | `AC5: …`, `the package folder may be a symlink`                    |
| AC6  | 1, 4    | `AC6: …`                                                           |
| AC7  | 1, 3, 4 | `AC7: …`, `the smoke sample is a valid package`                    |
| AC8  | 1, 5    | `AC8: …`                                                           |
| AC9  | 1, 5    | `AC9: …` (`build-env.test.ts`), `the build works without a lock`   |
| AC10 | 1, 4    | `AC10: …`                                                          |
| AC11 | 1, 4    | `AC11: …`; a `withServer()` minden szerverfutásnál ellenőrzi       |
| AC12 | 1, 4    | `AC12: …`                                                          |
| AC13 | 1, 4    | `AC13: …`, `Vite's default deny list is kept`                      |
| AC14 | 1, 5    | `AC14: …`                                                          |
| AC15 | 1, 2, 6 | `AC15: …`, a KAN-28 tesztjei + `lint`, `typecheck`, `format:check` |

## Graphify queries

- 1\. feladat: `graphify explain "earth-assets.test.ts"`,
  `graphify explain "build-env.test.ts"`
- 2\. feladat: `graphify explain "resolvePackageFolder()"`,
  `graphify explain "readManifest()"`
- 3\. feladat: `graphify explain "playwright.config.ts"`
- 4–5. feladat: `graphify query "earth assets manifest lock validation check script"`,
  `graphify explain "06-fold-betoltes"`
- 6\. feladat: `graphify query "earth assets documentation README checks"`
- 7\. feladat: `graphify query "playwright smoke test webServer preview start.sh"`
