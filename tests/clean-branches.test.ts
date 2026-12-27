// Acceptance tests of scripts/clean-branches.sh against throwaway repositories.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  accessSync,
  constants,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const script = join(root, "scripts", "clean-branches.sh");

/** Builds an origin with main and develop plus a clone, runs the check, removes both. */
function withClone(check: (repo: ReturnType<typeof helpers>) => void) {
  const dir = mkdtempSync(join(tmpdir(), "flight-clean-test-"));
  try {
    check(helpers(dir));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function helpers(dir: string) {
  const work = join(dir, "work");
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: dir,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "Test",
    GIT_AUTHOR_EMAIL: "test@example.com",
    GIT_COMMITTER_NAME: "Test",
    GIT_COMMITTER_EMAIL: "test@example.com",
  };
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  const git = (...args: string[]) => {
    const result = spawnSync("git", args, { cwd: work, env, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const init = spawnSync(
    "git",
    ["init", "--bare", "-b", "main", join(dir, "origin.git")],
    { env },
  );
  assert.equal(init.status, 0);
  const clone = spawnSync("git", ["clone", join(dir, "origin.git"), work], {
    env,
  });
  assert.equal(clone.status, 0);
  git("switch", "-c", "main");
  git("commit", "--allow-empty", "-m", "init");
  git("push", "origin", "main");
  git("switch", "-c", "develop");
  git("push", "-u", "origin", "develop");

  /** Creates a pushed branch with one commit and returns its short hash. */
  const branch = (name: string, merged: boolean) => {
    git("switch", "-c", name, "develop");
    git("commit", "--allow-empty", "-m", name);
    const hash = git("rev-parse", "--short", "HEAD");
    git("push", "-u", "origin", name);
    git("switch", "develop");
    if (merged) {
      git("merge", "--no-ff", "-m", `merge ${name}`, name);
      git("push", "origin", "develop");
    }
    return hash;
  };
  const branches = () =>
    git("for-each-ref", "--format=%(refname:short)", "refs/heads").split("\n");
  const run = (cwd: string, args: string[]) =>
    spawnSync("bash", [script, ...args], { cwd, env, encoding: "utf8" });
  /** Runs the script in the clone, or with `clean.in` in another directory. */
  const clean = Object.assign((...args: string[]) => run(work, args), {
    in: (cwd: string) => run(cwd, []),
  });
  return { dir, work, git, branch, branches, clean };
}

test("AC1: deletes a merged branch and prints its name and hash", () => {
  withClone(({ branch, branches, clean }) => {
    const hash = branch("feature/a", true);
    const result = clean();
    assert.equal(result.status, 0, result.stderr);
    assert.ok(
      result.stdout.includes(`Törölve: feature/a (${hash})`),
      result.stdout,
    );
    assert.ok(!branches().includes("feature/a"));
  });
});

test("AC2: keeps an unmerged branch even if its remote branch is gone", () => {
  withClone(({ git, branch, branches, clean }) => {
    branch("feature/b", false);
    git("push", "origin", "--delete", "feature/b");
    assert.equal(clean().status, 0);
    assert.ok(branches().includes("feature/b"));
  });
});

test("AC3: keeps main and develop", () => {
  withClone(({ git, branches, clean }) => {
    git("switch", "-c", "feature/other");
    git("commit", "--allow-empty", "-m", "other");
    const result = clean();
    assert.equal(result.status, 0, result.stderr);
    assert.ok(branches().includes("main"));
    assert.ok(branches().includes("develop"));
  });
});

test("AC4: keeps the checked out branch", () => {
  withClone(({ git, branch, branches, clean }) => {
    branch("feature/a", true);
    git("switch", "feature/a");
    const result = clean();
    assert.equal(result.status, 0, result.stderr);
    assert.ok(branches().includes("feature/a"));
  });
});

test("AC5: skips a branch checked out in another worktree", () => {
  withClone(({ dir, git, branch, branches, clean }) => {
    branch("feature/a", true);
    git("worktree", "add", join(dir, "other"), "feature/a");
    const result = clean();
    assert.equal(result.status, 0, result.stderr);
    assert.ok(
      result.stdout.includes("Kihagyva (ki van csekkolva): feature/a"),
      result.stdout,
    );
    assert.ok(branches().includes("feature/a"));
  });
});

test("AC6: --dry-run lists without deleting", () => {
  withClone(({ branch, branches, clean }) => {
    const hash = branch("feature/a", true);
    const result = clean("--dry-run");
    assert.equal(result.status, 0, result.stderr);
    assert.ok(
      result.stdout.includes(`Törölhető: feature/a (${hash})`),
      result.stdout,
    );
    assert.ok(result.stdout.includes("Semmi nem törlődött."));
    assert.ok(branches().includes("feature/a"));
  });
});

test("AC7: uses the fetched origin/develop, not a stale one", () => {
  withClone(({ git, branch, branches, clean }) => {
    const old = git("rev-parse", "develop");
    branch("feature/a", true);
    git("reset", "--hard", old);
    git("update-ref", "refs/remotes/origin/develop", old);
    const result = clean();
    assert.equal(result.status, 0, result.stderr);
    assert.ok(!branches().includes("feature/a"));
  });
});

test("AC8: reports when there is nothing to delete", () => {
  withClone(({ clean }) => {
    const result = clean();
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.includes("Nincs törölhető ág."), result.stdout);
  });
});

test("AC9: deletes nothing if the fetch fails", () => {
  withClone(({ dir, git, branch, branches, clean }) => {
    branch("feature/a", true);
    git("remote", "set-url", "origin", join(dir, "missing.git"));
    const result = clean();
    assert.equal(result.status, 1);
    assert.notEqual(result.stderr, "");
    assert.ok(branches().includes("feature/a"));
  });
});

test("AC10: rejects an unknown argument", () => {
  withClone(({ branch, branches, clean }) => {
    branch("feature/a", true);
    const result = clean("--force");
    assert.equal(result.status, 2);
    assert.ok(result.stderr.includes("Használat:"), result.stderr);
    assert.ok(branches().includes("feature/a"));
  });
});

test("AC11: leaves the remote branches unchanged", () => {
  withClone(({ git, branch, clean }) => {
    branch("feature/a", true);
    const before = git("ls-remote", "origin");
    assert.equal(clean().status, 0);
    assert.equal(git("ls-remote", "origin"), before);
  });
});

test("AC12: package.json runs the executable script", () => {
  const { scripts } = JSON.parse(
    readFileSync(join(root, "package.json"), "utf8"),
  );
  assert.equal(scripts["branch:clean"], "bash scripts/clean-branches.sh");
  accessSync(script, constants.X_OK);
});

test("AC13: the development document describes the command", () => {
  const text = readFileSync(join(root, "docs", "development.md"), "utf8");
  assert.ok(text.includes("npm run branch:clean"));
  assert.ok(text.includes("--dry-run"));
});

test("deletes the rest when one deletion fails", () => {
  withClone(({ work, branch, branches, clean }) => {
    branch("feature/a", true);
    branch("feature/c", true);
    // A lock file makes git refuse to delete this one ref.
    writeFileSync(join(work, ".git", "refs", "heads", "feature", "a.lock"), "");
    const result = clean();
    assert.equal(result.status, 1);
    assert.deepEqual(
      branches().filter((name) => name.startsWith("feature/")),
      ["feature/a"],
    );
  });
});

test("fails outside a git repository", () => {
  withClone(({ dir, clean }) => {
    const result = clean.in(dir);
    assert.equal(result.status, 1);
    assert.notEqual(result.stderr, "");
  });
});

test("works with a detached HEAD", () => {
  withClone(({ git, branch, branches, clean }) => {
    branch("feature/a", true);
    git("checkout", "--detach");
    const result = clean();
    assert.equal(result.status, 0, result.stderr);
    assert.ok(!branches().includes("feature/a"));
  });
});

test("works from a subdirectory", () => {
  withClone(({ work, branch, branches, clean }) => {
    branch("feature/a", true);
    mkdirSync(join(work, "sub"));
    const result = clean.in(join(work, "sub"));
    assert.equal(result.status, 0, result.stderr);
    assert.ok(!branches().includes("feature/a"));
  });
});

test("rejects a second argument", () => {
  withClone(({ branch, branches, clean }) => {
    branch("feature/a", true);
    const result = clean("--dry-run", "--force");
    assert.equal(result.status, 2);
    assert.ok(branches().includes("feature/a"));
  });
});
