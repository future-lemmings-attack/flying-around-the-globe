# Earth assets

The Earth asset package holds map layers for the globe: land, ocean, surface,
lakes, terrain and more. It is not in Git, so every developer has their own copy,
which can be damaged, incomplete or from another version. `scripts/check-earth.mjs`
finds these problems by comparing the copy with a version lock that is in Git.

The dev server and the local preview serve the same copy at `/earth/<version>/`, so
the Earth can be tried without a network connection. On the dev server the game loads
five of these files at startup and does not start without them, because the globe is drawn
from them. See [Earth surface](earth-surface.md) and
[Loading screen](loading-screen.md#the-earth-package).

The check and the server only read local files. Neither downloads the package. CI
checks only the lock, because the package is not available there.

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
| `src/earth/assets.ts`        | the browser loader                                        |
| `tests/earth-assets.test.ts` | tests of the check and of the browser loader              |
| `e2e/earth-assets.e2e.ts`    | the loader in a real browser, with the sample package     |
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
| the same with the current `ETag` in `If-None-Match`                 | 304, no body                      |
| another version, an unlisted or missing file, a malformed URL       | 404, plain text                   |
| another method                                                      | 405                               |
| the package or the lock is missing or invalid                       | 500, plain text                   |

- **Missing package:** the server still starts, because the game works without the
  package. The terminal shows the folder that was tried. The browser only gets the
  name of the setting, never a local path. After you unpack the package, reload the
  page; no restart is needed.
- **Changed package:** once the manifest has been accepted, it is not read again.
  Restart the server after changing the lock or switching to another package.
- **Unchanged file:** the answer has an `ETag`, the hash of the content. The browser asks
  before every use (`Cache-Control: no-cache`), and gets 304 without content if its copy is
  still the same. A replaced file is therefore visible at once.
- **No hash check:** the server compares only the manifest with the lock. Use
  `npm run check:earth` to find damaged files.
- **Direct URLs:** Vite's dev server would also serve the package folder as ordinary
  project files (`/local-assets/...`, `/@fs/...`). The plugin adds the folder to
  `server.fs.deny`. Setting that option replaces Vite's own list, so the plugin adds
  Vite's defaults back.

### Asset source

On the deployed site, a `remote` build reads `/earth/<version>/` from the
[Worker route](ci.md#earth-package-route), which serves the private bucket.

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
files: tiny one-colour images and a flat, zero-filled `terrain.bin`. It also has a
`rivers/global.geojson` with one short river and a `cities/cities.json` with one city, both in Antarctica,
because every start loads them. Prettier and Git
leave the folder unchanged, because any changed byte in `manifest.json` breaks its
hash.

## The browser loader

`src/earth/assets.ts` downloads and decodes the files for the game. It has no user
interface and does not choose the resolution; the caller does both.

```ts
const loader = createEarthLoader();
const layers = await loader.load("2k", {
  onProgress: ({ file, completed, total }) => {},
  signal: controller.signal,
});
```

`createEarthLoader()` reads the build variables once and sends no request. Its optional
settings replace them, which is mainly useful in tests.

| `VITE_EARTH_ASSET_SOURCE` | Address of the files                                                             |
| ------------------------- | -------------------------------------------------------------------------------- |
| empty or `local`          | `<application base>/earth/<lock version>/`                                       |
| `remote`                  | `<VITE_EARTH_ASSET_BASE_URL>/<lock version>/`; must be a path on the same origin |

A wrong setting throws an error that names the variable. The address never changes
afterwards, so a retry is simply another `load()` call on the same loader. Requests use
`same-origin` mode and refuse redirects. There is no fallback address.

### Loading and progress

`load(resolution, options)` starts five requests at once: `land.webp`, `ocean.webp`,
`surface.png` and `lakes.png` of the chosen level (`1k`, `2k` or `4k`) and
`terrain.bin`. It resolves only when all five are decoded:

- `land`, `ocean`: sRGB textures.
- `surface`, `lakes`: `NoColorSpace` textures, because their pixels are data.
- `terrain`: a `Uint16Array` of 513 × 257 samples, row by row from north to south.
- `dispose()`: frees everything.

`onProgress` is called once per file, after it is decoded, in the order of completion.

`loadMaps(resolution, options)` loads only the maps of a level, with the same rules and one event of
`onProgress` for every file. For 16K it also returns `landEast`, `surfaceEast` and `lakesEast`. An
`ocean` given in the options is used instead of a request, and `dispose(keep)` leaves that one
texture for the next set. The files of every level are listed by `levelFiles()` of
`src/earth/availability.ts`. The game uses it to change the level
[during the flight](graphics-quality.md#changing-during-the-flight).

`loadTerrainDetail(options)` loads the optional terrain of 4K, `terrain-1024x512.bin` and
`terrain-normal-4096x2048.webp`, both or none. It returns `samples` (1025 × 513), `normals`, a
`NoColorSpace` texture, and `dispose()`. The game calls it only during the flight, see
[Terrain](terrain.md#detail-terrain-of-4k). Packages such as v1.3.0 have neither file.

`loadTile(level, row, column, options)` loads one [terrain tile](terrain.md#terrain-tiles-of-8k-and-16k)
of 8K or 16K, both files or none. It returns `samples` (129 × 129 or 257 × 257), `normals` and
`dispose()`.

`loadPicture(options)` loads `earth.png` from the application folder with the same rules.
It returns `picture`, a texture whose first row is the south, and `dispose()`. It applies
the colour profile of the file, unlike the maps. Only the builds without the package use it.

### Errors and cancelling

| Rejected with            | When                                                                                                                  |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `EarthAssetError`        | A file failed. `file` is its path in the package. `status` is the HTTP status, or `undefined` if no response arrived. |
| the reason of the signal | The caller aborted the `AbortSignal`.                                                                                 |

In both cases the other requests stop, and the finished layers are freed. The caller
gets no partial result. The loader never retries by itself. Cancelling after a successful
load has no effect.

`EarthAssetError` has two more fields:

- `timedOut`: true if no new data of the file arrived for 20 seconds (`STALL_LIMIT`). A slow
  download that keeps arriving may take any time, and the decoding has no limit.
- `retryAfter`: the seconds to wait after a 429, otherwise `undefined`. It comes from the
  `Retry-After` header, which can be a number or a date. A missing or wrong value gives 30
  seconds, and the longest waiting time is 300 seconds.

### City list

`loadCities(options)` loads `cities/cities.json` and returns the checked cities. The game
calls it after the first frame of every start, see [Destination](destination.md). It can be called
again after a failure, and does not need `markFirstFrame()`.

### Rivers

`loadRivers(options)` loads `rivers/global.geojson` and returns the checked [rivers](rivers.md). It
can be called again after a failure, and does not need `markFirstFrame()`. The game calls it after
the first frame, because the rivers are on by default.

### City lights

`loadLights(options)` loads `night/lights.jpg`, or another night map given as its second argument, and returns `lights` and `dispose()`. The texture has one
channel (`RedFormat`, `NoColorSpace`), because the picture is grey; this takes a quarter of the graphics
memory of a colour map. The game calls it only when the player switches on the
[city lights](day-night.md#the-city-lights). It can be called again after a failure, needs neither
`loadCities()` nor `markFirstFrame()`, and the sample package of the smoke mode does not have the file.

### Optional levels

`loadAvailability(options)` reads `manifest.json` after `markFirstFrame()` and returns what the
package has beyond the start: the complete 8K and 16K levels with their sizes, and the night maps.
It returns nothing for a manifest that is missing, wrong or of another version.
`npm run check:earth` accepts a package with or without these files, but rejects a level of which
only a part is listed. The Worker allows their names.

### Water layers

`loadWater(options)` loads `wave-a.png` and `wave-b.png` as `waveA` and `waveB`, both or
neither, for the [ocean](ocean.md). `loadNoise(options)` loads `noise.png` as `noise`
for the foam. It is separate, so neither failure stops the other. Both reject without a request
until `markFirstFrame()` is called, which the game does after its first playable frame. If they fail, the layers of `load()` stay usable.

### Before you change the loader

- **Free the bitmaps:** `Texture.dispose()` does not close the `ImageBitmap`. Always use
  the `dispose()` of the result.
- **Image direction:** Three.js ignores `Texture.flipY` for bitmaps, so the image is
  flipped while decoding. A browser test checks the direction.
- **No colour conversion:** `wave-b.png` has an sRGB tag and `noise.png` an alpha channel.
  Without the decoding options the browser would change their values.
- **`import.meta.env`:** read its values one by one. Passing the whole object puts every
  `VITE_` value into the public build.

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
7. Update `EARTH_SIZES` in `src/earth/quality.ts`: the version, and for each level the sum
   of the `bytes` of its four maps and `terrain.bin` in the new `manifest.json`. Then
   update the expected values in `tests/quality.test.ts` and `e2e/loading.e2e.ts`, and the
   table in [Graphics quality](graphics-quality.md#data-sizes).
8. Replace the [test masks](earth-surface.md#the-test-masks).
9. Run `npm run check:earth` and
   `npx vitest run tests/earth-assets.test.ts tests/earth-server.test.ts tests/quality.test.ts`.

## Before you change the code

- **Required files:** `requiredFiles` lists `land.webp`, `ocean.webp`,
  `surface.png` and `lakes.png` in each of `1k`, `2k` and `4k`, plus `terrain.bin`,
  `wave-a.png`, `wave-b.png` and `noise.png`. Other files are optional, but are
  verified if the manifest lists them. The tests have their own copy of the list.
- **Terrain size:** `terrain.bin` must be 513 × 257 × 2 = 263682 bytes. This value is
  fixed in `scripts/earth-package.ts`, so a package with another terrain size needs a code change.
- **Detail terrain:** optional, but `terrain-1024x512.bin` (1025 × 513 × 2 = 1051650 bytes) and
  `terrain-normal-4096x2048.webp` must be listed together.
- **Terrain tiles:** optional, but a level that lists one file of `terrain-tiles/8k/` or
  `terrain-tiles/16k/` must list all 256, and every `.bin` has 33282 or 132098 bytes.
- **No writes, no network:** the check and the server must stay read-only and work
  offline. The server tests fail on any connection to another machine.
- **Paths:** the server looks up the decoded URL in the manifest and then checks the
  real path of the file. Do not replace this with `new URL()`: it resolves `..`, and
  the request would reach Vite.
- **Tests:** they run the check and the real Vite commands in temporary projects with a small generated
  package, because the real one is not in Git. After a change, also run
  `npm run check:earth` with the real package.
