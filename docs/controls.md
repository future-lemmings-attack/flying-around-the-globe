# Controls

At every start the game decides whether the player uses a joystick or the keyboard:
phones and tablets get the joystick, laptops and desktops the keyboard.

The decision selects the guide before the flight and whether the [joystick](#the-joystick)
and the [action buttons](#the-action-buttons) are shown. The keyboard works with both
results; the keys are listed in [Aircraft](aircraft.md#controls).

## Files

| File                              | Role                                                  |
| --------------------------------- | ----------------------------------------------------- |
| `src/controls/deviceDetection.ts` | Reads the signals of the browser and decides          |
| `src/main.ts`                     | Calls it once in `start()`, before the quality screen |
| `src/controls/virtualJoystick.ts` | The joystick of the `joystick` scheme                 |
| `src/controls/actionButtons.ts`   | The three action buttons of the `joystick` scheme     |
| `src/qualityScreen.ts`            | Shows the guide of the detected controls              |
| `index.html`, `src/style.css`     | The guides, the joystick, the buttons and their icons |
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
  at every start. "Change quality" and then "Restart with the quality screen" bring
  the guide back.
- There is no control selector on purpose, and the guide cannot get the focus.
- If a key in `src/input.ts` or `src/main.ts` changes, update the keyboard guide too.
- The touch guide shows the drawings of the three buttons. They are the same SVG symbols
  as on the buttons, so a changed drawing changes both.

## The joystick

In the `joystick` scheme a half transparent circle appears in the bottom left corner with
the first frame. `start()` passes it the same `Controls` object that `createInput()`
returns, so the flight does not know whether a key or a finger set a field. If both are
used at once, the last event wins. `joystickControls()` turns a finger position into
controls, and `createJoystick()` follows the finger (KAN-43).

| Function                                  | Input and result                                                                |
| ----------------------------------------- | ------------------------------------------------------------------------------- |
| `joystickControls(x, y, radius)`          | Offset from the middle in CSS pixels (y downwards) and radius; a new `Controls` |
| `createJoystick(element, knob, controls)` | The circle, its knob and the shared `Controls`; shows the joystick and listens  |

**Directions.** Up to 25% of the radius is the dead zone: no control is active. Outside it
only the direction matters, not the distance. There are eight sectors of 45°: up is W,
right is D, down is S, left is A, and a diagonal sets two of them.

**Pointer.** The first pointer that goes down on the circle owns the joystick. It is
captured, so it keeps steering outside the circle, while the knob stops at the edge. Other
pointers are ignored, also after the first one is lifted: they have to be put down again.
The middle of the circle is read on every event, so rotating the screen during a drag works.

**Reset.** One function clears the four fields, centres the knob and forgets the pointer.
It runs on `pointerup`, `pointercancel` and `lostpointercapture` of the owning pointer, on
`visibilitychange` to a hidden page, and on `blur` of the window. Without an owning pointer
it does nothing, so it never releases keys that are held on a keyboard.

The listeners are never removed, because the game lives as long as the page. The circle
needs `touch-action: none`; without it the browser would scroll or zoom and cancel the drag.

## The action buttons

In the `joystick` scheme three round buttons appear in the bottom right corner with the
first frame, and the compass moves above them. From the top they do what `KeyF` (upside
down), `KeyE` (aerobatics) and `KeyG` (smoke) do. `start()` keeps these actions in one
object and passes it both to `createInput()` and to `createActionButtons()`, so the keys
and the buttons cannot differ (KAN-44).

`createActionButtons(container, actions)` shows the container and listens on every child
with a `data-key` attribute, whose value is the key code of the action. A key code without
an action throws at startup. A new button needs a `data-key` element in `index.html`, the
action in `actions`, and a new height for the compass in `src/style.css`.

- **A button acts on `pointerdown`**, once per finger. It does not use `click`: the browser
  may not send it while another finger is on the joystick.
- **Each button follows its own pointer.** Until that pointer is gone, other fingers on the
  same button do nothing. The buttons never change the `Controls` fields.
- **Release.** `pointerup`, `pointercancel` and `lostpointercapture` of the own pointer,
  a hidden page and `blur` release a button. A release never runs the action.

The buttons do not show whether the smoke or the upside down flight is on.

## The low landscape layout

The bars of the browser can leave less than 320 pixels of height on a phone held sideways.
The buttons cannot be smaller than 48 pixels, so there the other elements make room for
the column of the compass and the buttons (KAN-45):

| Element                       | Place in the low landscape layout                             |
| ----------------------------- | ------------------------------------------------------------- |
| Compass, buttons, joystick    | Unchanged                                                     |
| "Change quality"              | Top left, beside "Destination"                                |
| Speedometer                   | Bottom, beside the joystick                                   |
| Destination arrow and arrival | Top right, beside the column, not further left than the plane |
| Destination panel             | Same place, but the whole panel scrolls, not only its list    |

- It is only CSS: the last `@media` block of `src/style.css`, for windows at least 560
  pixels wide and lower than 320. Rotating or resizing needs no reload.
- Every rule also needs visible action buttons (`:has()`). The keyboard scheme never gets
  the layout, and "Change quality" does not move during the loading.
- The smallest supported size is 568×232. The browser tests measure every pair of elements.
- "Change quality" has a fixed distance from the left edge, because CSS cannot follow the
  width of "Destination". After changing one of the two labels, check the tests again.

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
`e2e/device-detection.e2e.ts` the running game with emulated devices.
`tests/virtualJoystick.test.ts` checks the directions and the pointer rules of the joystick,
`tests/actionButtons.test.ts` the pointer rules of the buttons, and
`e2e/mobile-controls.e2e.ts` the running game with real multi-touch events, see
[Browser tests](browser-tests.md#multi-touch).

Emulation cannot show how a finger feels, so after changing the joystick or the
buttons check a real iPhone and a real Android phone:

1. Drag diagonally with one finger while a second finger touches the screen and leaves.
2. Switch to another application during a drag and come back: the plane flies straight.
3. Drag and tap on the joystick: the page does not scroll, zoom or select anything.
4. Turn with the left thumb and tap the three buttons with the right one: each acts once,
   the turn goes on, and the drawings are easy to understand.
5. Tap a button twice quickly: the page does not zoom.
6. Rotate the phone while one finger steers and another one holds a button. After lifting
   both, the plane flies straight and no button looks pressed.
7. Hold the phone sideways with the bars of the browser visible: nothing covers the plane,
   the speed or the compass.

Emulation cannot prove what a browser reports on real hardware, so after changing a rule also check a
real touchscreen laptop, in Chrome and in Firefox:

1. Run `npm run dev -- --mode smoke` and open the game.
2. Touch the screen, make the window narrow, and later start the flight by touch.
3. Before the start only the keyboard guide may be visible.
4. After it, enter `__flightSmoke().controlScheme` in the console. It must be `"keyboard"`.
5. Reload the page and repeat it with another graphics quality.

If the result is wrong, note the values of `navigator.userAgent`, `navigator.platform`,
`navigator.maxTouchPoints` and the four media queries, and add them as a test case.
