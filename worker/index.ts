// The game's Cloudflare Worker. It serves the private Earth package on /earth/*,
// read-only and only to the game's own pages, and passes every other request to the
// static game. Bindings are set in wrangler.jsonc; see docs/ci.md.

/** The parts of an R2 object that the Worker uses. */
interface StoredObject {
  httpMetadata?: { contentType?: string };
}

/** The bindings of the Worker; only production has the bucket. */
interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  EARTH_BUCKET?: {
    get(key: string): Promise<(StoredObject & { body: ReadableStream }) | null>;
    head(key: string): Promise<StoredObject | null>;
  };
  RATE_LIMITER: {
    limit(options: { key: string }): Promise<{ success: boolean }>;
  };
}

/** The window of the rate limit in seconds, the same as in wrangler.jsonc. */
const LIMIT_PERIOD = 60;

/** The readable object keys: the files of a package in any released version. */
const ALLOWED_KEY =
  /^earth\/v\d+\.\d+\.\d+\/(?:(?:1k|2k|4k|8k)\/(?:land\.webp|ocean\.webp|surface\.png|lakes\.png)|16k\/(?:land-(?:west|east)\.webp|(?:surface|lakes)-(?:west|east)\.png)|manifest\.json|terrain\.bin|terrain-1024x512\.bin|terrain-normal-4096x2048\.webp|wave-a\.png|wave-b\.png|noise\.png|rivers\/(?:global|danube)\.geojson|cities\/cities\.json|night\/lights(?:-8k|-16k)?\.jpg|terrain-tiles\/(?:8k|16k)\/[0-7]-(?:1[0-5]|[0-9])\.(?:bin|webp)|LICENSE|ATTRIBUTIONS\.md)$/;

/**
 * Creates a refusal that the browser must not keep.
 * Input: the status, its text and further headers.
 * Returns the response.
 */
function refuse(
  status: number,
  text: string,
  headers: Record<string, string> = {},
): Response {
  return new Response(text, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

/**
 * Answers a request for a file of the Earth package. The checks run before the key is
 * formed, so a refused request never reads the bucket.
 * Input: the request, its URL path and the bindings.
 * Returns 200 with the file (without a body for HEAD), or 403, 404, 405 or 429;
 * throws if the limiter or the bucket fails.
 */
async function serveEarth(
  request: Request,
  path: string,
  env: Env,
): Promise<Response> {
  const { method, headers } = request;
  if (method !== "GET" && method !== "HEAD")
    return refuse(405, "Method Not Allowed", { Allow: "GET, HEAD" });
  // Browsers leave out Origin on a same-origin GET, so only this header is checked.
  if (headers.get("Sec-Fetch-Site") !== "same-origin")
    return refuse(403, "Forbidden");
  const client = headers.get("CF-Connecting-IP") ?? "unknown";
  if (!(await env.RATE_LIMITER.limit({ key: client })).success)
    return refuse(429, "Too Many Requests", {
      "Retry-After": String(LIMIT_PERIOD),
    });

  const key = path.slice(1);
  const bucket = env.EARTH_BUCKET;
  if (!bucket || !ALLOWED_KEY.test(key)) return refuse(404, "Not Found");
  let object: StoredObject | null;
  let body: ReadableStream | null = null;
  if (method === "HEAD") object = await bucket.head(key);
  else {
    const found = await bucket.get(key);
    object = found;
    body = found?.body ?? null;
  }
  if (!object) return refuse(404, "Not Found");

  const answer = new Headers({
    "Cache-Control": "public, max-age=31536000, immutable",
  });
  const type = object.httpMetadata?.contentType;
  if (type) answer.set("Content-Type", type);
  return new Response(body, { headers: answer });
}

export default {
  /**
   * The entry point of the Worker.
   * Input: the request and the bindings.
   * Returns the answer of serveEarth() under /earth/, 503 if it fails, and the static
   * file of the game elsewhere.
   */
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith("/earth/")) return env.ASSETS.fetch(request);
    try {
      return await serveEarth(request, pathname, env);
    } catch (cause) {
      // The details stay in the log of the Worker.
      console.error(cause);
      return refuse(503, "Service Unavailable");
    }
  },
};
