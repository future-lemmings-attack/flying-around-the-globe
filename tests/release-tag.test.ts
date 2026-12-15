import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, test } from "vitest";

const script = fileURLToPath(
  new URL("../scripts/validate-release-tag.mjs", import.meta.url),
);
let directory: string;

beforeAll(() => {
  directory = mkdtempSync(join(tmpdir(), "release-tag-test-"));
  writeFileSync(join(directory, "package.json"), '{"version":"1.2.3"}');
});

afterAll(() => {
  if (directory) rmSync(directory, { recursive: true, force: true });
});

function validate(tag: string) {
  const result = spawnSync(process.execPath, [script, tag], {
    cwd: directory,
    encoding: "utf8",
  });
  if (result.error) throw result.error;
  return result;
}

test("accepts a release tag matching the package version", () => {
  const result = validate("v1.2.3");
  assert.equal(result.status, 0, result.stderr);
});

test("rejects malformed or mismatched release tags", () => {
  for (const tag of ["v1.2", "v01.2.3", "v1.2.3-beta", "v1.2.4"]) {
    const result = validate(tag);
    assert.notEqual(result.status, 0, tag);
    assert.match(result.stderr, /Invalid release tag|does not match/, tag);
  }
});
