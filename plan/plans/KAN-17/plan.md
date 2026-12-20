Spec: plan/spec/KAN-17/spec.md
Execution: inline

# KAN-17 megvalósítás: Cloudflare Workers deploy

## Hatáselemzés (graphify)

- `ci.yml` `deploy` job és `deploy.yml`: **magas kockázat**, ez az egyetlen út
  az éles oldalhoz. A `checks` és a `browser-smoke` job nem változik.
- `package.json` `build` script: a `ci.yml` és a `release.yml` is hívja; a
  váltás előtti `vite build` áll vissza, ezért a release nem változik.
- `src/` nem változik: a `main.ts` a `BASE_URL`-t használja.

## 1. AC-tesztek (piros)

- [x] Fájlok: `tests/deployment-workflow.test.ts`, új `tests/build-env.test.ts`;
      törlés: `tests/pages-build.test.ts`, `e2e/pages-build.e2e.ts`.
- Követelmények: AC1-AC11.
- Várt eredmény: AC1-AC10 közül az új működést leírók pirosak; az AC11 már most
  is zöld, mert meglévő védelmet rögzít. Az AC1 is zöld lehet, mert a Pages-es
  munkaváltozat már tartalmazza az éles feltételt.
- Ellenőrzés:
  `npx vitest run tests/deployment-workflow.test.ts tests/build-env.test.ts`

`tests/deployment-workflow.test.ts`:

```ts
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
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
 * Futtatja a deploy.yml egyik `run` blokkját, hamis npx és gh parancsokkal.
 * @param step a lépés neve a workflow-ban
 * @param env a lépés környezeti változói
 * @returns kilépési kód, kimenet, a hívott parancsok és a lépés kimeneti változói
 */
function runStep(step: string, env: Record<string, string>) {
  const block = deployWorkflow()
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
  assert.deepEqual(config.assets, { directory: "./dist" });
  assert.equal(config.workers_dev, true);
  assert.deepEqual(config.previews, {});
  assert.equal(config.main, undefined);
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
```

`tests/build-env.test.ts`:

```ts
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, test } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
// Saját Vite mód, hogy a teszt ne írja felül a fejlesztő valódi .env fájljait.
const mode = "build-env-test";
const envFile = join(root, `.env.${mode}`);
const secret = "kan17-must-not-leak";
let output = "";

// A valódi build scriptet futtatja egy ideiglenes mappába, helyi env fájllal.
beforeAll(() => {
  output = mkdtempSync(join(tmpdir(), "build-env-"));
  writeFileSync(envFile, `PRIVATE_KEY=${secret}\nVITE_KEY=${secret}\n`);
  const env = { ...process.env };
  delete env.NODE_ENV;
  execFileSync(
    "npm",
    ["run", "build", "--", "--mode", mode, "--outDir", output, "--emptyOutDir"],
    { cwd: root, env, stdio: "pipe" },
  );
}, 120_000);

afterAll(() => {
  rmSync(envFile, { force: true });
  if (output) rmSync(output, { recursive: true, force: true });
});

test("AC11: local env files are ignored by git and absent from the build", () => {
  const ignored = execFileSync(
    "git",
    ["check-ignore", "--no-index", ".env", ".env.local", ".env.production"],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(ignored.trim().split("\n").length, 3);
  const files = readdirSync(output, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
  assert.ok(files.some((file) => file.endsWith("index.html")));
  for (const file of files) {
    assert.doesNotMatch(file, /\.env/);
    assert.equal(readFileSync(file).includes(secret), false, file);
  }
});
```

## 2. Wrangler-konfiguráció és build

- [x] Fájlok: új `wrangler.jsonc`, `package.json` (`--base=./` ki),
      `.gitignore` (`.wrangler/` be). `vercel.json`, `.vercelignore` törölve.
- Követelmények: AC8, AC9, AC11.
- Teszt: AC8, AC9, AC11; emellett `npm run build`, majd
  `npx --yes wrangler@4.176.0 deploy --dry-run` 0 kilépési kóddal.

## 3. Workflow-k

- [x] Fájlok: `.github/workflows/ci.yml` (feltétel, jogok, secretek),
      `.github/workflows/deploy.yml` (artifact, deploy vagy preview, komment).
- Követelmények: AC1-AC7. Magas kockázat.
- Teszt: AC1-AC7. A `run` blokkok hamis `npx` és `gh` parancsokkal ténylegesen
  lefutnak, ezért külön unit teszt nem kell.

## 4. Dokumentáció

- [x] Fájlok: `docs/ci.md`, `README.md` (angolul).
- Követelmények: AC10.
- Teszt: AC10.

Minden feladat után: az érintett tesztek, valamint `npx eslint` és
`npx prettier --check` a módosított fájlokra.

## Lefedettség

| Követelmény | Feladat | Teszt                                         |
| ----------- | ------- | --------------------------------------------- |
| AC1-AC7     | 1, 3    | `deployment-workflow.test.ts`: `AC1` … `AC7`  |
| AC8         | 1, 2    | `deployment-workflow.test.ts`: `AC8`, dry-run |
| AC9         | 1, 2    | `deployment-workflow.test.ts`: `AC9`          |
| AC10        | 1, 4    | `deployment-workflow.test.ts`: `AC10`         |
| AC11        | 1, 2    | `build-env.test.ts`: `AC11`                   |

Valódi Cloudflare-deploy csak a secretek beállítása után, az első PR-en és az
első `main` merge-nél próbálható ki; ezt az adminisztrátor ellenőrzi.

## Graphify queries

- 1. feladat: `graphify explain "deployment-workflow.test.ts"`
- 2. feladat: `graphify query "build script vite dist package.json"`
- 3. feladat: `graphify query "deploy workflow ci.yml"`, `graphify explain "ci.yml"`
- 4. feladat: `graphify explain "docs/ci.md"`
