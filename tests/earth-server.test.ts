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
import { resolveConfig } from "vite";
import { test, vi } from "vitest";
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
  get: (path: string, method?: string, headers?: Env) => Promise<Reply>;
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
  for (const name of [
    ...["EARTH_LOCAL_DIR", sourceName, "NODE_ENV", "VITEST"],
    ...["GITHUB_EVENT_NAME", "GITHUB_REF", "EARTH_RELEASE_ENABLED"],
  ])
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
function send(
  port: number,
  path: string,
  method = "GET",
  headers: Env = {},
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const call = request(
      {
        host: "127.0.0.1",
        port,
        path,
        method,
        headers: { accept: "text/html,*/*", ...headers },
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
      get: (path, method, headers) => send(port, path, method, headers),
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
          // The real root is shared with other test files (Vite command lock).
          args: ["--mode", "smoke", "--bypass-lock"],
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

test(
  "content types follow the package table and the query string is ignored",
  async () => {
    await withProject(async (project) => {
      await withServer(project, "dev", async ({ get }) => {
        for (const [path, type] of [
          ["1k/land.webp", "image/webp"],
          ["noise.png", "image/png"],
          ["night/lights.jpg", "image/jpeg"],
          ["terrain.bin", "application/octet-stream"],
          ["rivers/global.geojson", "application/geo+json"],
          ["cities/cities.json", "application/json"],
          ["manifest.json", "application/json"],
          ["ATTRIBUTIONS.md", "text/markdown; charset=utf-8"],
          ["LICENSE", "text/plain; charset=utf-8"],
        ])
          assert.equal((await get(`${base}/${path}`)).type, type, path);
        const reply = await get(`${base}/noise.png?v=1`);
        assert.equal(reply.status, 200);
        assert.equal(reply.body.toString(), "noise.png");
      });
    });
  },
  timeout,
);

test(
  "a wrong manifest or lock gives a 500 and responses are not cached",
  async () => {
    await withProject(async (project) => {
      const manifest = join(project, defaultPackage, "manifest.json");
      const raw = readFileSync(manifest, "utf8");
      writeFileSync(manifest, `${raw}\n`);
      await withServer(project, "dev", async ({ get, output }) => {
        const failed = await get(`${base}/noise.png`);
        assert.equal(failed.status, 500);
        assert.ok(output().includes(manifest), output());
        writeFileSync(manifest, raw);
        const served = await get(`${base}/noise.png`);
        assert.equal(served.status, 200);
        const missing = await get(`${base}/nothing`);
        assert.equal(missing.status, 404);
        for (const reply of [failed, served, missing])
          assert.equal(reply.headers["cache-control"], "no-cache");
      });
      writeFileSync(join(project, "earth-assets.lock.json"), "{");
      await withServer(project, "dev", async ({ get, output }) => {
        assert.equal((await get(`${base}/noise.png`)).status, 500);
        assert.match(output(), /earth-assets\.lock\.json/);
      });
    });
  },
  timeout,
);

test(
  "the package folder may be a symlink",
  async () => {
    await withProject(async (project) => {
      renameSync(join(project, defaultPackage), join(project, "real"));
      symlinkSync(join(project, "real"), join(project, defaultPackage));
      await withServer(project, "dev", async ({ get }) => {
        assert.equal((await get(`${base}/noise.png`)).status, 200);
      });
    });
  },
  timeout,
);

test(
  "a folder name with glob characters is served but not exposed",
  async () => {
    await withProject(async (project) => {
      const folder = "earth (new) [1]";
      writePackage(project, undefined, folder);
      await withServer(
        project,
        "dev",
        async ({ get }) => {
          assert.equal((await get(`${base}/noise.png`)).status, 200);
          const direct = await get(`/${encodeURI(folder)}/noise.png`);
          assert.equal(direct.status, 403);
        },
        { env: { EARTH_LOCAL_DIR: folder } },
      );
    });
  },
  timeout,
);

test("Vite's default deny list is kept", async () => {
  await withProject(async (project) => {
    vi.stubEnv("EARTH_LOCAL_DIR", "");
    try {
      const plain = await resolveConfig({ configFile: false }, "serve");
      const config = await resolveConfig(
        { configFile, root: project, logLevel: "silent" },
        "serve",
      );
      const { deny } = config.server.fs;
      assert.ok(plain.server.fs.deny.length > 0);
      for (const pattern of plain.server.fs.deny)
        assert.ok(deny.includes(pattern), pattern);
      assert.ok(deny.some((pattern) => pattern.includes("local-assets")));
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

test(
  "the build works without a lock and a package",
  async () => {
    await withProject(async (project) => {
      rmSync(join(project, "local-assets"), { recursive: true });
      rmSync(join(project, "earth-assets.lock.json"));
      const result = runVite(project, ["build"]);
      assert.equal(result.status, 0, result.stderr);
    });
  },
  timeout,
);

/** The environment of the enabled main release build. */
const release = {
  [sourceName]: "remote",
  GITHUB_EVENT_NAME: "push",
  GITHUB_REF: "refs/heads/main",
  EARTH_RELEASE_ENABLED: "true",
};

test(
  "KAN-30 AC11: only the enabled main release build accepts the remote source",
  async () => {
    await withProject(async (project) => {
      /** Expects a failure that names the variable and the release switch. */
      const rejects = (args: string[], env: Env) => {
        const label = `${args.join(" ")} ${JSON.stringify(env)}`;
        const result = runVite(project, args, env);
        assert.equal(result.status, 1, label);
        for (const text of [sourceName, "remote", "EARTH_RELEASE_ENABLED"])
          assert.ok(result.stderr.includes(text), result.stderr);
        assert.equal(existsSync(join(project, "dist")), false, label);
      };

      for (const [name, wrong] of [
        ["GITHUB_EVENT_NAME", "pull_request"],
        ["GITHUB_REF", "refs/heads/develop"],
        ["EARTH_RELEASE_ENABLED", "false"],
        ["EARTH_RELEASE_ENABLED", "TRUE"],
      ]) {
        rejects(["build"], { ...release, [name]: wrong });
        rejects(["build"], { ...release, [name]: "" });
      }
      rejects(["build", "--mode", "production"], { [sourceName]: "remote" });
      for (const args of [["dev"], ["dev", "--mode", "smoke"], ["preview"]])
        rejects(args, release);

      // The conditions do not count when they come from an .env file.
      const file = join(project, ".env.production.local");
      const lines = Object.entries(release).map(
        ([key, value]) => `${key}=${value}`,
      );
      put(file, `${lines.join("\n")}\n`);
      rejects(["build"], {});
      rmSync(file);

      const allowed = runVite(project, ["build"], release);
      assert.equal(allowed.status, 0, allowed.stderr);
    });
  },
  timeout,
);

test(
  "KAN-47 AC11: an unchanged file is answered with 304, a changed one with 200",
  async () => {
    await withProject(async (project) => {
      const path = `${base}/noise.png`;
      const file = join(project, defaultPackage, "noise.png");
      for (const command of commands) {
        writeFileSync(file, "first");
        await withServer(project, command, async ({ get }) => {
          const first = await get(path);
          assert.equal(first.status, 200);
          assert.equal(first.headers["cache-control"], "no-cache");
          const etag = String(first.headers.etag);
          assert.match(etag, /^"[^"]+"$/);
          for (const known of [etag, `W/${etag}`, `"other", ${etag}`]) {
            const same = await get(path, "GET", { "if-none-match": known });
            assert.equal(same.status, 304, known);
            assert.equal(same.body.length, 0);
            assert.equal(same.headers.etag, etag);
            assert.equal(same.headers["cache-control"], "no-cache");
          }
          writeFileSync(file, "second");
          const changed = await get(path, "GET", { "if-none-match": etag });
          assert.equal(changed.status, 200);
          assert.equal(changed.body.toString(), "second");
          assert.notEqual(changed.headers.etag, etag);
        });
      }
    });
  },
  timeout,
);
