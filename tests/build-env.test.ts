import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, test } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
// Saját Vite mód, hogy a teszt ne írja felül a fejlesztő valódi .env fájljait.
const mode = "build-env-test";
const envFile = join(root, `.env.${mode}`);
const secret = "kan17-must-not-leak";
let output = "";

// A valódi build scriptet futtatja egy ideiglenes mappába, helyi env fájllal.
beforeAll(() => {
  output = mkdtempSync(join(tmpdir(), "build-env-"));
  writeFileSync(envFile, `PRIVATE_KEY=${secret}\nVITE_KEY=${secret}\n`);
  const env = { ...process.env };
  delete env.NODE_ENV;
  execFileSync(
    "npm",
    ["run", "build", "--", "--mode", mode, "--outDir", output, "--emptyOutDir"],
    { cwd: root, env, stdio: "pipe" },
  );
}, 120_000);

afterAll(() => {
  rmSync(envFile, { force: true });
  if (output) rmSync(output, { recursive: true, force: true });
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
