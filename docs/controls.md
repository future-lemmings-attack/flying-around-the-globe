# Controls

At every start the game decides whether the player uses a joystick or the keyboard:
phones and tablets get the joystick, laptops and desktops the keyboard.

**For now the decision only selects the guide before the flight.** The joystick does not
exist yet, and the keyboard works with both results. The keys are listed in [Aircraft](aircraft.md#controls).

## Files

| File                              | Role                                                  |
| --------------------------------- | ----------------------------------------------------- |
| `src/controls/deviceDetection.ts` | Reads the signals of the browser and decides          |
| `src/main.ts`                     | Calls it once in `start()`, before the quality screen |
| `src/qualityScreen.ts`            | Shows the guide of the detected controls              |
| `index.html`                      | The text of the two guides                            |
| `src/input.ts`                    | The keyboard; it does not depend on the decision      |

| Function                       | Result                                                      |
| ------------------------------ | ----------------------------------------------------------- |
| `readInputSignals()`           | The current signals of the browser                          |
| `detectControlScheme(signals)` | `"joystick"` or `"keyboard"`; a pure function, easy to test |

## The decision

The first matching row decides:

| Order | Signals                                                                                                                      | Result   |
| ----- | ---------------------------------------------------------------------------------------------------------------------------- | -------- |
| 1     | `(pointer: fine)` and `(hover: hover)` together                                                                              | keyboard |
| 2     | `navigator.maxTouchPoints` is 0                                                                                              | keyboard |
| 3     | `navigator.userAgent` names an iPhone, iPad, iPod or Android                                                                 | joystick |
| 4     | `navigator.platform` is a Mac with more than one touch point                                                                 | joystick |
| 5     | the platform is Linux but not ChromeOS, with `(pointer: coarse)`, without `(hover: hover)` and without `(any-pointer: fine)` | joystick |
| 6     | everything else, including Windows and ChromeOS                                                                              | keyboard |

No single signal is reliable, which explains the unusual rows:

- **Row 4:** an iPad introduces itself as a Mac, but only the iPad
  [has touch points](https://developer.apple.com/forums/thread/119186).
- **Row 5:** Chrome on large Android tablets
  [asks for desktop pages](https://developer.chrome.com/blog/desktop-mode) and then
  reports plain Linux.
- **Row 6:** Firefox reports some Windows laptops
  [as if they had only a touchscreen](https://bugzilla.mozilla.org/show_bug.cgi?id=1747942),
  so touch signals are not enough on Windows.

## The guide before the flight

The quality screen shows how to control the plane. Both guides are in `index.html`, as
hidden sections with the attribute `data-scheme="keyboard"` or `data-scheme="joystick"`.
`chooseResolution()` shows the one that belongs to the detected scheme, already during the
measurement. The other one stays hidden from screen readers too.

- A saved graphics mode skips the screen, and the guide with it. The detection still runs
  at every start. The "Change quality" button brings the guide back.
- There is no control selector on purpose, and the guide cannot get the focus.
- If a key in `src/input.ts` or `src/main.ts` changes, update the keyboard guide too.
- The touch guide ends with a note that touch controls are coming soon.
  **Delete the note when the joystick and the buttons work (KAN-43, KAN-44)**, together
  with its check in `e2e/device-detection.e2e.ts`.

## How long it is valid

`start()` keeps the result in a constant. Resizing the window, touching the screen or
connecting a mouse does not change it. It is not stored either: a reload decides again.
The graphics quality has no influence on it.

In smoke mode `window.__flightSmoke().controlScheme` shows the result.

## Known limits

- A Windows or ChromeOS tablet without a keyboard gets the keyboard, because its signals
  can be the same as those of a laptop.
- A tablet with a mouse or a touchpad gets the keyboard if the browser reports a precise
  pointer that can hover.

## Testing

`tests/deviceDetection.test.ts` checks the rules with the signals of real browsers, and
`e2e/device-detection.e2e.ts` the running game with emulated devices. Emulation cannot
prove what a browser reports on real hardware, so after changing a rule also check a
real touchscreen laptop, in Chrome and in Firefox:

1. Run `npm run dev -- --mode smoke` and open the game.
2. Touch the screen, make the window narrow, and later start the flight by touch.
3. Before the start only the keyboard guide may be visible.
4. After it, enter `__flightSmoke().controlScheme` in the console. It must be `"keyboard"`.
5. Reload the page and repeat it with another graphics quality.

If the result is wrong, note the values of `navigator.userAgent`, `navigator.platform`,
`navigator.maxTouchPoints` and the four media queries, and add them as a test case.
