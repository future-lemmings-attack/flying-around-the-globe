Spec: plan/spec/KAN-002/spec.md
Execution: inline

# KAN-002: Smoke sharding és időkorlát – megvalósítási terv

**Cél:** a `browser-smoke` job 4 párhuzamos shardban fusson, shardonként 30 perces korláttal.

**Architektúra:** a `smoke` job mátrixot kap, a Playwright `--shard` kapcsolója osztja el a
teszteket, a `fullyParallel: true` pedig tesztenkénti (nem fájlonkénti) elosztást ad.

**Technika:** GitHub Actions, Playwright 1.66, Vitest (`npm test`).

## Globális kikötések

- A job azonosítója `smoke` marad; `needs: checks`, az `if` feltétel és a `deploy` job nem változik.
- Mátrix: `shard: [1, 2, 3, 4]`, `fail-fast: false`; név: `browser-smoke (<shard>)`.
- `timeout-minutes: 30`.
- Nincs `retries`, nincs kikapcsolt teszt, a workerek száma nem változik.
- A `docs/` szövege angol, ékezetes betű nélkül (a `tests/docs.test.ts` ellenőrzi).
- Commit és push csak a fejlesztő kérésére; előtte új ág (`feature/KAN-002-shard-smoke-tests`).

## Review Focus

1. Egy fájl tesztjei közti rejtett függés (közös állapot) → a párhuzamos futásban is zöld; ha nem, jelezni kell.
2. Helyi `npm run test:smoke` sok workerrel → nem jelenhet meg új időtúllépés; a dokumentáció írja le a `--workers=2` lehetőséget.
3. `npm run test:perf` örökli a `fullyParallel`-t → `workers: 1` miatt továbbra is egyesével mér.
4. `beforeAll`-ban szervert vagy buildet indító csoportok több workerben → a buildek `--bypass-lock` kapcsolóval indulnak (lásd 3/b. feladat).
5. A mátrix méretét valaki átírja, de a `/4`-et nem → tesztek maradnának ki; az AC2 teszt ezt elkapja.

## Feladatok

### 1. feladat: elfogadási tesztek (AC1–AC6)

**Fájlok:** `tests/deployment-workflow.test.ts`, `tests/docs.test.ts`

- [x] A `tests/deployment-workflow.test.ts` importjai közé:

```ts
import playwrightConfig from "../playwright.config.ts";
```

- [x] A meglévő `KAN-30 AC2` teszt tesztlépésre vonatkozó sora (`/- run: npm run test:smoke$/m`)
      erre cserélendő, mert a parancs shard kapcsolót kap (ez egyben az AC5 őre: a feltétel
      ellenőrzése a tesztben változatlan marad):

```ts
assert.match(smoke, /- run: npm run test:smoke -- --shard=/);
```

- [x] A fájl végére:

```ts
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
```

- [x] A `tests/docs.test.ts` végére:

```ts
test("KAN-002 AC6: the sharding of the browser tests is documented", () => {
  const ci = read("docs/ci.md");
  for (const topic of [
    "--shard",
    "fail-fast",
    "browser-smoke (1)",
    "30 minutes",
  ])
    assert.ok(ci.includes(topic), topic);
  const tests = read("docs/browser-tests.md");
  for (const topic of ["fullyParallel", "--shard=1/4", "--workers=2"])
    assert.ok(tests.includes(topic), topic);
});
```

- [x] Futtatás: `npx vitest run tests/deployment-workflow.test.ts tests/docs.test.ts`.
      Várt piros: AC1, AC2, AC3, AC4, AC6 és a `KAN-30 AC2`. Az AC5 már most zöld, mert
      meglévő viselkedést őriz.

### 2. feladat: mátrix és időkorlát (AC1, AC2, AC3, AC5) – magas kockázat (CI-kapu)

**Fájl:** `.github/workflows/ci.yml`, `smoke` job

- [x] A név `browser-smoke (${{ matrix.shard }})`; `timeout-minutes: 30`;
      `strategy` `fail-fast: false` és `matrix.shard: [1, 2, 3, 4]`; a tesztlépés
      `npm run test:smoke -- --shard=${{ matrix.shard }}/4`. Rövid megjegyzés a job fölé
      (miért shard, miért 30 perc).
- [x] Futtatás: `npx vitest run tests/deployment-workflow.test.ts` → az AC4 kivételével zöld.

### 3. feladat: párhuzamos elosztás (AC4)

**Fájl:** `playwright.config.ts`

- [x] `fullyParallel: true`, megjegyzéssel (a shardok tesztenként osztoznak).
- [x] Futtatás: `npx vitest run tests/deployment-workflow.test.ts` → minden zöld.
- [x] Az elosztás ellenőrzése: `npx playwright test --list --shard=N/4`, N = 1..4 →
      kb. 84 teszt shardonként, összegük a `npx playwright test --list` száma.
- [x] A párhuzamosan futó, eddig egy fájlban sorban futó csoportok próbája:
      `npx playwright test loading flight-report startup-report earth.e2e --workers=2` → zöld.

### 3/b. feladat: párhuzamos buildek (AC4, jóváhagyott módosítás)

**Fájlok:** `tests/deployment-workflow.test.ts`, `e2e/earth.e2e.ts`, `docs/browser-tests.md`

- [x] Őrző teszt: minden `e2e/*.e2e.ts` Vite buildje `--bypass-lock` kapcsolóval indul (piros).
- [x] `--bypass-lock` az `earth.e2e.ts` build parancsába (zöld).
- [x] `npx playwright test earth.e2e -g "the build without" --workers=2`, háromszor → zöld.

### 4. feladat: dokumentáció (AC6)

**Fájlok:** `docs/ci.md`, `docs/browser-tests.md`

- [x] `ci.md`: az „Overview” és a „Permissions and limits” rész írja le a 4 shardot, a
      `--shard` kapcsolót, a `fail-fast: false` okát, a check-neveket (`browser-smoke (1)` …
      `(4)`) és a 30 minutes korlátot.
- [x] `browser-tests.md`: `fullyParallel`, egy shard helyi futtatása (`--shard=1/4`), és
      `--workers=2`, ha a gép túlterhelt.
- [x] Futtatás: `npx vitest run tests/docs.test.ts` → zöld.

### 5. feladat: ellenőrzés (AC1–AC7)

- [x] `npx vitest run tests/deployment-workflow.test.ts tests/docs.test.ts`
- [x] `npx eslint tests/deployment-workflow.test.ts tests/docs.test.ts playwright.config.ts`
- [x] `npm run typecheck`
- [x] `npx prettier --check` a módosított fájlokra és a `plan/` két új fájljára
- [x] `graphify update .`
- [ ] AC7: a fejlesztő engedélyével commit, push és PR `develop` felé, majd a CI-futásban:
      4 zöld shard, a tesztszámok összege megegyezik a `--list` számával, a leglassabb
      shard 15 percen belül. Enélkül az AC7 „nem igazolt”.

## Lefedettség

| AC  | Feladat | Teszt / igazolás                                |
| --- | ------- | ----------------------------------------------- |
| AC1 | 1, 2    | `KAN-002 AC1`                                   |
| AC2 | 1, 2    | `KAN-002 AC2`                                   |
| AC3 | 1, 2    | `KAN-002 AC3`                                   |
| AC4 | 1, 3    | `KAN-002 AC4`                                   |
| AC5 | 1, 2    | `KAN-002 AC5`, meglévő `AC2`/`AC3`/`KAN-30 AC2` |
| AC6 | 1, 4    | `KAN-002 AC6`                                   |
| AC7 | 5       | a PR CI-futása                                  |

## Graphify queries

- 1. feladat: `graphify query "deployment workflow test ciJob deploymentAllowed"`
- 2. feladat: `graphify query "CI workflow browser smoke job checks deploy"`
- 3. feladat: `graphify query "playwright config dev server startVite"`
- 4. feladat: `graphify explain "browser-tests.md"`
