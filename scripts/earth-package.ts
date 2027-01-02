// Shared rules of the Earth asset package: the version lock, the package folder
// and the manifest. Used by scripts/check-earth.mjs and scripts/earth-server.ts,
// so that the check and the local server cannot disagree. It only reads files.
import { createHash } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import process from "node:process";
import { parseEnv } from "node:util";
import { levelFiles, levelTileFiles } from "../src/earth/availability.ts";
import { TILE_CELLS } from "../src/earth/tiles.ts";

export const lockName = "earth-assets.lock.json";
const envName = ".env.development.local";
const hashPattern = /^[0-9a-f]{64}$/;
const hashFormat = "64 lowercase hexadecimal characters";
const terrainBytes = 513 * 257 * 2;
// The optional terrain of 4K. Older packages have neither file.
const detailFile = "terrain-1024x512.bin";
const normalFile = "terrain-normal-4096x2048.webp";
const detailBytes = 1025 * 513 * 2;
export const resolutions = ["1k", "2k", "4k"];
export const requiredFiles = [
  ...resolutions.flatMap((resolution) =>
    ["land.webp", "ocean.webp", "surface.png", "lakes.png"].map(
      (name) => `${resolution}/${name}`,
    ),
  ),
  "terrain.bin",
  "wave-a.png",
  "wave-b.png",
  "noise.png",
];

/** The pinned package version and the SHA-256 of its raw manifest. */
export type Lock = { version: string; manifestSha256: string };
/** One listed file: path relative to the package, size in bytes and SHA-256. */
export type Entry = { path: string; bytes: number; sha256: string };
/** The checked content of manifest.json. */
export type Manifest = {
  version: string;
  schemaVersion: number;
  files: Entry[];
};

/**
 * Reads the version lock and checks the format of its two fields.
 * Input: the folder of the lock file, normally the project root.
 * Returns the parsed lock; throws an error naming the wrong file or field.
 */
export function readLock(folder: string): Lock {
  let lock;
  try {
    lock = JSON.parse(readFileSync(join(folder, lockName), "utf8"));
  } catch (cause) {
    throw new Error(`Cannot read ${lockName}: ${(cause as Error).message}`, {
      cause,
    });
  }
  for (const [field, pattern, expected] of [
    ["version", /^v\d+\.\d+\.\d+$/, "v<number>.<number>.<number>"],
    ["manifestSha256", hashPattern, hashFormat],
  ] as const) {
    const value = lock?.[field];
    if (typeof value !== "string" || !pattern.test(value)) {
      throw new Error(
        `Invalid ${field} in ${lockName}: expected ${expected}, received ${JSON.stringify(value)}`,
      );
    }
  }
  return lock;
}

/**
 * Reads EARTH_LOCAL_DIR from .env.development.local.
 * Input: the project root.
 * Returns the value, or undefined if the file or the setting is missing.
 */
function readEnvFileSetting(root: string): string | undefined {
  try {
    return parseEnv(readFileSync(join(root, envName), "utf8")).EARTH_LOCAL_DIR;
  } catch (cause) {
    const { code, message } = cause as NodeJS.ErrnoException;
    if (code === "ENOENT") return undefined;
    throw new Error(`Cannot read ${envName}: ${message}`, { cause });
  }
}

/**
 * Finds the package folder: environment, then env file, then the default.
 * Input: the project root and the lock version, used in the default folder name.
 * Returns the absolute path; an empty setting counts as missing.
 */
export function resolvePackageFolder(root: string, version: string): string {
  return resolve(
    root,
    process.env.EARTH_LOCAL_DIR ||
      readEnvFileSetting(root) ||
      `local-assets/earth-${version}`,
  );
}

/**
 * Checks whether a manifest path is relative and stays inside the package.
 * Input: the path value of a manifest entry, of any type.
 * Returns true for a safe path, false otherwise.
 */
function isPackagePath(path: unknown): path is string {
  return (
    typeof path === "string" &&
    !path.includes("\\") &&
    !/^[a-z]:/i.test(path) &&
    path.split("/").every((segment) => !["", ".", ".."].includes(segment))
  );
}

/**
 * Checks the manifest entries, the required files and the listed terrain size.
 * Input: the files array of the manifest.
 * Returns nothing; throws an error naming the first wrong entry or missing file.
 */
function validateEntries(files: unknown[]) {
  const entries = new Map<string, Entry>();
  for (const [index, entry] of files.entries()) {
    if (entry === null || typeof entry !== "object") {
      throw new Error(
        `Invalid files[${index}] in manifest.json: expected an object, received ${JSON.stringify(entry)}`,
      );
    }
    const { path, bytes, sha256 } = entry as Record<string, unknown>;
    if (!isPackagePath(path)) {
      // A string is printed raw, so that backslashes are not doubled.
      const received =
        typeof path === "string" ? `"${path}"` : JSON.stringify(path);
      throw new Error(
        `Invalid path in files[${index}] of manifest.json: expected a relative path inside the package, received ${received}`,
      );
    }
    if (entries.has(path)) {
      throw new Error(`Duplicate path in manifest.json: ${path}`);
    }
    if (!Number.isSafeInteger(bytes) || (bytes as number) < 0) {
      throw new Error(
        `Invalid bytes for ${path} in manifest.json: expected a non-negative integer, received ${JSON.stringify(bytes)}`,
      );
    }
    if (typeof sha256 !== "string" || !hashPattern.test(sha256)) {
      throw new Error(
        `Invalid sha256 for ${path} in manifest.json: expected ${hashFormat}, received ${JSON.stringify(sha256)}`,
      );
    }
    entries.set(path, entry as Entry);
  }
  const missing = requiredFiles.filter((path) => !entries.has(path));
  if (missing.length > 0) {
    throw new Error(
      `Required files missing from manifest.json: ${missing.join(", ")}`,
    );
  }
  const bytes = entries.get("terrain.bin")?.bytes;
  if (bytes !== terrainBytes) {
    throw new Error(
      `Invalid bytes for terrain.bin in manifest.json: expected ${terrainBytes}, received ${bytes}`,
    );
  }
  validateDetail(entries);
  validateHighLevels(entries);
  validateTiles(entries);
}

/**
 * Checks the optional terrain tiles of 8K and 16K: the game uses a level only with all of
 * them, and refuses a height grid of another size.
 * Input: the entries of the manifest by path.
 * Returns nothing; throws an error naming the first missing or wrong file.
 */
function validateTiles(entries: Map<string, Entry>) {
  for (const level of ["8k", "16k"] as const) {
    const files = levelTileFiles(level);
    if (!files.some((path) => entries.has(path))) continue;
    const missing = files.find((path) => !entries.has(path));
    if (missing)
      throw new Error(`Required files missing from manifest.json: ${missing}`);
    const bytes = (TILE_CELLS[level] + 1) ** 2 * 2;
    for (const path of files) {
      const found = entries.get(path)!.bytes;
      if (path.endsWith(".bin") && found !== bytes)
        throw new Error(
          `Invalid bytes for ${path} in manifest.json: expected ${bytes}, received ${found}`,
        );
    }
  }
}

/**
 * Checks the optional 8K and 16K levels: each one needs all of its files, because the game
 * does not offer a part of a level.
 * Input: the entries of the manifest by path.
 * Returns nothing; throws an error naming the missing files.
 */
function validateHighLevels(entries: Map<string, Entry>) {
  for (const level of ["8k", "16k"] as const) {
    const files = levelFiles(level);
    // The ocean of 8K is shared, so it alone does not announce a level.
    const listed = files.some(
      (path) => path !== "8k/ocean.webp" && entries.has(path),
    );
    if (!listed) continue;
    const missing = files.filter((path) => !entries.has(path));
    if (missing.length > 0) {
      throw new Error(
        `Required files missing from manifest.json: ${missing.join(", ")}`,
      );
    }
  }
}

/**
 * Checks the optional terrain of 4K: the game needs both files or neither.
 * Input: the entries of the manifest by path.
 * Returns nothing; throws an error naming the missing or wrong file.
 */
function validateDetail(entries: Map<string, Entry>) {
  const grid = entries.get(detailFile);
  if (!grid && !entries.has(normalFile)) return;
  const missing = [detailFile, normalFile].filter((path) => !entries.has(path));
  if (missing.length > 0) {
    throw new Error(
      `Required files missing from manifest.json: ${missing.join(", ")}`,
    );
  }
  if (grid?.bytes !== detailBytes) {
    throw new Error(
      `Invalid bytes for ${detailFile} in manifest.json: expected ${detailBytes}, received ${grid?.bytes}`,
    );
  }
}

/**
 * Reads the package manifest and checks it against the lock.
 * Input: the absolute package folder and the parsed lock.
 * Returns the valid manifest; throws an error naming the wrong file or field.
 */
export function readManifest(folder: string, lock: Lock): Manifest {
  const manifestPath = join(folder, "manifest.json");
  let raw;
  try {
    raw = readFileSync(manifestPath);
  } catch (cause) {
    throw new Error(
      `Cannot read ${manifestPath} (${(cause as NodeJS.ErrnoException).code}). Set EARTH_LOCAL_DIR to the Earth package folder.`,
      { cause },
    );
  }
  // The raw bytes are checked first, so unverified content is never parsed.
  const hash = createHash("sha256").update(raw).digest("hex");
  if (hash !== lock.manifestSha256) {
    throw new Error(
      `Wrong SHA-256 for ${manifestPath}: expected ${lock.manifestSha256}, received ${hash}`,
    );
  }
  let manifest;
  try {
    manifest = JSON.parse(raw.toString("utf8"));
  } catch (cause) {
    throw new Error(
      `Cannot parse ${manifestPath}: ${(cause as Error).message}`,
      { cause },
    );
  }
  for (const [field, expected] of [
    ["version", lock.version],
    ["schemaVersion", 1],
  ] as const) {
    const value = manifest?.[field];
    if (value !== expected) {
      throw new Error(
        `Invalid ${field} in manifest.json: expected ${JSON.stringify(expected)}, received ${JSON.stringify(value)}`,
      );
    }
  }
  if (!Array.isArray(manifest.files)) {
    throw new Error("Invalid files in manifest.json: expected an array");
  }
  validateEntries(manifest.files);
  return manifest;
}

/**
 * Finds the real location of a listed file, following symlinks.
 * Input: the package folder, which may be a symlink, and a manifest path.
 * Returns the real path; throws if the file is missing or leads outside.
 */
export function resolvePackageFile(folder: string, path: string): string {
  const realFolder = realpathSync(folder);
  const realPath = realpathSync(join(realFolder, path));
  const inner = relative(realFolder, realPath);
  // On Windows, the relative path to another drive is absolute.
  if (inner.split(sep)[0] === ".." || isAbsolute(inner)) {
    throw new Error("it leads outside the package");
  }
  return realPath;
}
