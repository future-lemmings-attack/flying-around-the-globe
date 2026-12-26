// Checks the Earth asset version lock (--lock-only) or the local package (--local).
// Input: exactly one mode switch; the working directory is the project root.
// Result: exit code 0 on success, 1 on failure. It never writes files.
import { error, log } from "node:console";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import process from "node:process";
import { parseEnv } from "node:util";

const lockName = "earth-assets.lock.json";
const usage = "Usage: node scripts/check-earth.mjs --local | --lock-only";
const envName = ".env.development.local";
const hashPattern = /^[0-9a-f]{64}$/;
const hashFormat = "64 lowercase hexadecimal characters";
const terrainBytes = 513 * 257 * 2;
const resolutions = ["1k", "2k", "4k"];
const requiredFiles = [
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

/**
 * Reads the version lock and checks the format of its two fields.
 * Input: none; reads the lock file from the working directory.
 * Returns the parsed lock; throws an error naming the wrong file or field.
 */
function readLock() {
  let lock;
  try {
    lock = JSON.parse(readFileSync(lockName, "utf8"));
  } catch (cause) {
    throw new Error(`Cannot read ${lockName}: ${cause.message}`, { cause });
  }
  for (const [field, pattern, expected] of [
    ["version", /^v\d+\.\d+\.\d+$/, "v<number>.<number>.<number>"],
    ["manifestSha256", hashPattern, hashFormat],
  ]) {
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
 * Input: none; reads the file from the working directory.
 * Returns the value, or undefined if the file or the setting is missing.
 */
function readEnvFileSetting() {
  try {
    return parseEnv(readFileSync(envName, "utf8")).EARTH_LOCAL_DIR;
  } catch (cause) {
    if (cause.code === "ENOENT") return undefined;
    throw new Error(`Cannot read ${envName}: ${cause.message}`, { cause });
  }
}

/**
 * Finds the package folder: environment, then env file, then the default.
 * Input: the lock version, used in the default folder name.
 * Returns the absolute path; an empty setting counts as missing.
 */
function resolvePackageFolder(version) {
  return resolve(
    process.env.EARTH_LOCAL_DIR ||
      readEnvFileSetting() ||
      `public/assets/earth-${version}`,
  );
}

/**
 * Checks whether a manifest path is relative and stays inside the package.
 * Input: the path value of a manifest entry, of any type.
 * Returns true for a safe path, false otherwise.
 */
function isPackagePath(path) {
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
function validateEntries(files) {
  const entries = new Map();
  for (const [index, entry] of files.entries()) {
    if (entry === null || typeof entry !== "object") {
      throw new Error(
        `Invalid files[${index}] in manifest.json: expected an object, received ${JSON.stringify(entry)}`,
      );
    }
    const { path, bytes, sha256 } = entry;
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
    if (!Number.isSafeInteger(bytes) || bytes < 0) {
      throw new Error(
        `Invalid bytes for ${path} in manifest.json: expected a non-negative integer, received ${JSON.stringify(bytes)}`,
      );
    }
    if (typeof sha256 !== "string" || !hashPattern.test(sha256)) {
      throw new Error(
        `Invalid sha256 for ${path} in manifest.json: expected ${hashFormat}, received ${JSON.stringify(sha256)}`,
      );
    }
    entries.set(path, entry);
  }
  const missing = requiredFiles.filter((path) => !entries.has(path));
  if (missing.length > 0) {
    throw new Error(
      `Required files missing from manifest.json: ${missing.join(", ")}`,
    );
  }
  const { bytes } = entries.get("terrain.bin");
  if (bytes !== terrainBytes) {
    throw new Error(
      `Invalid bytes for terrain.bin in manifest.json: expected ${terrainBytes}, received ${bytes}`,
    );
  }
}

/**
 * Reads the package manifest and checks it against the lock.
 * Input: the absolute package folder and the parsed lock.
 * Returns the valid manifest; throws an error naming the wrong file or field.
 */
function readManifest(folder, lock) {
  const manifestPath = join(folder, "manifest.json");
  let raw;
  try {
    raw = readFileSync(manifestPath);
  } catch (cause) {
    throw new Error(
      `Cannot read ${manifestPath} (${cause.code}). Set EARTH_LOCAL_DIR to the Earth package folder.`,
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
    throw new Error(`Cannot parse ${manifestPath}: ${cause.message}`, {
      cause,
    });
  }
  for (const [field, expected] of [
    ["version", lock.version],
    ["schemaVersion", 1],
  ]) {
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
 * Checks one listed file: existence, real location, size, then SHA-256.
 * Input: the real path of the package folder and a valid manifest entry.
 * Returns nothing; throws an error naming the file and the problem.
 */
function verifyFile(realFolder, { path, bytes, sha256 }) {
  let size;
  let hash;
  try {
    const realPath = realpathSync(join(realFolder, path));
    const inner = relative(realFolder, realPath);
    // On Windows, the relative path to another drive is absolute.
    if (inner.split(sep)[0] === ".." || isAbsolute(inner)) {
      throw new Error("it leads outside the package");
    }
    const stats = statSync(realPath);
    if (!stats.isFile()) throw new Error("not a regular file");
    size = stats.size;
    // A file with the wrong size is not read, because its hash cannot match.
    if (size === bytes) {
      hash = createHash("sha256").update(readFileSync(realPath)).digest("hex");
    }
  } catch (cause) {
    throw new Error(`Cannot read ${path} (${cause.code ?? cause.message})`, {
      cause,
    });
  }
  if (size !== bytes) {
    throw new Error(
      `Wrong size for ${path}: expected ${bytes}, received ${size}`,
    );
  }
  if (hash !== sha256) {
    throw new Error(
      `Wrong SHA-256 for ${path}: expected ${sha256}, received ${hash}`,
    );
  }
}

/**
 * Checks every listed file, so that one run reports all wrong files.
 * Input: the absolute package folder and the valid files array of the manifest.
 * Returns nothing; throws one error with a line for each wrong file.
 */
function verifyFiles(folder, files) {
  // The folder itself may be a symlink, so real paths are compared.
  const realFolder = realpathSync(folder);
  const problems = [];
  for (const entry of files) {
    try {
      verifyFile(realFolder, entry);
    } catch (cause) {
      problems.push(cause.message);
    }
  }
  if (problems.length > 0) throw new Error(problems.join("\n"));
}

/**
 * Adds up the files loaded at startup: the four maps and the terrain.
 * Input: the valid files array of the manifest and a resolution folder name.
 * Returns the total size in bytes.
 */
function startupBytes(files, resolution) {
  const startupFiles = requiredFiles.filter(
    (path) => path.startsWith(`${resolution}/`) || path === "terrain.bin",
  );
  return files
    .filter(({ path }) => startupFiles.includes(path))
    .reduce((total, { bytes }) => total + bytes, 0);
}

/**
 * Runs the check selected by the mode switch.
 * Input: the command-line arguments after the script name.
 * Returns the exit code for a usage error (1) or success (0); throws if a check fails.
 */
function main(args) {
  const [mode] = args;
  if (args.length !== 1 || !["--local", "--lock-only"].includes(mode)) {
    error(usage);
    return 1;
  }
  const lock = readLock();
  if (mode === "--local") {
    const folder = resolvePackageFolder(lock.version);
    const { files } = readManifest(folder, lock);
    verifyFiles(folder, files);
    log(`Verified ${files.length} files`);
    for (const resolution of resolutions) {
      log(`${resolution}: ${startupBytes(files, resolution)} bytes`);
    }
    return 0;
  }
  log(`${lockName} is valid (${lock.version}).`);
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (cause) {
  error(`Earth asset check failed: ${cause.message}`);
  process.exitCode = 1;
}
