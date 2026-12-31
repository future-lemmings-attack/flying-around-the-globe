import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { test } from "vitest";
import playwrightConfig from "../playwright.config.ts";

const { parseConfigFileTextToJson } = ts;
const url = (path: string) => new URL(`../${path}`, import.meta.url);
const read = (path: string) => readFileSync(url(path), "utf8");
const deployWorkflow = () => read(".github/workflows/deploy.yml");

/** A ci.yml `deploy` jobjának szövege (a fájl utolsó jobja). */
function deployJob() {
  const job = read(".github/workflows/ci.yml").split("\n  deploy:\n")[1];
  assert.ok(job, "CI must contain a gated deploy job");
  return job;
}

/** Egy szimulált GitHub esemény; a hiányzó mezők alapértéke a sikeres saját PR. */
interface Scenario {
  event: "pull_request" | "push";
  /** push esetén a push ága, PR esetén a célág */
  branch: string;
  checks?: string;
  smoke?: string;
  /** a PR forrásrepója */
  head?: string;
  /** a PR megnyitója */
  author?: string;
  cancelled?: boolean;
}

/**
 * Kiértékeli a deploy job feltételét egy szimulált GitHub eseményre.
 * @param scenario az esemény és a korábbi jobok eredménye
 * @returns true, ha a deploy elindulna
 */
function deploymentAllowed({
  event,
  branch,
  checks = "success",
  smoke = event === "push" ? "skipped" : "success",
  head = "owner/repo",
  author = "teammate",
  cancelled = false,
}: Scenario): boolean {
  const condition = deployJob().match(/if: \$\{\{([\s\S]*?)\}\}/)?.[1];
  assert.ok(condition, "deploy job must have an explicit condition");
  const isPush = event === "push";
  return runInNewContext(condition, {
    cancelled: () => cancelled,
    github: {
      event_name: event,
      ref: isPush ? `refs/heads/${branch}` : "refs/pull/12/merge",
      base_ref: isPush ? "" : branch,
      repository: "owner/repo",
      event: isPush
        ? {}
        : {
            pull_request: {
              head: { repo: { full_name: head } },
              user: { login: author },
            },
          },
    },
    needs: { checks: { result: checks }, smoke: { result: smoke } },
  });
}

/**
 * Futtatja egy workflow egyik `run` blokkját, hamis npx és gh parancsokkal.
 * @param step a lépés neve a workflow-ban
 * @param env a lépés környezeti változói
 * @param workflow a workflow szövege; alapból a deploy.yml
 * @returns kilépési kód, kimenet, a hívott parancsok és a lépés kimeneti változói
 */
function runStep(
  step: string,
  env: Record<string, string>,
  workflow = deployWorkflow(),
) {
  const block = workflow
    .split(`- name: ${step}\n`)[1]
    ?.match(/ {8}run: \|\n((?: {10}.*\n|\n)+)/)?.[1];
  assert.ok(block, `step "${step}" must have a run block`);
  const bin = mkdtempSync(join(tmpdir(), "deploy-step-"));
  const calls = join(bin, "calls");
  const output = join(bin, "output");
  writeFileSync(calls, "");
  writeFileSync(output, "");
  const json = JSON.stringify({
    preview: { urls: ["https://pr-12-site.team.workers.dev"] },
  });
  const stub = (name: string) =>
    `#!/usr/bin/env bash\necho "${name} $*" >> "$CALLS"\n` +
    `[[ "$*" == *--json* ]] && echo '${json}'\nexit "\${STUB_EXIT:-0}"\n`;
  for (const name of ["npx", "gh"]) {
    writeFileSync(join(bin, name), stub(name), { mode: 0o755 });
  }
  try {
    const result = spawnSync("bash", ["-c", block.replace(/^ {10}/gm, "")], {
      encoding: "utf8",
      env: {
        PATH: `${bin}${delimiter}${process.env.PATH}`,
        CALLS: calls,
        GITHUB_OUTPUT: output,
        WRANGLER_VERSION: "0.0.0",
        ...env,
      },
    });
    return {
      status: result.status,
      log: result.stdout + result.stderr,
      calls: readFileSync(calls, "utf8"),
      output: readFileSync(output, "utf8"),
    };
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
}

const credentials = {
  CLOUDFLARE_API_TOKEN: "token",
  CLOUDFLARE_ACCOUNT_ID: "account",
};

test("AC1: main push deploys only after successful checks", () => {
  const main = { event: "push", branch: "main" } as const;
  assert.equal(deploymentAllowed(main), true);
  for (const checks of ["failure", "cancelled", "skipped"]) {
    assert.equal(deploymentAllowed({ ...main, checks }), false);
  }
  assert.equal(deploymentAllowed({ ...main, cancelled: true }), false);
});

test("AC2: internal pull requests get a preview, whoever the author is", () => {
  assert.match(deployJob(), /^ {4}needs: \[checks, smoke\]$/m);
  for (const branch of ["main", "develop"]) {
    const pull = { event: "pull_request", branch } as const;
    for (const author of ["owner", "teammate"]) {
      assert.equal(deploymentAllowed({ ...pull, author }), true);
    }
    for (const result of ["failure", "cancelled", "skipped"]) {
      assert.equal(deploymentAllowed({ ...pull, checks: result }), false);
      assert.equal(deploymentAllowed({ ...pull, smoke: result }), false);
    }
  }
});

test("AC3: forks, Dependabot and other branches never deploy", () => {
  const pull = { event: "pull_request", branch: "develop" } as const;
  assert.equal(deploymentAllowed({ ...pull, head: "fork/repo" }), false);
  assert.equal(
    deploymentAllowed({ ...pull, author: "dependabot[bot]" }),
    false,
  );
  assert.equal(deploymentAllowed({ ...pull, branch: "feature/x" }), false);
  assert.equal(deploymentAllowed({ event: "push", branch: "develop" }), false);
  // A deploy csak a CI-ból hívható, saját eseményre nem indul.
  const triggers = deployWorkflow().match(/^on:\n((?: {2}.*\n)+)/m)?.[1];
  assert.deepEqual(triggers?.match(/^ {2}\S+/gm), ["  workflow_call:"]);
});

test("AC4: deploys the checked artifact to production or a PR preview", () => {
  const artifact = /-artifact@v\d+\n\s+with:\n\s+name: dist\n\s+path: dist/;
  assert.match(read(".github/workflows/ci.yml"), artifact);
  assert.match(deployWorkflow(), artifact);
  assert.match(deployWorkflow(), /WRANGLER_VERSION: \d+\.\d+\.\d+$/m);
  assert.doesNotMatch(
    deployWorkflow(),
    /npm (ci|install|run)|continue-on-error/,
  );

  const production = runStep("Deploy to Cloudflare", {
    ...credentials,
    EVENT_NAME: "push",
    PR_NUMBER: "",
  });
  assert.equal(production.status, 0, production.log);
  assert.equal(production.calls, "npx --yes wrangler@0.0.0 deploy\n");

  const preview = runStep("Deploy to Cloudflare", {
    ...credentials,
    EVENT_NAME: "pull_request",
    PR_NUMBER: "12",
  });
  assert.equal(preview.status, 0, preview.log);
  assert.equal(
    preview.calls,
    "npx --yes wrangler@0.0.0 preview --name pr-12 --json\n",
  );
  assert.equal(preview.output, "url=https://pr-12-site.team.workers.dev\n");

  for (const EVENT_NAME of ["push", "pull_request"]) {
    const failed = runStep("Deploy to Cloudflare", {
      ...credentials,
      EVENT_NAME,
      PR_NUMBER: "12",
      STUB_EXIT: "1",
    });
    assert.notEqual(failed.status, 0, `${EVENT_NAME} must report the failure`);
  }
});

test("AC5: keeps one pull request comment with the preview URL", () => {
  assert.match(
    deployWorkflow(),
    /- name: Comment preview URL\n\s+if: github\.event_name == 'pull_request'\n/,
  );
  const { status, calls, log } = runStep("Comment preview URL", {
    PR_NUMBER: "12",
    PREVIEW_URL: "https://pr-12-site.team.workers.dev",
  });
  assert.equal(status, 0, log);
  assert.match(calls, /^gh pr comment 12 --edit-last --create-if-none /);
  assert.match(calls, /https:\/\/pr-12-site\.team\.workers\.dev/);
});

test("AC6: a missing Cloudflare secret stops the deploy before wrangler", () => {
  for (const missing of Object.keys(credentials)) {
    const { status, log, calls } = runStep("Deploy to Cloudflare", {
      ...credentials,
      [missing]: "",
      EVENT_NAME: "push",
      PR_NUMBER: "",
    });
    assert.notEqual(status, 0);
    assert.match(log, /::error::.*CLOUDFLARE_API_TOKEN.*CLOUDFLARE_ACCOUNT_ID/);
    assert.equal(calls, "");
  }
});

test("AC7: uses least privilege and no Vercel credentials", () => {
  for (const source of [deployJob(), deployWorkflow()]) {
    const granted = source.match(/permissions:\n((?:\s+[\w-]+: \w+\n)+)/)?.[1];
    assert.deepEqual(granted?.trim().split(/\n\s+/).sort(), [
      "contents: read",
      "pull-requests: write",
    ]);
    for (const name of Object.keys(credentials)) {
      assert.ok(source.includes(`${name}: \${{ secrets.${name} }}`), name);
    }
  }
  for (const file of ["ci", "deploy", "release"]) {
    assert.doesNotMatch(read(`.github/workflows/${file}.yml`), /vercel/i);
  }
});

test("AC8: wrangler serves dist as static assets on workers.dev", () => {
  const { config, error } = parseConfigFileTextToJson(
    "wrangler.jsonc",
    read("wrangler.jsonc"),
  );
  assert.equal(error, undefined);
  assert.equal(config.name, "flying-around-the-globe");
  assert.match(config.compatibility_date, /^\d{4}-\d{2}-\d{2}$/);
  // KAN-58: the Worker serves /earth/* and hands the rest to the static files.
  assert.equal(config.assets.directory, "./dist");
  assert.equal(config.workers_dev, true);
  // A Worker a gyökérről szolgál ki, nem kell külön alapútvonal.
  assert.doesNotMatch(read("package.json"), /--base/);
});

test("AC9: Vercel configuration is gone, local metadata stays ignored", () => {
  assert.equal(existsSync(url("vercel.json")), false);
  assert.equal(existsSync(url(".vercelignore")), false);
  const ignored = execFileSync(
    "git",
    ["check-ignore", "--no-index", ".vercel/x", ".wrangler/x"],
    { cwd: fileURLToPath(url(".")), encoding: "utf8" },
  );
  assert.deepEqual(ignored.trim().split("\n"), [".vercel/x", ".wrangler/x"]);
});

test("AC10: developer docs describe the Cloudflare deployment", () => {
  const docs = read("docs/ci.md");
  assert.match(docs, /^## Cloudflare deployment$/m);
  assert.match(docs, /^### One-time administrator setup$/m);
  assert.match(docs, /^### Runtime secrets$/m);
  assert.match(docs, /^### Verify$/m);
  for (const name of Object.keys(credentials)) assert.ok(docs.includes(name));
  for (const file of ["docs/ci.md", "README.md"]) {
    assert.doesNotMatch(read(file), /vercel|github\s+pages/i);
  }
});

// --- KAN-30: a kiadási build elkülönítése ---

const ciWorkflow = () => read(".github/workflows/ci.yml");
const root = fileURLToPath(url("."));
const switchName = "EARTH_RELEASE_ENABLED";
const releaseValues = {
  VITE_EARTH_ASSET_SOURCE: "remote",
  VITE_EARTH_ASSET_BASE_URL: "/earth",
  VITE_EARTH_RESOLUTION: "4k",
  VITE_EARTH_DEBUG: "false",
};

/** A ci.yml egyik jobjának szövege, a következő jobig. */
function ciJob(name: string) {
  const job = ciWorkflow()
    .split(`\n  ${name}:\n`)[1]
    ?.split(/\n {2}\S/)[0];
  assert.ok(job, `CI must contain the ${name} job`);
  return `${job}\n`;
}

/** A checks job lépéseinek szövege, a futás sorrendjében. */
const checkSteps = () =>
  ciJob("checks")
    .split(/^ {6}- /m)
    .slice(1);

/** Egy `run: <parancs>` alakú lépés sorszáma a checks jobban. */
function stepIndex(command: string) {
  const index = checkSteps().findIndex((step) =>
    step.split("\n").some((line) => line.trim() === `run: ${command}`),
  );
  assert.notEqual(index, -1, `checks must run "${command}"`);
  return index;
}

/** Az esemény, amelyre a build változóit kiszámoljuk. */
interface Run {
  event: "pull_request" | "push" | "workflow_dispatch";
  branch: string;
  /** a repóváltozó értéke; undefined, ha nincs létrehozva */
  enabled?: string;
}

/**
 * Végigjátssza a checks jobot a buildig: kiértékeli a feltételeket, és lefuttatja
 * az azonosítóval rendelkező lépések parancsait.
 * @param run a szimulált esemény és a kapcsoló értéke
 * @returns a build lépés saját env változói, a GitHub saját változóival együtt
 */
function buildEnv({ event, branch, enabled }: Run): Record<string, string> {
  const isPull = event === "pull_request";
  const github = {
    event_name: event,
    ref: isPull ? "refs/pull/12/merge" : `refs/heads/${branch}`,
    base_ref: isPull ? branch : "",
  };
  const vars = enabled === undefined ? {} : { [switchName]: enabled };
  const steps: Record<string, { outputs: Record<string, string> }> = {};
  const evaluate = (code: string): unknown =>
    runInNewContext(code, { github, vars, steps });

  const all = checkSteps();
  const build = stepIndex("npm run build");
  for (const step of all.slice(0, build)) {
    const id = step.match(/^ {8}id: (\S+)$/m)?.[1];
    if (!id) continue;
    const name = step.match(/^name: (.+)$/m)?.[1];
    const condition = step.match(/^ {8}if: (?:\$\{\{)?(.+?)(?:\}\})?$/m)?.[1];
    assert.ok(name && condition, `step "${id}" needs a name and a condition`);
    steps[id] = { outputs: {} };
    if (!evaluate(condition)) continue;
    const { status, log, output } = runStep(name, {}, ciWorkflow());
    assert.equal(status, 0, log);
    for (const line of output.trim().split("\n")) {
      const [key, ...value] = line.split("=");
      steps[id].outputs[key] = value.join("=");
    }
  }

  const block = all[build].match(/^ {8}env:\n((?: {10}.*\n)+)/m)?.[1] ?? "";
  const env = [...block.matchAll(/^ {10}(\w+): (.*)$/gm)].map(
    ([, key, value]) => [
      key,
      value
        .replace(/^(["'])(.*)\1$/, "$2")
        .replace(/\$\{\{(.+?)\}\}/g, (_, code) => String(evaluate(code) ?? "")),
    ],
  );
  return {
    ...Object.fromEntries(env),
    GITHUB_EVENT_NAME: event,
    GITHUB_REF: github.ref,
  };
}

/**
 * Lefuttat egy Vite-parancsot a valódi projektben, egy szimulált CI-környezetben.
 * @param args a Vite argumentumai
 * @param env a szimulált környezet, például a buildEnv() eredménye
 * @returns a kilépési kód és a kimenet; elinduló szervernél a kód null
 */
function runVite(args: string[], env: Record<string, string>) {
  const inherited = { ...process.env };
  for (const name of [
    ...Object.keys(releaseValues),
    ...[switchName, "EARTH_LOCAL_DIR", "NODE_ENV", "VITEST"],
  ])
    delete inherited[name];
  const result = spawnSync(
    process.execPath,
    // --bypass-lock: a többi tesztfájl párhuzamosan ugyanezt a projektet futtatja.
    [join(root, "node_modules/vite/bin/vite.js"), ...args, "--bypass-lock"],
    {
      cwd: root,
      encoding: "utf8",
      env: { ...inherited, ...env },
      timeout: 60_000,
    },
  );
  return { status: result.status, log: result.stdout + result.stderr };
}

/** Ideiglenes mappába buildel, és átadja az eredményt meg a mappát. */
function withBuild(
  env: Record<string, string>,
  check: (result: ReturnType<typeof runVite>, folder: string) => void,
) {
  const folder = mkdtempSync(join(tmpdir(), "kan30-build-"));
  try {
    const args = ["build", "--outDir", folder, "--emptyOutDir"];
    check(runVite(args, env), folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const pulls = ["develop", "main"].map(
  (branch) => ({ event: "pull_request", branch }) as const,
);
const mainPush = { event: "push", branch: "main" } as const;
const switchStates = [undefined, "", "false", "true"];

test("KAN-30 AC1: an invalid lock stops CI before the build and the deploy", () => {
  const install = stepIndex("npm ci");
  assert.equal(stepIndex("npm run check:earth:lock"), install + 1);
  assert.ok(install + 1 < stepIndex("npm run build"));
  assert.doesNotMatch(
    ciJob("checks"),
    /continue-on-error|check:earth:lock.*\|/,
  );

  const folder = mkdtempSync(join(tmpdir(), "kan30-lock-"));
  try {
    writeFileSync(join(folder, "earth-assets.lock.json"), "{}");
    const command = JSON.parse(read("package.json")).scripts[
      "check:earth:lock"
    ].replace("scripts/", join(root, "scripts/"));
    const { status } = spawnSync("bash", ["-c", command], { cwd: folder });
    assert.equal(status, 1);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }

  assert.match(ciJob("smoke"), /^ {4}needs: checks$/m);
  for (const run of [mainPush, ...pulls])
    assert.equal(deploymentAllowed({ ...run, checks: "failure" }), false);
});

test("KAN-30 AC2: the existing checks and the PR smoke test are kept", () => {
  const commands = [
    "npm run lint",
    "npm run format:check",
    "npm test",
    "npm run build",
    'node scripts/check-coverage-ratchet.mjs "$BASE_SHA"',
  ].map(stepIndex);
  assert.deepEqual(
    commands,
    [...commands].sort((a, b) => a - b),
  );
  assert.match(ciJob("checks"), /npm run test:coverage 2>&1/);

  const smoke = ciJob("smoke");
  assert.match(smoke, /- run: npm run test:smoke -- --shard=/);
  const condition = smoke.match(/^ {4}if: (.+)$/m)?.[1];
  assert.ok(condition);
  const runs = (event_name: string, base_ref: string) =>
    runInNewContext(condition, { github: { event_name, base_ref } });
  assert.equal(runs("pull_request", "develop"), true);
  assert.equal(runs("pull_request", "main"), true);
  assert.equal(runs("push", ""), false);
});

test("KAN-30 AC3: develop pushes and pull requests never get the remote source", () => {
  for (const run of [{ event: "push", branch: "develop" } as const, ...pulls])
    for (const enabled of switchStates) {
      const env = buildEnv({ ...run, enabled });
      const label = `${run.event} ${run.branch} ${enabled}`;
      assert.equal(env.VITE_EARTH_ASSET_SOURCE, "local", label);
      assert.equal(env.VITE_EARTH_ASSET_BASE_URL, "", label);
    }
});

test("KAN-30 AC4: a pull request uses the sample and rejects a remote source", () => {
  assert.match(read("playwright.config.ts"), /--mode smoke/);
  for (const pull of pulls) {
    const env = {
      ...buildEnv({ ...pull, enabled: "true" }),
      VITE_EARTH_ASSET_SOURCE: "remote",
    };
    withBuild(env, ({ status, log }, folder) => {
      assert.equal(status, 1, log);
      assert.match(log, /VITE_EARTH_ASSET_SOURCE/);
      assert.match(log, /EARTH_RELEASE_ENABLED/);
      assert.deepEqual(readdirSync(folder), []);
    });
    const smoke = runVite(["--mode", "smoke", "--port", "0"], env);
    assert.equal(smoke.status, 1, smoke.log);
    assert.match(smoke.log, /VITE_EARTH_ASSET_SOURCE/);
  }
}, 120_000);

test("KAN-30 AC5: a main push keeps earth.png while the switch is off", () => {
  for (const enabled of [undefined, "false"]) {
    const env = buildEnv({ ...mainPush, enabled });
    assert.equal(env.VITE_EARTH_ASSET_SOURCE, "local");
    withBuild(env, ({ status, log }, folder) => {
      assert.equal(status, 0, log);
      const built = readFileSync(join(folder, "earth.png"));
      assert.ok(built.equals(readFileSync(url("public/earth.png"))));
    });
  }
}, 120_000);

test("KAN-30 AC6: only an enabled main push builds with the release values", () => {
  const env = buildEnv({ ...mainPush, enabled: "true" });
  for (const [name, value] of Object.entries(releaseValues))
    assert.equal(env[name], value, name);
  // Az értékeket a checkSource() is elfogadja.
  withBuild(env, ({ status, log }) => assert.equal(status, 0, log));

  for (const enabled of [undefined, "", "false", "1", "yes"])
    assert.equal(
      buildEnv({ ...mainPush, enabled }).VITE_EARTH_ASSET_SOURCE,
      "local",
    );
  // Később felvett kézi indításnál a ref is main, ezért az esemény is számít.
  const manual = { event: "workflow_dispatch", branch: "main" } as const;
  assert.equal(
    buildEnv({ ...manual, enabled: "true" }).VITE_EARTH_ASSET_SOURCE,
    "local",
  );
  // A változókat csak a build lépés kapja meg, a tesztek nem.
  const steps = checkSteps();
  const build = steps.splice(stepIndex("npm run build"), 1)[0];
  assert.match(build, /VITE_EARTH_ASSET_SOURCE/);
  const others = [ciWorkflow().split("\njobs:\n")[0], ...steps];
  for (const text of [...others, ciJob("smoke"), deployJob()])
    assert.doesNotMatch(text, /VITE_EARTH/);
}, 120_000);

test("KAN-30 AC7: the switch is only read and is documented as off", () => {
  for (const file of readdirSync(url(".github/workflows"))) {
    const text = read(`.github/workflows/${file}`);
    const rest = text
      .replaceAll(`${switchName}: \${{ vars.${switchName} }}`, "")
      .replaceAll(`vars.${switchName} == 'true'`, "");
    assert.ok(!rest.includes(switchName), file);
    assert.doesNotMatch(text, /gh variable/, file);
  }
  assert.ok(ciWorkflow().includes(`vars.${switchName} == 'true'`));
  const section = read("docs/ci.md").split("\n### Earth release switch\n")[1];
  assert.ok(section, "docs/ci.md must describe the switch");
  assert.match(section, /EARTH_RELEASE_ENABLED/);
  assert.match(section, /off until the Worker/i);
});

test("KAN-30 AC8: every run creates exactly one dist package", () => {
  const count = (text: string, pattern: RegExp) =>
    [...text.matchAll(pattern)].length;
  const build = /npm run build|vite build/g;
  assert.equal(count(ciWorkflow(), build), 1);
  assert.equal(count(ciWorkflow(), /upload-artifact@/g), 1);
  assert.equal(count(deployWorkflow(), build), 0);
  assert.equal(count(deployWorkflow(), /upload-artifact@/g), 0);
  // A build feltétel nélkül fut, így minden futásban elkészül a csomag.
  const step = checkSteps()[stepIndex("npm run build")];
  assert.doesNotMatch(step, /^ {8}if:/m);
});

test("KAN-30 AC9: the deploy publishes the checked dist without a rebuild", () => {
  const upload = checkSteps().findIndex((s) => s.includes("upload-artifact@"));
  assert.equal(upload, stepIndex("npm run build") + 1);
  const steps = deployWorkflow().split(/^ {6}- /m);
  const download = steps.findIndex((s) => s.includes("download-artifact@"));
  const deploy = steps.findIndex((s) => s.startsWith("name: Deploy to"));
  assert.match(steps[download], /name: dist\n\s+path: dist\n/);
  assert.ok(download < deploy);
  assert.doesNotMatch(deployWorkflow(), /npm (ci|install|run)|VITE_/);
});

test("KAN-30 AC10: the build and the tests get no credentials", () => {
  const shared = ciWorkflow().split("\njobs:\n")[0];
  for (const text of [shared, ciJob("checks"), ciJob("smoke")])
    assert.doesNotMatch(text, /secrets|CLOUDFLARE|R2_|ACCESS_KEY/i);
});

test("KAN-30 AC12: the docs describe the event matrix and who does what", () => {
  const ci = read("docs/ci.md");
  for (const text of [
    "npm run check:earth:lock",
    ...Object.keys(releaseValues),
  ])
    assert.ok(ci.includes(text), text);
  assert.match(ci, /^### Build and deploy responsibilities$/m);
  const source = read("docs/earth-assets.md")
    .split("\n### Asset source\n")[1]
    ?.split("\n#")[0];
  for (const text of ["GITHUB_EVENT_NAME", "GITHUB_REF", switchName])
    assert.ok(source?.includes(text), text);
});

// --- KAN-002: a böngészős tesztek shardolása ---

/** A smoke job mátrixának shard sorszámai; üres lista, ha nincs mátrix. */
function smokeShards(): number[] {
  const list = ciJob("smoke").match(/^ {8}shard: \[([\d, ]+)\]$/m)?.[1];
  return list ? list.split(",").map(Number) : [];
}

test("KAN-002 AC1: the smoke job runs as four independent shards", () => {
  const smoke = ciJob("smoke");
  assert.deepEqual(smokeShards(), [1, 2, 3, 4]);
  assert.match(smoke, /^ {6}fail-fast: false$/m);
  assert.match(
    smoke,
    /^ {4}name: browser-smoke \(\$\{\{ matrix\.shard \}\}\)$/m,
  );
});

test("KAN-002 AC2: every shard of the matrix is run, none is left out", () => {
  const total = ciJob("smoke").match(
    /- run: npm run test:smoke -- --shard=\$\{\{ matrix\.shard \}\}\/(\d+)$/m,
  )?.[1];
  const shards = smokeShards();
  assert.equal(Number(total), shards.length);
  assert.deepEqual(
    shards,
    shards.map((_, index) => index + 1),
  );
});

test("KAN-002 AC3: a stuck shard is stopped after 30 minutes", () => {
  assert.match(ciJob("smoke"), /^ {4}timeout-minutes: 30$/m);
});

test("KAN-002 AC4: the tests are distributed one by one, not by file", () => {
  assert.equal(playwrightConfig.fullyParallel, true);
});

test("KAN-002 AC5: the gates of the smoke and the deploy job are unchanged", () => {
  const smoke = ciJob("smoke");
  assert.match(smoke, /^ {4}needs: checks$/m);
  assert.match(
    smoke,
    /^ {4}if: github\.event_name == 'pull_request' && \(github\.base_ref == 'main' \|\| github\.base_ref == 'develop'\)$/m,
  );
  const pull = { event: "pull_request", branch: "develop" } as const;
  assert.equal(deploymentAllowed(pull), true);
  assert.equal(deploymentAllowed({ ...pull, smoke: "failure" }), false);
});

test("KAN-002: the builds started by the browser tests can run at the same time", () => {
  // Vite refuses a second build of the project unless the lock is bypassed.
  const count = (text: string, part: string) => text.split(part).length - 1;
  for (const name of readdirSync(url("e2e/"))) {
    if (!name.endsWith(".e2e.ts")) continue;
    const text = read(`e2e/${name}`);
    assert.equal(count(text, '"--bypass-lock"'), count(text, '"build"'), name);
  }
});
