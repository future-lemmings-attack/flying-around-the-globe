// Chooses the Earth package of the startup measurement. Used by playwright.perf.config.ts
// and e2e/startup.perf.ts, so both speak about the same files.
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  readLock,
  readManifest,
  resolvePackageFolder,
} from "../scripts/earth-package.ts";

const root = fileURLToPath(new URL("..", import.meta.url));

/**
 * Finds the package to measure: the developer's own copy, or the small sample if there is
 * no valid copy, as in CI. It reads only local files.
 * Returns the folder, the folder of its lock, and whether it is the real package.
 */
export function measuredPackage() {
  try {
    const lock = readLock(root);
    const folder = resolvePackageFolder(root, lock.version);
    readManifest(folder, lock);
    return { folder, lockRoot: root, real: true };
  } catch {
    const sample = join(root, "e2e/fixtures/earth");
    return { folder: sample, lockRoot: sample, real: false };
  }
}
