# Controls

At every start the game decides whether the player uses a joystick or the keyboard:
phones and tablets get the joystick, laptops and desktops the keyboard.

**The decision has no visible effect yet.** The joystick does not exist, and the keyboard
works with both results. The keys are listed in [Aircraft](aircraft.md#controls).

## Files

| File                              | Role                                                  |
| --------------------------------- | ----------------------------------------------------- |
| `src/controls/deviceDetection.ts` | Reads the signals of the browser and decides          |
| `src/main.ts`                     | Calls it once in `start()`, before the quality screen |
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
2. Touch the screen, make the window narrow, and start the flight by touch.
3. Enter `__flightSmoke().controlScheme` in the console. It must be `"keyboard"`.
4. Reload the page and repeat it with another graphics quality.

If the result is wrong, note the values of `navigator.userAgent`, `navigator.platform`,
`navigator.maxTouchPoints` and the four media queries, and add them as a test case.
