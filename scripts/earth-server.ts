// Vite plugin that serves the local Earth asset package at /earth/<version>/ in
// the dev server and in the local preview. It never makes a network request.
// The rules of the package itself are in scripts/earth-package.ts.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join, resolve } from "node:path";
import process from "node:process";
import {
  loadEnv,
  normalizePath,
  resolveConfig,
  type Logger,
  type Plugin,
  type PreviewServer,
  type ViteDevServer,
} from "vite";
import {
  readLock,
  readManifest,
  resolvePackageFile,
  resolvePackageFolder,
} from "./earth-package.ts";

const sourceName = "VITE_EARTH_ASSET_SOURCE";
/** Sample package of the smoke mode; it contains its own lock. */
const sampleFolder = "e2e/fixtures/earth";
const plainText = "text/plain; charset=utf-8";
const contentTypes: Record<string, string> = {
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".geojson": "application/geo+json",
  ".json": "application/json",
  ".md": "text/markdown; charset=utf-8",
};

/** A checked package: its URL version, its folder and the readable paths. */
type Package = { version: string; folder: string; paths: Set<string> };

/**
 * Tells whether this process is the enabled production release on GitHub.
 * Input: none; reads only the process environment, because a developer's .env
 * file must not be able to enable the release.
 * Returns true for a push to main while the release switch is exactly "true".
 */
function isReleaseRun(): boolean {
  const { GITHUB_EVENT_NAME, GITHUB_REF, EARTH_RELEASE_ENABLED } = process.env;
  return (
    GITHUB_EVENT_NAME === "push" &&
    GITHUB_REF === "refs/heads/main" &&
    EARTH_RELEASE_ENABLED === "true"
  );
}

/**
 * Allows the local asset source everywhere, and the remote one only in the
 * enabled release build. ci.yml has the same condition; keep the two together.
 * Input: the project root and the Vite mode, which select the .env files, and
 * whether the command is a build.
 * Returns nothing; throws an error naming the variable, its value and the rule.
 */
function checkSource(root: string, mode: string, building: boolean) {
  const source = loadEnv(mode, root, sourceName)[sourceName];
  if (!source || source === "local") return;
  if (source === "remote" && building && isReleaseRun()) return;
  throw new Error(
    `Invalid ${sourceName}: expected "local", received ${JSON.stringify(source)}. Only a build may use "remote", with GITHUB_EVENT_NAME=push, GITHUB_REF=refs/heads/main and EARTH_RELEASE_ENABLED=true.`,
  );
}

/**
 * Stops a build that would copy a package from public/ into the output.
 * Input: the project root.
 * Returns nothing; throws an error naming the wrong item and the new place.
 */
function checkPublicFolder(root: string) {
  let names: string[] = [];
  try {
    names = readdirSync(join(root, "public/assets"));
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code !== "ENOENT") throw cause;
  }
  const found = names.find((name) => name.startsWith("earth-"));
  if (found) {
    throw new Error(
      `public/assets/${found} would be copied into the build. Move it to local-assets/.`,
    );
  }
}

/**
 * Lists what the dev server must not serve directly from the project folder.
 * Input: the project root and the deny list set in the Vite config, if any.
 * Returns that list, or Vite's default one, extended with the package folders.
 */
async function denyList(root: string, configured?: string[]) {
  // Setting server.fs.deny replaces Vite's defaults, so they are read first.
  const defaults =
    configured ??
    (await resolveConfig({ configFile: false, envDir: false }, "serve")).server
      .fs.deny;
  const inside = `${normalizePath(root)}/`;
  // The version only matters for the default folder, which is inside
  // local-assets/. Without a lock the folders are therefore still protected.
  const folders = [
    join(root, "local-assets"),
    resolvePackageFolder(root, "unknown"),
  ]
    .map((folder) => normalizePath(folder))
    .filter((folder) => folder.startsWith(inside))
    .map((folder) => `${folder.replace(/[\\$^*+?()[\]{}!|@]/g, "\\$&")}/**`);
  return [...defaults, ...folders];
}

/**
 * Reads and checks the package that belongs to the Vite mode.
 * Input: the project root and whether the smoke sample is used.
 * Returns the package; throws an error naming the wrong file or setting.
 */
function loadPackage(root: string, smoke: boolean): Package {
  const sample = join(root, sampleFolder);
  const lock = readLock(smoke ? sample : root);
  const folder = smoke ? sample : resolvePackageFolder(root, lock.version);
  const { files } = readManifest(folder, lock);
  return {
    version: lock.version,
    folder,
    paths: new Set(["manifest.json", ...files.map(({ path }) => path)]),
  };
}

/**
 * Finds the listed file that a URL names.
 * Input: the checked package and the raw URL part after /earth/.
 * Returns the content and its type, or undefined if there is no such file.
 */
function readListedFile(assets: Package, rest: string) {
  try {
    const [version, ...segments] = decodeURIComponent(rest).split("/");
    const path = segments.join("/");
    if (version !== assets.version || !assets.paths.has(path)) return undefined;
    const file = resolvePackageFile(assets.folder, path);
    if (!statSync(file).isFile()) return undefined;
    const type =
      path === "LICENSE"
        ? plainText
        : (contentTypes[extname(path)] ?? "application/octet-stream");
    return { type, content: readFileSync(file) };
  } catch {
    // A malformed URL, a missing file or a link that leaves the package.
    return undefined;
  }
}

/**
 * Creates the request handler shared by the dev server and the preview.
 * Input: a function that loads the package, the URL prefix and Vite's logger.
 * Returns a middleware that answers every request under the prefix itself.
 */
function createHandler(load: () => Package, prefix: string, logger: Logger) {
  let assets: Package | undefined;
  let lastError = "";
  /** Returns the package; after a failure every call tries to load it again. */
  const current = () => {
    try {
      assets ??= load();
    } catch (cause) {
      const { message } = cause as Error;
      // The full message has a local path, so it only goes to the terminal.
      if (message !== lastError)
        logger.error(`Earth assets are not available: ${message}`);
      lastError = message;
    }
    return assets;
  };
  // Reports a missing package at startup, before the first request.
  current();

  return (
    request: IncomingMessage,
    response: ServerResponse,
    next: () => void,
  ) => {
    // The raw URL is used, because new URL() would resolve ".." segments and
    // let such a request reach Vite.
    const path = (request.url ?? "").split("?")[0];
    if (!path.startsWith(prefix)) return next();

    /** Sends an unchanged file as 304 without content, a changed one completely. */
    const sendFile = (type: string, content: Buffer) => {
      const hash = createHash("sha256").update(content).digest("base64url");
      const etag = `"${hash}"`;
      response.setHeader("ETag", etag);
      const known = (request.headers["if-none-match"] ?? "")
        .split(",")
        .map((tag) => tag.trim().replace(/^W\//, ""));
      if (!known.includes(etag)) return send(200, type, content);
      response.statusCode = 304;
      response.setHeader("Cache-Control", "no-cache");
      response.end();
    };

    /** Sends the answer; Node.js leaves out the body of a HEAD response. */
    const send = (status: number, type: string, body: string | Buffer) => {
      response.statusCode = status;
      response.setHeader("Content-Type", type);
      response.setHeader("Content-Length", Buffer.byteLength(body));
      // A replaced package must not leave old files in the browser.
      response.setHeader("Cache-Control", "no-cache");
      response.end(body);
    };

    if (request.method !== "GET" && request.method !== "HEAD") {
      response.setHeader("Allow", "GET, HEAD");
      return send(405, plainText, "Method not allowed\n");
    }
    const loaded = current();
    if (!loaded) {
      const hint = "Check EARTH_LOCAL_DIR and the message in the terminal.";
      return send(500, plainText, `Earth assets are not available. ${hint}\n`);
    }
    const file = readListedFile(loaded, path.slice(prefix.length));
    if (!file) return send(404, plainText, "Earth asset not found\n");
    sendFile(file.type, file.content);
  };
}

/**
 * Creates the plugin that is switched on in vite.config.ts.
 * Input: none; the root and the mode come from the Vite command.
 * Returns the Vite plugin for the dev server, the preview and the build.
 */
export function earthAssets(): Plugin {
  let root = "";
  /** Adds the handler ahead of Vite's own ones, which answer with HTML. */
  const serve = (server: ViteDevServer | PreviewServer) => {
    const { base, logger, mode } = server.config;
    const prefix = `${base.startsWith("/") ? base : "/"}earth/`;
    server.middlewares.use(
      createHandler(() => loadPackage(root, mode === "smoke"), prefix, logger),
    );
  };
  return {
    name: "earth-assets",
    async config(config, { command, mode, isPreview }) {
      root = resolve(config.root ?? process.cwd());
      checkSource(root, mode, command === "build");
      if (command === "build") checkPublicFolder(root);
      if (command === "build" || isPreview) return;
      const deny = await denyList(root, config.server?.fs?.deny);
      return { server: { fs: { deny } } };
    },
    configureServer: serve,
    configurePreviewServer: serve,
  };
}
