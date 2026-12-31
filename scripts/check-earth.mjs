// Checks the Earth asset version lock (--lock-only) or the local package (--local).
// Input: exactly one mode switch; the working directory is the project root.
// Result: exit code 0 on success, 1 on failure. It never writes files.
import { error, log } from "node:console";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import process from "node:process";
import {
  lockName,
  readLock,
  readManifest,
  requiredFiles,
  resolutions,
  resolvePackageFile,
  resolvePackageFolder,
} from "./earth-package.ts";

const usage = "Usage: node scripts/check-earth.mjs --local | --lock-only";

/**
 * Checks one listed file: existence, real location, size, then SHA-256.
 * Input: the absolute package folder and a valid manifest entry.
 * Returns nothing; throws an error naming the file and the problem.
 */
function verifyFile(folder, { path, bytes, sha256 }) {
  let size;
  let hash;
  try {
    const realPath = resolvePackageFile(folder, path);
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
  const problems = [];
  for (const entry of files) {
    try {
      verifyFile(folder, entry);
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
  const root = process.cwd();
  const lock = readLock(root);
  if (mode === "--local") {
    const folder = resolvePackageFolder(root, lock.version);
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
