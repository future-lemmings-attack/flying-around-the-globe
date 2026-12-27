# Earth assets

The Earth asset package holds map layers for the globe: land, ocean, surface,
lakes, terrain and more. It is not in Git, so every developer has their own copy,
which can be damaged, incomplete or from another version. `scripts/check-earth.mjs`
finds these problems by comparing the copy with a version lock that is in Git.

The dev server and the local preview serve the same copy at `/earth/<version>/`, so
the Earth can be tried without a network connection. The game itself does not
request these files yet.

The check and the server only read local files. Neither downloads the package, and
the check is not part of the Git hooks or CI.

## Files

| File                         | Role                                                      |
| ---------------------------- | --------------------------------------------------------- |
| `earth-assets.lock.json`     | the required package version and the hash of its manifest |
| `scripts/earth-package.ts`   | shared rules: lock, package folder and manifest           |
| `scripts/check-earth.mjs`    | the check                                                 |
| `scripts/earth-server.ts`    | the Vite plugin that serves the package                   |
| `vite.config.ts`             | switches the plugin on for dev, build and preview         |
| `local-assets/`              | default place of the package; ignored by Git              |
| `manifest.json` (in package) | version, and the path, size and SHA-256 of each file      |
| `.env.development.local`     | optional, ignored by Git; can set another folder          |
| `e2e/fixtures/earth/`        | small sample package of the smoke mode, with its own lock |
| `tests/earth-assets.test.ts` | tests of the check                                        |
| `tests/earth-server.test.ts` | tests of the server                                       |
| `tests/earth-fixture.ts`     | generated package used by both tests                      |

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
3. `local-assets/earth-<version>`, with the version from the lock.

The folder must contain `manifest.json` directly. A relative path starts from the
project root. If a configured folder is wrong, the check fails; it does not try the
next one.

The check, `npm run dev` and `npm run preview` all use this order. The preview takes
only `EARTH_LOCAL_DIR` from `.env.development.local`, no other setting.

### Moving a package from `public/assets/`

The default folder used to be `public/assets/`. Vite copies everything in `public/`
into `dist/`, so `npm run build` now stops while an item starting with `earth-` is
there. Move the package, and its zip file if you kept it:

```bash
mkdir -p local-assets
mv public/assets/earth-* local-assets/
```

## The local server

`npm run dev` serves the package during development. `npm run build` followed by
`npm run preview` serves it next to the finished build. Both use the same handler,
so a URL such as `/earth/v1.3.0/4k/land.webp` returns the same file in both.

The plugin answers every request under `/earth/`. Everything else, including
`/earth.png`, is left to Vite.

| Request                                                             | Answer                            |
| ------------------------------------------------------------------- | --------------------------------- |
| `GET` for `manifest.json` or a listed file, with the lock's version | 200 and the file                  |
| `HEAD` for the same                                                 | 200 and the same headers, no body |
| another version, an unlisted or missing file, a malformed URL       | 404, plain text                   |
| another method                                                      | 405                               |
| the package or the lock is missing or invalid                       | 500, plain text                   |

- **Missing package:** the server still starts, because the game works without the
  package. The terminal shows the folder that was tried. The browser only gets the
  name of the setting, never a local path. After you unpack the package, reload the
  page; no restart is needed.
- **Changed package:** once the manifest has been accepted, it is not read again.
  Restart the server after changing the lock or switching to another package.
- **No hash check:** the server compares only the manifest with the lock. Use
  `npm run check:earth` to find damaged files.
- **Direct URLs:** Vite's dev server would also serve the package folder as ordinary
  project files (`/local-assets/...`, `/@fs/...`). The plugin adds the folder to
  `server.fs.deny`. Setting that option replaces Vite's own list, so the plugin adds
  Vite's defaults back.

### Asset source

`VITE_EARTH_ASSET_SOURCE` may be empty or `local` in every command. `remote` is
accepted only by a build, and only if the process environment has all of these:

| Variable                | Value             | Set by                     |
| ----------------------- | ----------------- | -------------------------- |
| `GITHUB_EVENT_NAME`     | `push`            | GitHub                     |
| `GITHUB_REF`            | `refs/heads/main` | GitHub                     |
| `EARTH_RELEASE_ENABLED` | `true`            | the build step in `ci.yml` |

These three are not read from `.env` files. In any other case, and always in dev, smoke
mode and preview, `remote` stops the command before it starts, as does any unknown
value. The rule is in `checkSource()` in `scripts/earth-server.ts`. The CI side is in
[Earth release switch](ci.md#earth-release-switch).

### Smoke mode

`vite --mode smoke`, which the Playwright tests use, always serves
`e2e/fixtures/earth/` and ignores `EARTH_LOCAL_DIR`. The sample has the 16 required
files: tiny one-colour images and a flat, zero-filled `terrain.bin`. Prettier and Git
leave the folder unchanged, because any changed byte in `manifest.json` breaks its
hash.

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

1. Unpack the new package into `local-assets/earth-<version>`. If you use
   `EARTH_LOCAL_DIR`, point it to the new package.
2. Calculate the hash of the new manifest:

   ```bash
   sha256sum local-assets/earth-<version>/manifest.json
   ```

3. Change `version` and `manifestSha256` in `earth-assets.lock.json` together. If
   only one of them is new, `npm run check:earth` fails.
4. Update the same two values in the `AC1` test in `tests/earth-assets.test.ts`.
5. In `e2e/fixtures/earth/`, change `version` in `manifest.json`, then `version` and
   `manifestSha256` in the sample's own `earth-assets.lock.json`.
6. The tests use `v1.3.0` in `tests/earth-fixture.ts` and `tests/earth-server.test.ts`
   for their generated package. They do not depend on the real version.
7. Run `npm run check:earth` and
   `npx vitest run tests/earth-assets.test.ts tests/earth-server.test.ts`.

## Before you change the code

- **Required files:** `requiredFiles` lists `land.webp`, `ocean.webp`,
  `surface.png` and `lakes.png` in each of `1k`, `2k` and `4k`, plus `terrain.bin`,
  `wave-a.png`, `wave-b.png` and `noise.png`. Other files are optional, but are
  verified if the manifest lists them. The tests have their own copy of the list.
- **Terrain size:** `terrain.bin` must be 513 × 257 × 2 = 263682 bytes. This value is
  fixed in `scripts/earth-package.ts`, so a package with another terrain size needs a code change.
- **No writes, no network:** the check and the server must stay read-only and work
  offline. The server tests fail on any connection to another machine.
- **Paths:** the server looks up the decoded URL in the manifest and then checks the
  real path of the file. Do not replace this with `new URL()`: it resolves `..`, and
  the request would reach Vite.
- **Tests:** they run the check and the real Vite commands in temporary projects with a small generated
  package, because the real one is not in Git. After a change, also run
  `npm run check:earth` with the real package.
