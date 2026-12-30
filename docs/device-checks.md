# Device checks

Emulation cannot show how a finger feels, and it cannot prove what a browser reports on real
hardware. Run these checks on real devices after a change of the joystick, the action
buttons, the layout of the flight or the [device detection](controls.md#the-decision), and
write the results into the [record](#record) below (KAN-46).

The automated part is in `e2e/device-detection.e2e.ts`, `e2e/mobile-controls.e2e.ts` and
`e2e/aircraft.e2e.ts`, see [Browser tests](browser-tests.md).

## Opening the game on the device

1. On the computer run `npm run dev -- --mode smoke --host`. Smoke mode gives
   `window.__flightSmoke()` and draws the small sample package, see
   [Browser tests](browser-tests.md#smoke-mode).
2. On a device of the same network open the printed network address.
3. Stop the server after the checks: with `--host` every device of the network can reach it.

In WSL the address is not reachable from outside until Windows forwards the port. An Android
phone or tablet on a USB cable works without that, see
[On a phone](performance.md#on-a-phone); the port of this server is the printed one, usually
`5173`.

To read `__flightSmoke()` on a phone or a tablet, use `chrome://inspect` on the computer
(Android) or the Web Inspector of Safari on a Mac (iPhone, iPad).

## Phone and tablet

Do every step in portrait and in landscape.

1. Start the flight. The joystick is in the bottom left corner and three buttons are in the
   bottom right corner.
2. Drag diagonally with one finger while a second finger touches the screen and leaves: the
   turn goes on.
3. Release the joystick: the plane flies straight.
4. Switch to another application during a drag and come back: the plane flies straight and
   no button looks pressed.
5. Drag and tap on the joystick: the page does not scroll, zoom or select anything.
6. Turn with the left thumb and tap the three buttons with the right one: each acts once,
   the turn goes on, and the drawings are easy to understand.
7. Tap a button twice quickly: the page does not zoom.
8. Rotate the device while one finger steers and another one holds a button. After lifting
   both, the plane flies straight and no button looks pressed.
9. Hold the device sideways with the bars of the browser visible: nothing covers the plane,
   the speed or the compass.
10. Choose another graphics quality with "Remember my choice", reload the page: the joystick
    and the buttons are still there.

## Touchscreen laptop

Use a real touchscreen laptop, in Chrome and in Firefox.

1. Open the game, touch the screen, make the window narrow, and start the flight by touch.
2. Before the start only the keyboard guide may be visible.
3. During the flight there is no joystick and no action button, also after touching the
   screen and resizing the window.
4. Enter `__flightSmoke().controlScheme` in the console. It must be `"keyboard"`.
5. Reload the page and repeat it with each saved mode: automatic, 1K, 2K and 4K.
6. Check the keys W, S, A, D, F, E and G.

## A wrong device detection

Note these values of the browser and add them as a test case to
`tests/deviceDetection.test.ts`:

- `navigator.userAgent`, `navigator.platform` and `navigator.maxTouchPoints`;
- the results of `matchMedia()` for `(pointer: fine)`, `(hover: hover)`, `(pointer: coarse)`
  and `(any-pointer: fine)`.

## Record

One row is one run. Add rows for further devices and keep the old ones.

- `Commit` is the output of `git rev-parse --short HEAD` on the computer.
- `Device and system` keeps the word phone, tablet or touchscreen laptop, followed by the
  model and the system version.
- `Result` is `pass`, `fail` or `not tested`. Only the person who did the check writes it.
  A `fail` needs the difference in the last column.
- Do not write personal data or identifiers of a device.

| Date | Commit | Device and system  | Browser | Orientation | Saved mode | Result     | Differences |
| ---- | ------ | ------------------ | ------- | ----------- | ---------- | ---------- | ----------- |
|      |        | phone              |         | portrait    |            | not tested |             |
|      |        | phone              |         | landscape   |            | not tested |             |
|      |        | tablet             |         | portrait    |            | not tested |             |
|      |        | tablet             |         | landscape   |            | not tested |             |
|      |        | touchscreen laptop |         | landscape   |            | not tested |             |
