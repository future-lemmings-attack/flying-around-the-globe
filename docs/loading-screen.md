# Loading screen

The loading screen shows what the game is doing from the opening of the page to the
first playable frame. The player gets the plane exactly when the screen disappears. The
[quality screen](graphics-quality.md) takes its place while the player chooses.

## Files

| File                   | Role                                                              |
| ---------------------- | ----------------------------------------------------------------- |
| `index.html`           | `#loading`: title, drawing and status; `#hud`: the hidden HUD     |
| `src/style.css`        | Layout and the orbit animation of the plane                       |
| `src/loadingScreen.ts` | `createLoadingScreen()`: changes the texts and the visibility     |
| `src/main.ts`          | `start()` calls it when an operation starts; `loadEarthPackage()` |
| `e2e/loading.e2e.ts`   | The tests, named `KAN-35`                                         |

`createLoadingScreen(element)` gets the `#loading` element and returns three functions.
Each one changes the page at once:

| Function                       | Effect                                                |
| ------------------------------ | ----------------------------------------------------- |
| `show(stage)`                  | Shows the screen with the text of the operation       |
| `showFiles(resolution, ready)` | Shows the level and the number of ready files, 0 to 5 |
| `hide()`                       | Hides the screen without a transition                 |

## Stages

| Stage     | Text                       | Operation                                                      |
| --------- | -------------------------- | -------------------------------------------------------------- |
| `prepare` | Preparing the game…        | The script and WebGL start. The text is already in the HTML    |
| `load`    | Loading the Earth…         | The five package files and `earth.png` are loaded in parallel  |
| `surface` | Preparing the surface…     | The ocean is brightened and the texture is created             |
| `terrain` | Shaping the terrain…       | The sphere is created                                          |
| `takeoff` | Getting ready for takeoff… | The objects and the shaders are created, the first frame drawn |

The file counter appears in `load` and stays visible until the end. `earth.png` is not
counted, so the screen can stay in `load` with 5 of 5 files.

The operations are never slowed down to make a text readable. `surface` and `terrain`
currently run in one task, so the browser normally does not paint them. They will become
visible when their work takes longer.

## The first frame

Five ready files do not mean that the game can be played. After them, `start()`:

1. compiles the shaders with `renderer.compileAsync()`,
2. waits for an animation frame and calls `drawFrame()` once, with no elapsed time,
3. hides the screen, shows `#hud` and connects the keyboard with `createInput()`,
4. starts the only loop with `renderer.setAnimationLoop(drawFrame)`.

Until step 3 the controls are `NO_CONTROLS` and no key listener exists, so a key pressed
earlier has no effect.

## The Earth package

`loadEarthPackage()` loads the chosen level with the
[browser loader](earth-assets.md#the-browser-loader). A missing file stops the start.

- **The globe is still drawn from `earth.png`.** The decoded layers are therefore freed
  at once. The globe that uses them (KAN-37) has to keep them.
- **Only builds that have the package request it:** the dev server, and the release build
  with `VITE_EARTH_ASSET_SOURCE=remote`. Every other build, so also the pull request
  previews and `npm run preview`, starts with `earth.png` alone and shows no counter. The
  condition is `hasEarthPackage` in `src/main.ts`; see
  [Earth release switch](ci.md#earth-release-switch).

## Accessibility

- The status is one `role="status"` region with `aria-atomic="true"`, so a screen reader
  reads the operation and the counter together. It may skip a text that is quickly
  replaced.
- The drawing is hidden from screen readers.
- The animation exists only under `prefers-reduced-motion: no-preference`. There are no
  transitions, so with reduced motion nothing moves.
- The text is English, so the section has `lang="en"`.

## Errors

`showError()` hides the loading screen and shows `#error`. There is no retry yet
(KAN-36): the player has to reload the page.

The graphics context can also be lost while `start()` waits for something. It therefore
calls `hasFailed()` after every wait and stops if a message is already shown. A new
`await` in `start()` needs the same check; otherwise the loading screen comes back and the
flight starts behind the message.
