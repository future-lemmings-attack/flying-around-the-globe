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
  // Left on by mistake; no diagnostics may get into the build (KAN-47).
  env.VITE_EARTH_DEBUG = "true";
  env.VITE_EARTH_BENCHMARK = "true";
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

test("KAN-47 AC10, KAN-48 AC11: the switches put no diagnostics into any build", () => {
  const development = mkdtempSync(join(tmpdir(), "build-development-"));
  try {
    execFileSync(
      process.execPath,
      [
        ...[join(root, "node_modules/vite/bin/vite.js"), "build"],
        ...["--outDir", development, "--emptyOutDir"],
        // Other test files build the same project in parallel (Vite 8.4.6 lock).
        "--bypass-lock",
      ],
      {
        cwd: root,
        env: {
          ...process.env,
          VITE_EARTH_DEBUG: "true",
          VITE_EARTH_BENCHMARK: "true",
          VITE_EARTH_ASSET_SOURCE: "local",
          NODE_ENV: "development",
        },
        stdio: "pipe",
      },
    );
    for (const folder of [output, development]) {
      const files = readdirSync(folder, {
        recursive: true,
        withFileTypes: true,
      }).filter((entry) => entry.isFile());
      assert.ok(files.some(({ name }) => name.endsWith(".js")));
      for (const { parentPath, name } of files) {
        assert.doesNotMatch(name, /startupRe|flightRe|diagnostics|benchmark/);
        assert.doesNotMatch(
          readFileSync(join(parentPath, name), "latin1"),
          /earth:(startup|flight|benchmark|probe|load|controllable)|startupRecorder|VITE_EARTH_(DEBUG|BENCHMARK)|__earthRenderer|usedJSHeapSize|loadToControllable|probeStarted/,
          name,
        );
      }
    }
  } finally {
    rmSync(development, { recursive: true, force: true });
  }
}, 60_000);
