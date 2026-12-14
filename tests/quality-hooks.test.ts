import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));

function run(
  command: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
) {
  const result = spawnSync(command, args, { cwd, env, encoding: "utf8" });
  if (result.error) throw result.error;
  return result;
}

function withRepository(check: (repo: string, env: NodeJS.ProcessEnv) => void) {
  const repo = mkdtempSync(join(tmpdir(), "flight-quality-hooks-"));
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: repo,
    HUSKY: "1",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "Test",
    GIT_AUTHOR_EMAIL: "test@example.com",
    GIT_COMMITTER_NAME: "Test",
    GIT_COMMITTER_EMAIL: "test@example.com",
  };
  try {
    mkdirSync(join(repo, ".husky"));
    mkdirSync(join(repo, "bin"));
    for (const hook of ["pre-commit", "pre-push"]) {
      copyFileSync(join(root, ".husky", hook), join(repo, ".husky", hook));
    }
    copyFileSync(join(root, "package.json"), join(repo, "package.json"));
    symlinkSync(
      join(root, "node_modules"),
      join(repo, "node_modules"),
      "junction",
    );
    const init = run("git", ["init", "-b", "feature/test"], repo, env);
    assert.equal(init.status, 0, init.stderr);
    const prepare = run("npm", ["run", "prepare"], repo, env);
    assert.equal(prepare.status, 0, prepare.stderr);

    const npx = join(repo, "bin", "npx");
    writeFileSync(
      npx,
      '#!/bin/sh\necho "npx $*" >> "$HOME/calls"\nif [ "$FAIL_CHECK" = staged ]; then echo "staged error" >&2; exit 1; fi\n',
    );
    chmodSync(npx, 0o755);
    const npm = join(repo, "bin", "npm");
    writeFileSync(
      npm,
      '#!/bin/sh\necho "npm $*" >> "$HOME/calls"\nif [ "$1" = test ] && [ "$FAIL_CHECK" = test ]; then echo "test error" >&2; exit 1; fi\nif [ "$1" = run ] && [ "$2" = "$FAIL_CHECK" ]; then echo "$2 error" >&2; exit 1; fi\n',
    );
    chmodSync(npm, 0o755);
    env.PATH = `${join(repo, "bin")}${delimiter}${process.env.PATH ?? ""}`;
    writeFileSync(join(repo, "calls"), "");
    check(repo, env);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}

function commit(repo: string, env: NodeJS.ProcessEnv) {
  return run("git", ["commit", "--allow-empty", "-m", "feat: test"], repo, env);
}

test.each(["staged", "lint"])("blocks commits when %s fails", (failure) => {
  withRepository((repo, env) => {
    env.FAIL_CHECK = failure;
    const result = commit(repo, env);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /error/);
    assert.match(result.stderr, /commit blocked/i);
    const calls = readFileSync(join(repo, "calls"), "utf8");
    assert.match(calls, /npx lint-staged/);
    if (failure === "staged") assert.doesNotMatch(calls, /npm run lint/);
    else assert.match(calls, /npm run lint/);
  });
});

test("allows commits after staged checks and the project linter pass", () => {
  withRepository((repo, env) => {
    const result = commit(repo, env);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      readFileSync(join(repo, "calls"), "utf8"),
      "npx lint-staged\nnpm run lint\n",
    );
  });
});

test("the configured linter blocks errors and allows a commit after correction", () => {
  withRepository((repo, env) => {
    env.PATH = process.env.PATH;
    copyFileSync(
      join(root, "eslint.config.js"),
      join(repo, "eslint.config.js"),
    );
    mkdirSync(join(repo, "src"));
    const source = join(repo, "src", "example.js");
    writeFileSync(source, "const unused = 1;\n");
    const failure = commit(repo, env);
    assert.notEqual(failure.status, 0);
    assert.match(failure.stdout + failure.stderr, /no-unused-vars/);
    assert.match(failure.stderr, /commit blocked/i);

    writeFileSync(source, "export const value = 1;\n");
    const success = commit(repo, env);
    assert.equal(success.status, 0, success.stderr);
  });
});

test.each(["test", "typecheck", ""])("push checks: %s", (failure) => {
  withRepository((repo, env) => {
    const initialCommit = commit(repo, env);
    assert.equal(initialCommit.status, 0, initialCommit.stderr);
    const remote = join(repo, "remote.git");
    const init = run("git", ["init", "--bare", remote], repo, env);
    assert.equal(init.status, 0, init.stderr);
    writeFileSync(join(repo, "calls"), "");
    if (failure) env.FAIL_CHECK = failure;
    const result = run(
      "git",
      ["push", remote, "HEAD:refs/heads/test"],
      repo,
      env,
    );
    const calls = readFileSync(join(repo, "calls"), "utf8");
    if (failure) {
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /error/);
      if (failure === "test") assert.match(result.stderr, /push blocked/i);
      const remoteRef = run(
        "git",
        ["--git-dir", remote, "rev-parse", "--verify", "refs/heads/test"],
        repo,
        env,
      );
      assert.notEqual(remoteRef.status, 0);
    } else {
      assert.equal(result.status, 0, result.stderr);
    }
    assert.match(calls, /npm test/);
    if (failure === "test") assert.doesNotMatch(calls, /npm run typecheck/);
    else assert.match(calls, /npm run typecheck/);
  });
});
