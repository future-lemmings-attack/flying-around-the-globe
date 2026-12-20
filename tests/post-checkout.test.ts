import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, test } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
let repo: string;
let bin: string;

function run(command: string, args: string[], env: NodeJS.ProcessEnv = {}) {
  const result = spawnSync(command, args, {
    cwd: repo,
    encoding: "utf8",
    env: {
      ...process.env,
      HUSKY: "1",
      PATH: `${bin}${delimiter}${process.env.PATH}`,
      ...env,
    },
  });
  if (result.error) throw result.error;
  return result;
}

function git(...args: string[]) {
  const result = run("git", args);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result;
}

function calls() {
  const log = join(repo, "graphify-calls.log");
  return existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
}

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "post-checkout-test-"));
  bin = join(repo, "bin");
  mkdirSync(bin);
  mkdirSync(join(repo, ".husky"));
  writeFileSync(
    join(bin, "graphify"),
    '#!/bin/sh\nprintf "%s\\n" "$*" >> graphify-calls.log\nexit "${GRAPHIFY_STATUS:-0}"\n',
  );
  chmodSync(join(bin, "graphify"), 0o755);
  git("init", "-q");
  git("config", "user.name", "Checkout Test");
  git("config", "user.email", "checkout-test@example.invalid");
  writeFileSync(join(repo, "example.txt"), "first\n");
  git("add", "example.txt");
  git("commit", "-qm", "initial");
  git("branch", "same");
  git("branch", "same-too");
  git("checkout", "-qb", "different");
  writeFileSync(join(repo, "example.txt"), "second\n");
  git("commit", "-qam", "second");
  copyFileSync(
    join(root, ".husky", "post-checkout"),
    join(repo, ".husky", "post-checkout"),
  );
  const install = run(process.execPath, [
    join(root, "node_modules", "husky", "bin.js"),
  ]);
  assert.equal(install.status, 0, install.stdout + install.stderr);
});

afterEach(() => {
  if (repo) rmSync(repo, { recursive: true, force: true });
});

test("checkout, switch, and new branches refresh even at the same commit", () => {
  const checkout = git("checkout", "same");
  assert.match(
    checkout.stdout + checkout.stderr,
    /Graphify: graph update started/,
  );
  assert.match(
    checkout.stdout + checkout.stderr,
    /Graphify: graph updated successfully/,
  );
  git("switch", "same-too");
  git("switch", "different");
  git("switch", "-c", "created");
  git("checkout", "-b", "also-created");
  assert.deepEqual(calls(), Array(5).fill("update . --force"));
});

test("file checkout does not refresh the graph", () => {
  writeFileSync(join(repo, "example.txt"), "modified\n");
  const result = git("checkout", "--", "example.txt");
  assert.deepEqual(calls(), []);
  assert.doesNotMatch(result.stdout + result.stderr, /Graphify/i);
});

test("a failed refresh reports the error without undoing the branch switch", () => {
  const result = run("git", ["switch", "same"], { GRAPHIFY_STATUS: "23" });
  assert.notEqual(result.status, 0);
  assert.match(
    result.stdout + result.stderr,
    /Graphify error: graph update failed/i,
  );
  assert.doesNotMatch(result.stdout + result.stderr, /updated successfully/i);
  assert.equal(git("branch", "--show-current").stdout.trim(), "same");
  assert.deepEqual(calls(), ["update . --force"]);
});

test("a missing Graphify command reports a useful error", () => {
  rmSync(join(bin, "graphify"));
  const path = (process.env.PATH ?? "")
    .split(delimiter)
    .filter(
      (entry) =>
        !existsSync(join(entry, "graphify")) &&
        !existsSync(join(entry, "graphify.exe")),
    )
    .join(delimiter);
  const result = run("git", ["switch", "same"], {
    PATH: `${bin}${delimiter}${path}`,
  });
  assert.notEqual(result.status, 0);
  assert.match(
    result.stdout + result.stderr,
    /Graphify error: the graphify command was not found in PATH/i,
  );
});
