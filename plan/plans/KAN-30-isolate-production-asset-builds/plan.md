Spec: plan/spec/KAN-30-isolate-production-asset-builds/spec.md
Execution: inline (minden feladat a fő munkamenetben, sorban, egy átnézéssel a végén)

# KAN-30 megvalósítás: Isolate Production Asset Builds

## Hatáselemzés (graphify)

- `checkSource()`: egyetlen hívója az `earthAssets()` plugin `config` hookja, azt
  pedig csak a `vite.config.ts` használja. **Magas kockázat**, mert minden `vite`
  futásra hat: dev, build, előnézet, Playwright `smoke`. Üres és `local` forrásnál
  a viselkedés nem változhat.
- `.github/workflows/ci.yml`: **magas kockázat**, mert az éles telepítés bemenetét
  állítja elő. Szövegként olvassa a `deployment-workflow.test.ts` és a
  `dependabot.test.ts`. A `checks` név kötelező státuszellenőrzés, nem változhat.
- `deploy.yml`: nem változik.
- `tests/deployment-workflow.test.ts`: a `runStep()` új, elhagyható paramétert kap,
  a meglévő hívásai nem változnak.
- `src/`: érintetlen. A feladatok nem módosítanak god node-ot (`start()`,
  `createClouds()` stb.).

## Szabályok

- Kódkeresés előtt `graphify query "<kérdés>"`, kódmódosítás után
  `graphify update .`.
- Előbb a teszt (piros), utána a kód (zöld). Új függvényhez komment: cél, bemenet,
  visszatérési érték.
- Új függőség nem kell. Commit csak a fejlesztő kérésére.
- Az `EARTH_RELEASE_ENABLED` repóváltozót a megvalósítás nem hozza létre és nem
  módosítja.

## Kísérlettel igazolt tények

Az alábbi tesztkódot a repón kívüli másolatban, próbamegvalósítással kipróbáltam:

- A mostani kódon 8 új teszt piros (AC1, AC3–AC7, AC11, AC12). A másik négy (AC2,
  AC8–AC10) már most zöld, mert meglévő viselkedést véd.
- A próbamegvalósítással minden teszt zöld, akkor is, ha a tesztet futtató gép
  környezete `main` push eseményt mutat.
- A tesztek jeleznek, ha a CI-feltételből kimarad az esemény, a ref vagy a kapcsoló,
  ha hibás egy éles érték, vagy ha titok kerül a build lépésbe.

## 1. AC-tesztek — kész

**Fájlok:** `tests/deployment-workflow.test.ts`, `tests/earth-server.test.ts`.

**Változás:** a lenti tesztkód a két fájl végére kerül. A tesztnevek `KAN-30`
előtagot kapnak, mert a fájlokban már vannak `AC1`, `AC2` stb. nevű tesztek.
Kisebb módosítások a meglévő segédkódban:

- `deployment-workflow.test.ts`: a `node:fs` importba bekerül a `readdirSync`. A
  `runStep()` harmadik paramétere `workflow = deployWorkflow()`, és ebből a
  szövegből keresi ki a lépést.
- `earth-server.test.ts`: a `cleanEnv()` a `GITHUB_EVENT_NAME`, a `GITHUB_REF` és az
  `EARTH_RELEASE_ENABLED` változót is törli, így a CI saját környezete nem
  befolyásolja a teszteket.

**Kritériumok:** AC1–AC12.

**Várt eredmény:** a „Kísérlettel igazolt tények” szerinti 8 piros és 4 zöld teszt.
A korábbi tesztek zöldek maradnak.

**Ellenőrzés:**
`npx vitest run tests/deployment-workflow.test.ts tests/earth-server.test.ts`,
`npx eslint tests`, `npx prettier --check tests`, `npm run typecheck`.

### `tests/deployment-workflow.test.ts`

```ts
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
    [join(root, "node_modules/vite/bin/vite.js"), ...args],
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
  assert.match(smoke, /- run: npm run test:smoke$/m);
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
```

### `tests/earth-server.test.ts`

```ts
/** The environment of the enabled main release build. */
const release = {
  [sourceName]: "remote",
  GITHUB_EVENT_NAME: "push",
  GITHUB_REF: "refs/heads/main",
  EARTH_RELEASE_ENABLED: "true",
};

test(
  "KAN-30 AC11: only the enabled main release build accepts the remote source",
  async () => {
    await withProject(async (project) => {
      /** Expects a failure that names the variable and the release switch. */
      const rejects = (args: string[], env: Env) => {
        const label = `${args.join(" ")} ${JSON.stringify(env)}`;
        const result = runVite(project, args, env);
        assert.equal(result.status, 1, label);
        for (const text of [sourceName, "remote", "EARTH_RELEASE_ENABLED"])
          assert.ok(result.stderr.includes(text), result.stderr);
        assert.equal(existsSync(join(project, "dist")), false, label);
      };

      for (const [name, wrong] of [
        ["GITHUB_EVENT_NAME", "pull_request"],
        ["GITHUB_REF", "refs/heads/develop"],
        ["EARTH_RELEASE_ENABLED", "false"],
        ["EARTH_RELEASE_ENABLED", "TRUE"],
      ]) {
        rejects(["build"], { ...release, [name]: wrong });
        rejects(["build"], { ...release, [name]: "" });
      }
      rejects(["build", "--mode", "production"], { [sourceName]: "remote" });
      for (const args of [["dev"], ["dev", "--mode", "smoke"], ["preview"]])
        rejects(args, release);

      // The conditions do not count when they come from an .env file.
      const file = join(project, ".env.production.local");
      const lines = Object.entries(release).map(
        ([key, value]) => `${key}=${value}`,
      );
      put(file, `${lines.join("\n")}\n`);
      rejects(["build"], {});
      rmSync(file);

      const allowed = runVite(project, ["build"], release);
      assert.equal(allowed.status, 0, allowed.stderr);
    });
  },
  timeout,
);
```

## 2. A build saját ellenőrzése — kész

**Fájlok:** `scripts/earth-server.ts`.

**Változás:** a `checkSource()` megkapja azt is, hogy build fut-e. Üres és `local`
forrást mindig elfogad. A `remote` értéket csak buildnél fogadja el, és csak akkor,
ha a folyamat környezetében a `GITHUB_EVENT_NAME` értéke `push`, a `GITHUB_REF`
értéke `refs/heads/main`, az `EARTH_RELEASE_ENABLED` értéke pedig pontosan `true`.
Ezt a három értéket `.env` fájlból nem olvassa. Minden más esetben hibát dob, amely
megnevezi a változót, a kapott értéket és a három feltételt. A függvény kommentje
az új szabályt írja le.

**Kritériumok:** AC4, AC11.

**Tesztek:** a `KAN-30 AC4` és `AC11` zöldre vált. A KAN-29 `AC8` tesztje változatlanul zöld:
feltételek nélkül a `remote` és a `cdn` érték továbbra is hiba.
Külön egységteszt nem kell, mert az AC11 a feltételeket egyenként rontja el.

**Ellenőrzés:** `npx vitest run tests/earth-server.test.ts tests/build-env.test.ts tests/deployment-workflow.test.ts -t "AC4|AC8|AC9|AC11"`,
`npx eslint scripts`, `npx prettier --check scripts`, `npm run typecheck`.

## 3. A CI workflow — kész

**Fájlok:** `.github/workflows/ci.yml`.

**Változás:** a `checks` jobban:

- Közvetlenül az `npm ci` után új lépés: `npm run check:earth:lock`.
- A build előtt új, névvel és azonosítóval ellátott lépés. Az egysoros `if` feltétele
  az eseményt, a refet és a `vars.EARTH_RELEASE_ENABLED == 'true'` kapcsolót
  vizsgálja. A lépés a négy éles értéket a `GITHUB_OUTPUT` fájlba írja. Többsoros
  `run: |` blokk, mert a teszt ezt a formát futtatja. A kimenetek nevében nincs
  kötőjel.
- Az `npm run build` lépés saját `env` blokkot kap. A forrás a kiválasztó lépés
  kimenete, ennek hiányában `local`. A másik három változó a kimenet, vagy üres. Az
  `EARTH_RELEASE_ENABLED` a repóváltozó értéke.
- Rövid angol komment írja le, miért kell a feltétel, és hogy a `checkSource()` újra
  ellenőrzi.

A többi lépés, a `smoke` és a `deploy` job nem változik.

**Kritériumok:** AC1–AC10.

**Tesztek:** a `KAN-30 AC1`, `AC3`, `AC5` és `AC6` zöldre vált. Az `AC2`, `AC4`, `AC8`,
`AC9`, `AC10` és a korábbi deploy-tesztek zöldek maradnak. Az `AC7` és az `AC12` a 4.
feladatig piros.

**Ellenőrzés:**
`npx vitest run tests/deployment-workflow.test.ts tests/dependabot.test.ts`,
`npx prettier --check .github/workflows/ci.yml`.

## 4. Fejlesztői dokumentáció — kész

**Fájlok:** `docs/ci.md`, `docs/earth-assets.md`, angolul.

**Változás:**

- `docs/ci.md`: a „Steps” táblázat a tényleges lépéseket sorolja fel, a
  lockfájl-ellenőrzéssel és a kiválasztó lépéssel együtt. A „Cloudflare deployment”
  alatt két új alfejezet:
  - `### Earth release switch`: a build változói, az eseménymátrix, és az, hogy a
    kapcsoló a sikeres Worker-próbáig kikapcsolva marad („off until the Worker …”).
    Leírja azt is, hogy az átállítás csak a következő `main` futásra hat, és hogy
    `TRUE` értéknél a build leáll.
  - `### Build and deploy responsibilities`: a build ellenőriz, forrást választ és
    egy csomagot készít, hitelesítő adat nélkül. A deploy ezt a csomagot telepíti.
- `docs/earth-assets.md`, „Asset source”: a `remote` három feltétele, és az, hogy a
  dev, a smoke és a preview mindig elutasítja.

**Kritériumok:** AC7, AC12.

**Tesztek:** a `KAN-30 AC7` és `AC12` zöldre vált. A `docs/ci.md` korábbi tesztjei
zöldek maradnak.

**Ellenőrzés:**
`npx vitest run tests/deployment-workflow.test.ts tests/dependabot.test.ts tests/earth-server.test.ts`,
`npx prettier --check docs`.

## 5. Záró ellenőrzés — kész

**Fájlok:** csak a talált hibák javítása.

**Kritériumok:** AC1–AC12.

**Ellenőrzés:**

- `npx vitest run tests/deployment-workflow.test.ts tests/earth-server.test.ts tests/build-env.test.ts tests/dependabot.test.ts`
- `npm run lint`, `npm run typecheck`, `npm run format:check`
- `npm run check:earth:lock`, `npm run build`
- `npm run test:smoke`, mert a Playwright szervere is a `checkSource()` függvényt
  futtatja
- `gh variable list`: az `EARTH_RELEASE_ENABLED` hiányzik vagy `false`. Csak olvasás.
  Ha nincs hozzáférés, a jelentés nem ellenőrzöttként jelzi.
- `graphify update .`

A valódi GitHub-futás csak a push után ellenőrizhető: a PR-on a `checks`, a
`browser-smoke` és az előnézet, összevonás után a `main` push. A jelentés ezt külön
jelzi. Minden kritériumhoz megadja a tesztet és a tényleges eredményt.

## Lefedettség

| AC   | Feladat | Teszt vagy bizonyíték                                                  |
| ---- | ------- | ---------------------------------------------------------------------- |
| AC1  | 1, 3    | `KAN-30 AC1: …`                                                        |
| AC2  | 1, 3    | `KAN-30 AC2: …`                                                        |
| AC3  | 1, 3    | `KAN-30 AC3: …`                                                        |
| AC4  | 1, 2, 3 | `KAN-30 AC4: …`, a KAN-29 `AC7` és `AC8` tesztje, `npm run test:smoke` |
| AC5  | 1, 3    | `KAN-30 AC5: …`                                                        |
| AC6  | 1, 2, 3 | `KAN-30 AC6: …`                                                        |
| AC7  | 1, 3, 4 | `KAN-30 AC7: …` + kézi `gh variable list`                              |
| AC8  | 1, 3    | `KAN-30 AC8: …`                                                        |
| AC9  | 1, 3    | `KAN-30 AC9: …`, a KAN-17 `AC4` deploy-tesztje                         |
| AC10 | 1, 3    | `KAN-30 AC10: …`                                                       |
| AC11 | 1, 2    | `KAN-30 AC11: …` (`earth-server.test.ts`)                              |
| AC12 | 1, 4, 5 | `KAN-30 AC12: …` + `lint`, `typecheck`, `format:check`                 |

## Graphify queries

- 1\. feladat: `graphify explain "deployment-workflow.test.ts"`,
  `graphify explain "earth-server.test.ts"`
- 2\. feladat: `graphify explain "checkSource()"`,
  `graphify explain "earthAssets()"`
- 3\. feladat: `graphify query "ci.yml workflow readers in tests checks job"`
- 4\. feladat: `graphify explain "Asset source"`
- 5\. feladat: `graphify explain "build-env.test.ts"`
