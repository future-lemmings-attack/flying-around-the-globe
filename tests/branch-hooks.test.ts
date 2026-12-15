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

function withRepository(
  branch: string,
  check: (repo: string, env: NodeJS.ProcessEnv) => void,
) {
  const repo = mkdtempSync(join(tmpdir(), "flight-branch-test-"));
  const env = {
    ...process.env,
    HOME: repo,
    HUSKY: "1",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "Test",
    GIT_AUTHOR_EMAIL: "test@example.com",
    GIT_COMMITTER_NAME: "Test",
    GIT_COMMITTER_EMAIL: "test@example.com",
    PATH: `${join(repo, "bin")}${delimiter}${process.env.PATH ?? ""}`,
  };
  try {
    mkdirSync(join(repo, ".husky"));
    mkdirSync(join(repo, "bin"));
    copyFileSync(
      join(root, ".husky", "pre-commit"),
      join(repo, ".husky", "pre-commit"),
    );
    copyFileSync(join(root, "package.json"), join(repo, "package.json"));
    copyFileSync(
      join(root, "eslint.config.js"),
      join(repo, "eslint.config.js"),
    );
    symlinkSync(
      join(root, "node_modules"),
      join(repo, "node_modules"),
      "junction",
    );
    const npx = join(repo, "bin", "npx");
    writeFileSync(
      npx,
      '#!/bin/sh\nprintf "%s\\n" "$*" > "$HOME/lint-staged-ran"\n',
    );
    chmodSync(npx, 0o755);

    const init = run("git", ["init", "-b", branch], repo, env);
    assert.equal(init.status, 0, init.stderr);
    const prepare = run("npm", ["run", "prepare"], repo, env);
    assert.equal(prepare.status, 0, prepare.stderr);
    check(repo, env);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}

function commit(repo: string, env: NodeJS.ProcessEnv, message = "feat: test") {
  return run("git", ["commit", "--allow-empty", "-m", message], repo, env);
}

test.each([
  "feature/user-authentication",
  "feature/PROJ-123-login",
  "bugfix/invalid-api-response",
  "bugfix/PROJ-456-validation",
])("allows commits on %s and runs lint-staged", (branch) => {
  withRepository(branch, (repo, env) => {
    const result = commit(repo, env);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      readFileSync(join(repo, "lint-staged-ran"), "utf8"),
      "lint-staged\n",
    );
  });
});

test.each(["main", "develop", "test-branch", "fix/login", "hotfix/api-error"])(
  "blocks commits on %s before lint-staged",
  (branch) => {
    withRepository(branch, (repo, env) => {
      const result = commit(repo, env);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /commit blocked/i);
      assert.match(result.stderr, /feature\/<name>.*bugfix\/<name>/i);
      assert.equal(existsSync(join(repo, "lint-staged-ran")), false);
    });
  },
);

test("blocks commits in detached HEAD state", () => {
  withRepository("feature/test", (repo, env) => {
    assert.equal(commit(repo, env).status, 0);
    const checkout = run("git", ["checkout", "--detach"], repo, env);
    assert.equal(checkout.status, 0, checkout.stderr);
    const result = commit(repo, env);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /detached HEAD/);
  });
});

test("preserves other Husky hooks", () => {
  withRepository("feature/test", (repo, env) => {
    const hook = join(repo, ".husky", "commit-msg");
    writeFileSync(
      hook,
      '#!/bin/sh\necho "commit message rejected" >&2\nexit 1\n',
    );
    chmodSync(hook, 0o755);
    const result = commit(repo, env, "invalid message");
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /commit message rejected/);
    assert.equal(
      readFileSync(join(repo, "lint-staged-ran"), "utf8"),
      "lint-staged\n",
    );
  });
});

test.each(["feature/", "bugfix/"])(
  "rejects an empty branch suffix for %s",
  (branch) => {
    withRepository("feature/test", (repo, env) => {
      const git = join(repo, "bin", "git");
      writeFileSync(git, `#!/bin/sh\nprintf '%s\\n' '${branch}'\n`);
      chmodSync(git, 0o755);
      const result = run("sh", [join(repo, ".husky", "pre-commit")], repo, env);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /non-empty name/);
      assert.equal(existsSync(join(repo, "lint-staged-ran")), false);
    });
  },
);

test("blocks commits when Git cannot determine the branch", () => {
  withRepository("feature/test", (repo, env) => {
    const git = join(repo, "bin", "git");
    writeFileSync(git, "#!/bin/sh\nexit 1\n");
    chmodSync(git, 0o755);
    const result = run("sh", [join(repo, ".husky", "pre-commit")], repo, env);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /unable to determine the current branch/);
    assert.equal(existsSync(join(repo, "lint-staged-ran")), false);
  });
});
