// Acceptance and unit tests of the Worker that serves the private Earth package (KAN-58).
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

test("G-24: only the tiles of the grid are readable", async () => {
  const { env, reads } = setup();
  const path = "/earth/v1.3.0/terrain-tiles/";
  for (const file of ["8k/0-0.bin", "16k/7-15.webp", "8k/3-9.webp"])
    await send(env, path + file);
  assert.equal(reads.length, 3);
  for (const file of ["8k/8-0.bin", "8k/0-16.bin", "4k/0-0.bin", "8k/0-0.png"])
    assert.equal((await send(env, path + file)).status, 404, file);
  assert.equal(reads.length, 3);
});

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

test("every listed path reads its own key", async () => {
  const names = [
    ...["1k", "2k", "4k"].flatMap((level) =>
      ["land.webp", "ocean.webp", "surface.png", "lakes.png"].map(
        (file) => `${level}/${file}`,
      ),
    ),
    ...["manifest.json", "terrain.bin", "wave-a.png", "wave-b.png"],
    ...["noise.png", "rivers/global.geojson", "rivers/danube.geojson"],
    ...["cities/cities.json", "night/lights.jpg", "LICENSE", "ATTRIBUTIONS.md"],
    ...["terrain-1024x512.bin", "terrain-normal-4096x2048.webp"],
    ...["8k/land.webp", "8k/ocean.webp", "8k/surface.png", "8k/lakes.png"],
    ...["16k/land-west.webp", "16k/land-east.webp", "16k/surface-west.png"],
    ...["16k/surface-east.png", "16k/lakes-west.png", "16k/lakes-east.png"],
    ...["night/lights-8k.jpg", "night/lights-16k.jpg"],
  ];
  const { env, reads } = setup();
  for (const name of names) await send(env, `/earth/v2.10.3/${name}`);
  assert.deepEqual(
    reads,
    names.map((name) => `earth/v2.10.3/${name}`),
  );
});

test("the query string is not part of the key", async () => {
  const { env, reads } = setup();
  assert.equal((await send(env, `/${KEY}?x=1`)).status, 200);
  assert.deepEqual(reads, [KEY]);
});

test("a changed or encoded name is 404 without a read", async () => {
  const { env, reads } = setup();
  for (const path of [
    "/earth/v1.3.0/4k/Land.webp",
    "/earth/v1.3.0/4k/%6Cand.webp",
    "/earth/v1.3.0/32k/land.webp",
    "/earth/v1.3.0/16k/land.webp",
    "/earth/v1.3.0/8k/land-west.webp",
    "/earth/v1.3.0/16k/ocean.webp",
    "/earth/v1.3.0/night/lights-4k.jpg",
    "/earth/1.3.0/terrain.bin",
    "/earth/v1.3.0/terrain.bin/x",
  ])
    assert.equal((await send(env, path)).status, 404, path);
  assert.deepEqual(reads, []);
});

test("HEAD of a missing object is 404", async () => {
  const { env } = setup();
  const answer = await send(env, "/earth/v1.3.0/terrain.bin", {
    method: "HEAD",
  });
  assert.equal(answer.status, 404);
});

test("requests without CF-Connecting-IP share one limiter key", async () => {
  const { env, keys } = setup();
  const headers = { "Sec-Fetch-Site": "same-origin" };
  const request = new Request(`https://game.example/${KEY}`, { headers });
  await worker.fetch(request, env as never);
  assert.deepEqual(keys, ["unknown"]);
});

test("an object without a stored type gets no Content-Type", async () => {
  const { env } = setup();
  env.EARTH_BUCKET.head = async () => ({ httpMetadata: {} }) as never;
  const answer = await send(env, `/${KEY}`, { method: "HEAD" });
  assert.equal(answer.status, 200);
  assert.equal(answer.headers.has("Content-Type"), false);
});
