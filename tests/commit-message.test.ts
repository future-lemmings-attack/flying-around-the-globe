import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, test } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const cli = join(root, "node_modules", "@commitlint", "cli", "cli.js");
let repo: string;

function run(command: string, args: string[], input?: string) {
  const result = spawnSync(command, args, {
    cwd: repo,
    encoding: "utf8",
    input,
    env: { ...process.env, HUSKY: "1" },
  });
  if (result.error) throw result.error;
  return result;
}

function git(...args: string[]) {
  const result = run("git", args);
  assert.equal(result.status, 0, result.stderr);
}

function runNpm(args: string[]) {
  if (process.platform === "win32") {
    const npmExecPath = process.env.npm_execpath;
    assert.ok(
      npmExecPath,
      "npm_execpath must be set when tests run on Windows",
    );
    return run(process.execPath, [npmExecPath, ...args]);
  }
  return run("npm", args);
}

beforeAll(() => {
  repo = mkdtempSync(join(tmpdir(), "commit-message-test-"));
  mkdirSync(join(repo, ".husky"));
  for (const file of ["pre-commit", "pre-push", "commit-msg"]) {
    copyFileSync(join(root, ".husky", file), join(repo, ".husky", file));
  }
  for (const file of [
    "package.json",
    "commitlint.config.js",
    "eslint.config.js",
  ]) {
    copyFileSync(join(root, file), join(repo, file));
  }
  symlinkSync(
    join(root, "node_modules"),
    join(repo, "node_modules"),
    "junction",
  );
  git("init", "-q", "-b", "feature/commit-message-test");
  git("config", "user.name", "Commit Test");
  git("config", "user.email", "commit-test@example.invalid");
  const prepare = runNpm(["run", "prepare"]);
  assert.equal(prepare.status, 0, prepare.stderr);
});

afterAll(() => {
  if (repo) rmSync(repo, { recursive: true, force: true });
});

test("accepts supported messages including scope and breaking changes", () => {
  const messages = [
    "feat(auth): implement login functionality",
    "fix(api): handle invalid response",
    "chore: configure husky and commitlint",
    "feat(api)!: update response structure",
    "fix!: change behavior",
    "feat: change behavior\n\nBREAKING CHANGE: incompatible behavior",
    "Merge pull request #42 from example/feature",
    ...[
      "feat",
      "fix",
      "refactor",
      "docs",
      "style",
      "test",
      "chore",
      "perf",
      "ci",
      "build",
      "revert",
    ].map((type) => `${type}: describe change`),
  ];
  for (const message of messages) {
    const result = run(process.execPath, [cli], message);
    assert.equal(
      result.status,
      0,
      `${message}: ${result.stdout}${result.stderr}`,
    );
  }
}, 60000);

test("rejects malformed or unsupported messages with useful errors", () => {
  for (const message of [
    "bugfix",
    "updated code",
    "feature: add login",
    "fix:",
    "security: add security fix",
  ]) {
    const result = run(process.execPath, [cli], message);
    assert.notEqual(result.status, 0, message);
    assert.match(result.stdout + result.stderr, /\[[a-z-]+\]/, message);
  }
}, 15000);

test("installation activates hooks and Git accepts or blocks commits", () => {
  writeFileSync(join(repo, "example.txt"), "example\n");
  git("add", "example.txt");

  const rejected = run("git", ["commit", "-m", "feature: add login"]);
  assert.notEqual(rejected.status, 0);
  assert.match(rejected.stdout + rejected.stderr, /\[type-enum\]/);
  assert.notEqual(run("git", ["rev-parse", "--verify", "HEAD"]).status, 0);

  const accepted = run("git", [
    "commit",
    "-m",
    "feat(api)!: update response structure",
  ]);
  assert.equal(accepted.status, 0, accepted.stdout + accepted.stderr);
  const head = run("git", ["log", "-1", "--format=%s"]);
  assert.equal(head.stdout.trim(), "feat(api)!: update response structure");
}, 30000);
