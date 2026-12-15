import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";

const checker = fileURLToPath(
  new URL("../scripts/check-coverage-ratchet.mjs", import.meta.url),
);
const thresholdFile = "coverage-thresholds.json";

function command(cwd: string, executable: string, args: string[]) {
  const result = spawnSync(executable, args, {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.com",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.com",
    },
  });
  if (result.error) throw result.error;
  return result;
}

function withBaseline(
  baseline: string | undefined,
  run: (repo: string, sha: string) => void,
) {
  const repo = mkdtempSync(join(tmpdir(), "coverage-ratchet-"));
  try {
    assert.equal(command(repo, "git", ["init", "-q"]).status, 0);
    if (baseline !== undefined) {
      writeFileSync(join(repo, thresholdFile), baseline);
      assert.equal(command(repo, "git", ["add", thresholdFile]).status, 0);
    }
    assert.equal(
      command(repo, "git", [
        "-c",
        "core.hooksPath=/dev/null",
        "commit",
        "--quiet",
        "--allow-empty",
        "-m",
        "baseline",
      ]).status,
      0,
    );
    const revision = command(repo, "git", ["rev-parse", "HEAD"]);
    assert.equal(revision.status, 0, revision.stderr);
    run(repo, revision.stdout.trim());
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}

function check(repo: string, baseline: string, contents: string) {
  writeFileSync(join(repo, thresholdFile), contents);
  return command(repo, process.execPath, [checker, baseline]);
}

test("accepts unchanged or raised thresholds and rejects either reduction", () => {
  withBaseline('{"lines":90,"branches":80}', (repo, sha) => {
    for (const thresholds of [
      '{"lines":90,"branches":80}',
      '{"lines":95,"branches":85}',
    ]) {
      const result = check(repo, sha, thresholds);
      assert.equal(result.status, 0, result.stderr);
    }
    for (const thresholds of [
      '{"lines":89,"branches":80}',
      '{"lines":90,"branches":79}',
    ]) {
      const result = check(repo, sha, thresholds);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /decrease/i);
    }
  });
});

test("establishes an initial baseline only when the revision exists", () => {
  withBaseline(undefined, (repo, sha) => {
    assert.equal(check(repo, sha, '{"lines":90,"branches":80}').status, 0);
    const missing = check(repo, "a".repeat(40), '{"lines":90,"branches":80}');
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /baseline/i);
  });
});

test("rejects malformed or missing threshold values in either revision", () => {
  withBaseline('{"lines":90,"branches":80}', (repo, sha) => {
    for (const contents of [
      '{"lines":90}',
      '{"lines":101,"branches":80}',
      '{"lines":90,"branches":79.5}',
      "not json",
    ]) {
      const result = check(repo, sha, contents);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /threshold/i);
    }
  });
  withBaseline('{"lines":"90","branches":80}', (repo, sha) => {
    const result = check(repo, sha, '{"lines":90,"branches":80}');
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /threshold/i);
  });
});
