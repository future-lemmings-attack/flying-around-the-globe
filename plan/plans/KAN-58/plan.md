Spec: plan/spec/KAN-58/spec.md
Execution: inline

# KAN-58: Föld-csomag a játék Workerén keresztül – megvalósítási terv

**Hatás:** új `worker/index.ts`; a `createEarthLoader()` nem változik. A `tests/deployment-workflow.test.ts` KAN-17 AC8 tesztje ma azt várja, hogy nincs `main`, az `assets` csak `directory`, a `previews` pedig üres, ezért módosítani kell (magas kockázat).

## [x] 1. AC-tesztek (piros)

Új fájl: `tests/earth-worker.test.ts`. Várt piros: a `../worker/index.ts` még nincs meg.

```ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { test } from "vitest";
import worker from "../worker/index.ts";

const KEY = "earth/v1.3.0/4k/land.webp";
const BYTES = new Uint8Array([1, 2, 3, 4]);
const CACHE = "public, max-age=31536000, immutable";

/** Fake bindings; records every R2 read, limiter key and static request. */
function setup({ allow = true, fail = "" } = {}) {
  const reads: string[] = [];
  const keys: string[] = [];
  const statics: string[] = [];
  const find = (key: string) => {
    reads.push(key);
    if (fail === "r2") throw new Error("secret detail");
    return key === KEY ? { httpMetadata: { contentType: "image/webp" } } : null;
  };
  const env = {
    ASSETS: {
      fetch: async (request: Request) => {
        statics.push(new URL(request.url).pathname);
        return new Response("game");
      },
    },
    EARTH_BUCKET: {
      head: async (key: string) => find(key),
      get: async (key: string) => {
        const found = find(key);
        return found && { ...found, body: new Response(BYTES).body };
      },
    },
    RATE_LIMITER: {
      limit: async ({ key }: { key: string }) => {
        keys.push(key);
        if (fail === "limit") throw new Error("secret detail");
        return { success: allow };
      },
    },
  };
  return { env, reads, keys, statics };
}

/** Sends a same-origin request without Origin; site null removes Sec-Fetch-Site. */
function send(
  env: ReturnType<typeof setup>["env"],
  path = `/${KEY}`,
  { method = "GET", site = "same-origin" as string | null } = {},
) {
  const headers = new Headers({ "CF-Connecting-IP": "203.0.113.7" });
  if (site !== null) headers.set("Sec-Fetch-Site", site);
  const request = new Request(`https://game.example${path}`, {
    method,
    headers,
  });
  return worker.fetch(request, env as never);
}

const config = () =>
  ts.parseConfigFileTextToJson(
    "wrangler.jsonc",
    readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"),
  ).config;

test("AC1: the Worker runs first only for /earth/* and keeps the game", async () => {
  assert.equal(config().main, "worker/index.ts");
  assert.deepEqual(config().assets.run_worker_first, ["/earth/*"]);
  const { env, reads, keys, statics } = setup();
  assert.equal(await (await send(env, "/", { site: null })).text(), "game");
  assert.deepEqual([statics, reads, keys], [["/"], [], []]);
});

test("AC2: only production has the R2 binding", () => {
  assert.deepEqual(config().r2_buckets, [
    { binding: "EARTH_BUCKET", bucket_name: "flying-around-the-globe-assets" },
  ]);
  assert.equal(config().previews.r2_buckets, undefined);
});

test("AC3: GET returns the bytes and HEAD no body", async () => {
  const { env, reads } = setup();
  const got = await send(env);
  assert.equal(got.status, 200);
  assert.deepEqual(new Uint8Array(await got.arrayBuffer()), BYTES);
  const head = await send(env, `/${KEY}`, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(head.body, null);
  assert.deepEqual(reads, [KEY, KEY]);
});

test("AC4: success keeps Content-Type and is immutable", async () => {
  const { env } = setup();
  for (const method of ["GET", "HEAD"]) {
    const { headers } = await send(env, `/${KEY}`, { method });
    assert.equal(headers.get("Content-Type"), "image/webp");
    assert.equal(headers.get("Cache-Control"), CACHE);
  }
});

test("AC5: a missing object is 404", async () => {
  const { env, reads } = setup();
  assert.equal((await send(env, "/earth/v1.3.0/terrain.bin")).status, 404);
  assert.equal(reads.length, 1);
});

test("AC6: other methods are 405 without a read", async () => {
  const { env, reads } = setup();
  for (const method of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS"]) {
    const answer = await send(env, `/${KEY}`, { method });
    assert.equal(answer.status, 405, method);
    assert.equal(answer.headers.get("Allow"), "GET, HEAD");
  }
  assert.deepEqual(reads, []);
});

test("AC7: a request that is not same-origin is 403 without a read", async () => {
  const { env, reads, keys } = setup();
  for (const site of [null, "cross-site", "same-site", "none"])
    assert.equal((await send(env, `/${KEY}`, { site })).status, 403, `${site}`);
  assert.deepEqual([reads, keys], [[], []]);
});

test("AC8: over the limit is 429 without a read; 300 per 60 seconds", async () => {
  const { env, reads, keys } = setup({ allow: false });
  const answer = await send(env);
  assert.equal(answer.status, 429);
  assert.equal(answer.headers.get("Retry-After"), "60");
  assert.deepEqual([reads, keys], [[], ["203.0.113.7"]]);
  const [live] = config().ratelimits;
  const [preview] = config().previews.ratelimits;
  for (const limiter of [live, preview]) {
    assert.equal(limiter.name, "RATE_LIMITER");
    assert.deepEqual(limiter.simple, { limit: 300, period: 60 });
  }
  assert.notEqual(live.namespace_id, preview.namespace_id);
});

test("AC9: a path outside the list is 404 without a read", async () => {
  const { env, reads } = setup();
  for (const path of [
    "/earth/v1.3.0/secret.txt",
    "/earth/connection-test/hello.txt",
    "/earth/v1.3.0/",
  ])
    assert.equal((await send(env, path)).status, 404, path);
  assert.deepEqual(reads, []);
});

test("AC10: errors are not cached; failures are 503; no bucket is 404", async () => {
  const cases = [
    { status: 403, answer: send(setup().env, `/${KEY}`, { site: null }) },
    { status: 404, answer: send(setup().env, "/earth/v1.3.0/x") },
    { status: 405, answer: send(setup().env, `/${KEY}`, { method: "POST" }) },
    { status: 429, answer: send(setup({ allow: false }).env) },
    { status: 503, answer: send(setup({ fail: "r2" }).env) },
    { status: 503, answer: send(setup({ fail: "limit" }).env) },
    {
      status: 404,
      answer: send({ ...setup().env, EARTH_BUCKET: undefined } as never),
    },
  ];
  for (const { status, answer } of cases) {
    const response = await answer;
    assert.equal(response.status, status);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.doesNotMatch(await response.text(), /secret detail/);
  }
});
```

Ellenőrzés: `npx vitest run tests/earth-worker.test.ts` (piros).

## [x] 2. A Worker (AC3–AC10)

- Új: `worker/index.ts`, alapértelmezett export `fetch(request: Request, env: Env): Promise<Response>`.
- `Env`: `ASSETS`, `EARTH_BUCKET` (elhagyható), `RATE_LIMITER`. A kötések típusát a fájl maga írja le, új függőség nincs.
- A spec sorrendje: 405, 403, 429, lista, R2. A `/earth/` alatt nem lévő kérés az `ASSETS`-é. Kommentek a fájlban.
- Kisebb tesztek ugyanabban a fájlban:
  - minden listás útvonal (`1k`, `2k`, `4k` térképek és a közös fájlok) → a saját kulcsát olvassa;
  - `?x=1` a cím végén → ugyanaz a kulcs;
  - `4k/Land.webp`, `%6Cand.webp`, `8k/land.webp` → 404, olvasás nélkül;
  - `HEAD` hiányzó objektumra → 404;
  - hiányzó `CF-Connecting-IP` → közös kulcs;
  - tárolt típus nélküli objektum → nincs `Content-Type`.
- Ellenőrzés: `npx vitest run tests/earth-worker.test.ts`; AC3–AC7, AC9, AC10 zöld.

## [x] 3. Konfiguráció (AC1, AC2, AC8)

- `wrangler.jsonc`: `main`, `assets.binding`, `run_worker_first`, `r2_buckets`, `ratelimits`, `previews.ratelimits` (eltérő `namespace_id`).
- `tsconfig.json`: `include` + `worker`. `vitest.config.ts`: lefedettség + `worker/index.ts`.
- `tests/deployment-workflow.test.ts`: a KAN-17 AC8 az új `assets`, `main` és `previews` értékeket várja.
- Ellenőrzés: `npm test`, `npm run typecheck`, `npm run test:coverage`, `npm run build`, majd `npx --yes wrangler@4.176.0 deploy --dry-run` (nem telepít).

## [x] 4. Dokumentáció

- `docs/ci.md`: a Worker útvonala, válaszai, kötései, korlátja, visszaállás.
- `docs/earth-assets.md`: honnan jön a `remote` csomag, hogyan kell verziót váltani.
- `docs/architecture.md` és `docs/COVERAGE.md`: a `worker/` felvétele, ha a fájllistájuk érinti.
- Ellenőrzés: `npm test`, `npm run lint`, `npm run format:check`.

## Lefedettség

- AC1, AC2: 1. és 3. feladat, az azonos jelű tesztek.
- AC3–AC7, AC9, AC10: 1. és 2. feladat, az azonos jelű tesztek.
- AC8: 1–3. feladat. A valódi Cloudflare-számlálást teszt nem bizonyítja, csak a beállítást és a 429-es ágat.

## Graphify queries

- 1–2: `graphify query "createHandler earth-server same-origin headers"`, `graphify explain "createEarthLoader()"`
- 3: `graphify query "deployment-workflow test wrangler.jsonc tsconfig include vitest coverage"`
- 4: `graphify query "Cloudflare deployment Earth release switch Asset source docs"`
