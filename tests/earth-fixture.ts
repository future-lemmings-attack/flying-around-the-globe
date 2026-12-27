// Shared fixture of the Earth asset tests: a small generated package and its lock.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export const lockName = "earth-assets.lock.json";
export const defaultPackage = "local-assets/earth-v1.3.0";
export const terrainBytes = 263_682;

export type Entry = { path: string; bytes: number; sha256: string };
export type Manifest = {
  version: string;
  schemaVersion: number;
  files: Entry[];
};

export const sha256 = (data: string | Buffer) =>
  createHash("sha256").update(data).digest("hex");

/** The 16 layers that every manifest must list. */
export const requiredFiles = [
  ...["1k", "2k", "4k"].flatMap((resolution) =>
    ["land.webp", "ocean.webp", "surface.png", "lakes.png"].map(
      (name) => `${resolution}/${name}`,
    ),
  ),
  "terrain.bin",
  "wave-a.png",
  "wave-b.png",
  "noise.png",
];

/** Contents of the 22 fixture files: 16 required and 6 optional layers. */
export function packageFiles(): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  for (const [resolution, bytes] of [
    ["1k", 10],
    ["2k", 20],
    ["4k", 40],
  ] as const) {
    for (const name of ["land.webp", "ocean.webp", "surface.png", "lakes.png"])
      files.set(`${resolution}/${name}`, Buffer.alloc(bytes, name));
  }
  files.set("terrain.bin", Buffer.alloc(terrainBytes, 1));
  for (const path of [
    "wave-a.png",
    "wave-b.png",
    "noise.png",
    "rivers/global.geojson",
    "rivers/danube.geojson",
    "cities/cities.json",
    "night/lights.jpg",
    "LICENSE",
    "ATTRIBUTIONS.md",
  ])
    files.set(path, Buffer.from(path));
  return files;
}

/** Writes a file and creates its parent folders. */
export function put(path: string, data: string | Buffer) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}

/**
 * Creates a valid package and a matching lock; `change` can alter the manifest.
 * The folder is relative to the project.
 */
export function writePackage(
  project: string,
  change?: (manifest: Manifest) => void,
  folder = defaultPackage,
) {
  const files = packageFiles();
  for (const [path, data] of files) put(join(project, folder, path), data);
  const manifest: Manifest = {
    version: "v1.3.0",
    schemaVersion: 1,
    files: [...files].map(([path, data]) => ({
      path,
      bytes: data.length,
      sha256: sha256(data),
    })),
  };
  change?.(manifest);
  const raw = JSON.stringify(manifest, null, 2);
  put(join(project, folder, "manifest.json"), raw);
  put(
    join(project, lockName),
    JSON.stringify({ version: "v1.3.0", manifestSha256: sha256(raw) }),
  );
}
