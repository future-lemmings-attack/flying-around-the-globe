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
import { test, vi } from "vitest";

// Ezek a tesztek valódi git-, npm- és lintparancsokat futtatnak; a CI gépén ez
// tovább tarthat az alapértelmezett 5 másodpercnél.
vi.setConfig({ testTimeout: 30_000 });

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

function withRepository(
  check: (repo: string, env: NodeJS.ProcessEnv) => void,
  branch = "feature/test",
) {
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
    const init = run("git", ["init", "-b", branch], repo, env);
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
    const output = result.stdout + result.stderr;
    assert.match(output, /pre-commit: checking branch name/);
    assert.match(output, /pre-commit: running lint-staged/);
    assert.match(output, /pre-commit: running project lint/);
    assert.match(output, /pre-commit: all checks passed/);
  });
});

test.each(["main", "develop", "hotfix/test"])(
  "blocks commits on %s before running quality checks",
  (branch) => {
    withRepository((repo, env) => {
      const result = commit(repo, env);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /commit blocked/i);
      assert.equal(readFileSync(join(repo, "calls"), "utf8"), "");
    }, branch);
  },
);

test("allows a bugfix branch and blocks detached HEAD", () => {
  withRepository((repo, env) => {
    assert.equal(commit(repo, env).status, 0);
    const checkout = run("git", ["checkout", "--detach"], repo, env);
    assert.equal(checkout.status, 0, checkout.stderr);
    writeFileSync(join(repo, "calls"), "");
    const result = commit(repo, env);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /detached HEAD/);
    assert.equal(readFileSync(join(repo, "calls"), "utf8"), "");
  }, "bugfix/test");
});

test("validates commit messages alongside the real linter", () => {
  withRepository((repo, env) => {
    env.PATH = process.env.PATH;
    for (const file of ["eslint.config.js", "commitlint.config.js"]) {
      copyFileSync(join(root, file), join(repo, file));
    }
    copyFileSync(
      join(root, ".husky", "commit-msg"),
      join(repo, ".husky", "commit-msg"),
    );
    const rejected = run(
      "git",
      ["commit", "--allow-empty", "-m", "invalid message"],
      repo,
      env,
    );
    assert.notEqual(rejected.status, 0);
    assert.match(rejected.stdout + rejected.stderr, /type-empty/);
    const accepted = commit(repo, env);
    assert.equal(accepted.status, 0, accepted.stdout + accepted.stderr);
  });
});

test("refreshes Graphify on branch switches, but not file checkouts", () => {
  withRepository((repo, env) => {
    assert.equal(commit(repo, env).status, 0);
    copyFileSync(
      join(root, ".husky", "post-checkout"),
      join(repo, ".husky", "post-checkout"),
    );
    const graphify = join(repo, "bin", "graphify");
    writeFileSync(
      graphify,
      '#!/bin/sh\necho "$*" >> "$HOME/graphify-calls"\nexit "${GRAPHIFY_STATUS:-0}"\n',
    );
    chmodSync(graphify, 0o755);
    writeFileSync(join(repo, "example.txt"), "example\n");
    assert.equal(run("git", ["add", "example.txt"], repo, env).status, 0);
    assert.equal(commit(repo, env).status, 0);

    const fileCheckout = run(
      "git",
      ["checkout", "--", "example.txt"],
      repo,
      env,
    );
    assert.equal(fileCheckout.status, 0, fileCheckout.stderr);
    const branchCheckout = run(
      "git",
      ["switch", "-c", "bugfix/other"],
      repo,
      env,
    );
    assert.equal(branchCheckout.status, 0, branchCheckout.stderr);
    assert.equal(
      readFileSync(join(repo, "graphify-calls"), "utf8"),
      "update . --force\n",
    );

    env.GRAPHIFY_STATUS = "1";
    const failed = run("git", ["switch", "feature/test"], repo, env);
    assert.notEqual(failed.status, 0);
    assert.match(failed.stderr, /Graphify error/);
    const branch = run("git", ["branch", "--show-current"], repo, env);
    assert.equal(branch.stdout.trim(), "feature/test");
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
      assert.match(result.stderr, /push blocked/i);
      const remoteRef = run(
        "git",
        ["--git-dir", remote, "rev-parse", "--verify", "refs/heads/test"],
        repo,
        env,
      );
      assert.notEqual(remoteRef.status, 0);
    } else {
      assert.equal(result.status, 0, result.stderr);
      assert.match(
        result.stdout + result.stderr,
        /pre-push: all checks passed/,
      );
    }
    assert.match(result.stdout + result.stderr, /pre-push: running tests/);
    assert.match(calls, /npm test/);
    if (failure === "test") assert.doesNotMatch(calls, /npm run typecheck/);
    else {
      assert.match(calls, /npm run typecheck/);
      assert.match(
        result.stdout + result.stderr,
        /pre-push: running typecheck/,
      );
    }
  });
});
