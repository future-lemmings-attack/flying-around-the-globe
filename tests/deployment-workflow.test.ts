import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "vitest";

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function deploymentAllowed(
  event: "pull_request" | "push",
  branch: string,
  internal: boolean,
  checks: string,
  smoke: string,
  cancelled = false,
) {
  const ci = read(".github/workflows/ci.yml");
  const job = ci.split("\n  deploy:\n")[1];
  assert.ok(job, "CI must contain a gated deploy job");
  const condition = job.match(/if: \$\{\{([\s\S]*?)\}\}/)?.[1];
  assert.ok(condition, "deploy job must have an explicit condition");
  return runInNewContext(
    condition.replace(/cancelled\(\)/g, String(cancelled)),
    {
      github: {
        event_name: event,
        ref: `refs/heads/${branch}`,
        base_ref: branch,
        repository: "owner/repo",
        event: {
          pull_request: {
            head: {
              repo: { full_name: internal ? "owner/repo" : "fork/repo" },
            },
          },
        },
      },
      needs: { checks: { result: checks }, smoke: { result: smoke } },
    },
  );
}

test.each(["develop", "main"])(
  "deploys an internal PR to %s only after both checks succeed",
  (branch) => {
    assert.equal(
      deploymentAllowed("pull_request", branch, true, "success", "success"),
      true,
    );
    for (const result of ["failure", "cancelled", "skipped"]) {
      assert.equal(
        deploymentAllowed("pull_request", branch, true, result, "success"),
        false,
      );
      assert.equal(
        deploymentAllowed("pull_request", branch, true, "success", result),
        false,
      );
    }
    assert.equal(
      deploymentAllowed("pull_request", branch, false, "success", "success"),
      false,
    );
  },
);

test("deploys only successful main pushes, with PR-only smoke skipped", () => {
  assert.equal(
    deploymentAllowed("push", "main", true, "success", "skipped"),
    true,
  );
  assert.equal(
    deploymentAllowed("push", "develop", true, "success", "skipped"),
    false,
  );
  assert.equal(
    deploymentAllowed("push", "main", true, "failure", "skipped"),
    false,
  );
  assert.equal(
    deploymentAllowed("push", "main", true, "success", "failure"),
    false,
  );
  assert.equal(
    deploymentAllowed("push", "main", true, "success", "skipped", true),
    false,
  );
});

test("configures the build, private files and runtime consistently", () => {
  const config = JSON.parse(read("vercel.json"));
  assert.equal(config.framework, "vite");
  assert.equal(config.buildCommand, "npm run build");
  assert.equal(config.outputDirectory, "dist");
  assert.equal(config.git.deploymentEnabled, false);
  assert.equal(JSON.parse(read("package.json")).engines.node, ">=24");
  assert.match(read(".gitignore"), /^\.vercel\/$/m);
  assert.match(read(".vercelignore"), /^\.env$/m);
  assert.match(read(".vercelignore"), /^\.env\.\*$/m);
});

test("publishes only from the gated run and reports a successful preview", () => {
  const ci = read(".github/workflows/ci.yml");
  const deploy = read(".github/workflows/deploy.yml");
  assert.match(ci, /needs: \[checks, smoke\]/);
  assert.match(ci, /uses: \.\/\.github\/workflows\/deploy\.yml/);
  assert.match(deploy, /workflow_call:/);
  assert.match(deploy, /vercel.*--prod/);
  assert.match(deploy, /pulls\.get/);
  assert.match(deploy, /pull\.base\.sha !== process\.env\.EXPECTED_BASE/);
  assert.match(deploy, /pull\.head\.sha !== process\.env\.EXPECTED_HEAD/);
  assert.match(deploy, /issues\.createComment/);
  assert.match(deploy, /ref: \$\{\{ github\.sha \}\}/);
  assert.match(deploy, /VERCEL_TOKEN/);
  assert.match(deploy, /VERCEL_ORG_ID/);
  assert.match(deploy, /VERCEL_PROJECT_ID/);
});
