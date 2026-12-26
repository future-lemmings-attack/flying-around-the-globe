# Earth assets

The Earth asset package holds map layers for the globe: land, ocean, surface,
lakes, terrain and more. It is not in Git, so every developer has their own copy,
which can be damaged, incomplete or from another version. `scripts/check-earth.mjs`
finds these problems by comparing the copy with a version lock that is in Git.

The check only reads local files. It does not download the package, and it is not
part of the Git hooks or CI. The application does not load the package yet.

## Files

| File                         | Role                                                      |
| ---------------------------- | --------------------------------------------------------- |
| `earth-assets.lock.json`     | the required package version and the hash of its manifest |
| `scripts/check-earth.mjs`    | the check                                                 |
| `public/assets/`             | default place of the package; ignored by Git              |
| `manifest.json` (in package) | version, and the path, size and SHA-256 of each file      |
| `.env.development.local`     | optional, ignored by Git; can set another folder          |
| `tests/earth-assets.test.ts` | tests                                                     |

## Commands

| Command                    | Checks                                 | When to use it                                      |
| -------------------------- | -------------------------------------- | --------------------------------------------------- |
| `npm run check:earth`      | the lock and the whole package         | after unpacking or replacing a package              |
| `npm run check:earth:lock` | only the format of the two lock fields | after editing the lock, or when you have no package |

`check:earth:lock` does not look for the package, so it cannot tell whether the
hash is the right one.

The exit code is 0 on success and 1 on failure. A successful `npm run check:earth`
prints:

```text
Verified 22 files
1k: 662042 bytes
2k: 1519264 bytes
4k: 4300449 bytes
```

The last three lines are the total size of the files needed at startup in each
resolution: its four maps and `terrain.bin`.

## The lock

- `version`: the package version, in the form `v1.3.0`.
- `manifestSha256`: the SHA-256 of the unchanged bytes of `manifest.json`, as 64
  lowercase hexadecimal characters.

The manifest contains the hash of every other file, so this one hash pins the
contents of all listed files.

## Where the package is looked for

The first non-empty value is used:

1. `EARTH_LOCAL_DIR` in the environment;
2. `EARTH_LOCAL_DIR` in `.env.development.local`, in the project root;
3. `public/assets/earth-<version>`, with the version from the lock.

The folder must contain `manifest.json` directly. A relative path starts from the
project root. If a configured folder is wrong, the check fails; it does not try the
next one.

## What `npm run check:earth` verifies

1. The format of the lock.
2. The SHA-256 of `manifest.json`, before its content is parsed.
3. The manifest: `version` equals the lock version, `schemaVersion` is `1`, and
   `files` is an array.
4. The manifest entries: each has a unique relative `path` inside the package, a
   valid `bytes` and a valid `sha256`. The 16 required files are listed, and
   `terrain.bin` is listed with 263682 bytes.
5. Every listed file: it exists, does not lead outside the package through a
   symlink, and has the right size and then the right SHA-256.

Steps 1 to 4 stop at the first failed check. Step 5 checks all files and reports every
wrong one. Files in the folder that the manifest does not list are ignored.

## Common errors

Except for the usage line, errors start with `Earth asset check failed:`.

| Message                                                   | What to do                                                                                                                             |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `Cannot read <folder>/manifest.json (ENOENT). …`          | The package is not in the printed folder. Unpack it there, or correct `EARTH_LOCAL_DIR`.                                               |
| `Wrong SHA-256 for <folder>/manifest.json: …`             | The manifest was changed or belongs to another version. Unpack the version named in the lock again. Do not edit the lock to hide this. |
| `Cannot read <file> (ENOENT)`                             | A listed file is missing. Unpack the package again.                                                                                    |
| `Wrong size for <file>: …`, `Wrong SHA-256 for <file>: …` | The file is damaged or was edited. Unpack the package again.                                                                           |
| `Invalid version in earth-assets.lock.json: …`            | Correct the field that the message names; it can also be `manifestSha256`.                                                             |
| `Usage: node scripts/check-earth.mjs …`                   | The script needs exactly one of `--local` and `--lock-only`. Use the npm commands.                                                     |

## Changing the version

The check never updates the lock. Change it by hand:

1. Unpack the new package into `public/assets/earth-<version>`. If you use
   `EARTH_LOCAL_DIR`, point it to the new package.
2. Calculate the hash of the new manifest:

   ```bash
   sha256sum public/assets/earth-<version>/manifest.json
   ```

3. Change `version` and `manifestSha256` in `earth-assets.lock.json` together. If
   only one of them is new, `npm run check:earth` fails.
4. Update the same two values in the `AC1` test in `tests/earth-assets.test.ts`.
5. Run `npm run check:earth` and `npx vitest run tests/earth-assets.test.ts`.

## Before you change the script

- **Required files:** `requiredFiles` lists `land.webp`, `ocean.webp`,
  `surface.png` and `lakes.png` in each of `1k`, `2k` and `4k`, plus `terrain.bin`,
  `wave-a.png`, `wave-b.png` and `noise.png`. Other files are optional, but are
  verified if the manifest lists them. The tests have their own copy of the list.
- **Terrain size:** `terrain.bin` must be 513 × 257 × 2 = 263682 bytes. This value is
  fixed in the script, so a package with another terrain size needs a code change.
- **No writes, no network:** the script must stay read-only and work offline.
- **Tests:** they run the script in temporary projects with a small generated
  package, because the real one is not in Git. After a change, also run
  `npm run check:earth` with the real package.
