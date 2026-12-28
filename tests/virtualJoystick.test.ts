// Tests of the direction rules in src/controls/virtualJoystick.ts, and of the text about
// the joystick in the page and in the documentation.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test, vi } from "vitest";
import { NO_CONTROLS, type Controls } from "../src/flight.ts";

/** Imported on demand, so that every test fails on its own while it is missing. */
const joystick = () => import("../src/controls/virtualJoystick.ts");
const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const RADIUS = 60;
/**
 * The controls of a drag.
 * Input: the direction in degrees, 0 is right and 90 is up, and the distance from the
 * middle as a part of the radius.
 */
async function drag(degrees: number, distance = 0.8): Promise<Controls> {
  const { joystickControls } = await joystick();
  const angle = (degrees * Math.PI) / 180;
  const length = distance * RADIUS;
  // The vertical axis of the screen points down.
  return joystickControls(
    Math.cos(angle) * length,
    -Math.sin(angle) * length,
    RADIUS,
  );
}
const only = (...names: (keyof Controls)[]): Controls => ({
  ...NO_CONTROLS,
  ...Object.fromEntries(names.map((name) => [name, true])),
});

test.each([
  ["left", 180, only("left")],
  ["right", 0, only("right")],
  ["up", 90, only("accelerate")],
  ["down", 270, only("brake")],
])("AC2: dragging %s sets one control", async (_name, degrees, expected) => {
  assert.deepEqual(await drag(degrees), expected);
});

test.each([
  ["up and left", 135, only("accelerate", "left")],
  ["up and right", 45, only("accelerate", "right")],
  ["down and left", 225, only("brake", "left")],
  ["down and right", 315, only("brake", "right")],
])("AC3: dragging %s sets two controls", async (_name, degrees, expected) => {
  assert.deepEqual(await drag(degrees), expected);
});

test("AC3: only a clearly slanted drag changes the speed too", async () => {
  assert.deepEqual(await drag(20), only("right"));
  assert.deepEqual(await drag(-20), only("right"));
  assert.deepEqual(await drag(160), only("left"));
  assert.deepEqual(await drag(25), only("accelerate", "right"));
  assert.deepEqual(await drag(-25), only("brake", "right"));
  assert.deepEqual(await drag(155), only("accelerate", "left"));
  // The same rule beside the vertical directions.
  assert.deepEqual(await drag(70), only("accelerate"));
  assert.deepEqual(await drag(65), only("accelerate", "right"));
});

test("AC4: the dead zone is a quarter of the radius", async () => {
  const { joystickControls } = await joystick();
  assert.deepEqual(joystickControls(0, 0, RADIUS), only());
  assert.deepEqual(joystickControls(-RADIUS / 4, 0, RADIUS), only());
  for (let degrees = 0; degrees < 360; degrees += 15) {
    assert.deepEqual(await drag(degrees, 0.24), only());
    assert.notDeepEqual(await drag(degrees, 0.26), only());
  }
});

test("AC11: the guide and the documents describe the joystick", () => {
  const page = read("index.html");
  assert.ok(page.includes("The right buttons are coming soon."));
  assert.ok(!page.includes("Touch controls are coming soon."));

  const controls = read("docs/controls.md");
  for (const topic of [
    ...["src/controls/virtualJoystick.ts", "joystickControls()"],
    ...["createJoystick()", "dead zone", "pointercancel"],
    ...["lostpointercapture", "visibilitychange", "blur", "KAN-44"],
  ])
    assert.ok(controls.includes(topic), `docs/controls.md: ${topic}`);
  assert.ok(!/joystick does not\s+exist yet/.test(controls));
  for (const [path, topic] of [
    ["docs/architecture.md", "src/controls/virtualJoystick.ts"],
    ["docs/COVERAGE.md", "src/controls/virtualJoystick.ts"],
    ["docs/browser-tests.md", "e2e/mobile-controls.e2e.ts"],
  ])
    assert.ok(read(path).includes(topic), `${path}: ${topic}`);
});

// --- Pointer handling of createJoystick(), with replaced elements ---

afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * A joystick on fake elements, because the tests run without a browser.
 * Input: whether the browser refuses the first pointer capture.
 * Returns the parts and the helpers that send events. The circle is 120 pixels wide, its
 * middle is at (60, 60) until `area` changes.
 */
async function connect({ failCapture = false } = {}) {
  const { createJoystick } = await joystick();
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  const area = { left: 0, top: 0, width: 120, height: 120 };
  const captured: number[] = [];
  let refuse = failCapture;
  const element = Object.assign(new EventTarget(), {
    hidden: true,
    getBoundingClientRect: () => area,
    setPointerCapture: (id: number) => {
      if (refuse) {
        refuse = false;
        throw new Error("InvalidStateError");
      }
      captured.push(id);
    },
  });
  const knob = { offsetWidth: 50, style: { transform: "" } };
  const controls: Controls = { ...NO_CONTROLS };
  createJoystick(
    element as unknown as HTMLElement,
    knob as unknown as HTMLElement,
    controls,
  );
  const send = (type: string, pointerId: number, x = 60, y = 60) =>
    element.dispatchEvent(
      Object.assign(new Event(type), { pointerId, clientX: x, clientY: y }),
    );
  return { element, knob, controls, captured, area, window, document, send };
}

test("the joystick captures its pointer", async () => {
  const { element, controls, captured, send } = await connect();
  assert.equal(element.hidden, false);
  send("pointerdown", 7, 10, 60);
  assert.deepEqual(captured, [7]);
  assert.deepEqual(controls, only("left"));
});

test("only its own pointer steers and releases", async () => {
  const { controls, captured, send } = await connect();
  send("pointerdown", 7, 10, 60);
  for (const type of ["pointerdown", "pointermove", "pointerup"])
    send(type, 8, 110, 60);
  assert.deepEqual(captured, [7]);
  assert.deepEqual(controls, only("left"));
  send("pointerup", 7);
  assert.deepEqual(controls, only());
});

test("every interruption resets the joystick", async () => {
  for (const reason of [
    ...["pointerup", "pointercancel", "lostpointercapture"],
    ...["visibilitychange", "blur"],
  ]) {
    const { knob, controls, window, document, send } = await connect();
    send("pointerdown", 7, 20, 20);
    assert.deepEqual(controls, only("accelerate", "left"), reason);
    assert.notEqual(knob.style.transform, "", reason);
    if (reason === "blur") window.dispatchEvent(new Event(reason));
    else if (reason === "visibilitychange") {
      document.hidden = true;
      document.dispatchEvent(new Event(reason));
    } else send(reason, 7);
    assert.deepEqual(controls, only(), reason);
    assert.equal(knob.style.transform, "", reason);
    send("pointermove", 7, 110, 60);
    assert.deepEqual(controls, only(), reason);
  }
});

test("a visible page does not reset it", async () => {
  const { controls, document, send } = await connect();
  send("pointerdown", 7, 10, 60);
  document.dispatchEvent(new Event("visibilitychange"));
  assert.deepEqual(controls, only("left"));
});

test("without a pointer the keys stay", async () => {
  const { controls, window, document, send } = await connect();
  controls.left = true;
  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new Event("blur"));
  send("pointerup", 9);
  assert.deepEqual(controls, only("left"));
});

test("a failed capture does not steer", async () => {
  const { controls, send } = await connect({ failCapture: true });
  send("pointerdown", 7, 10, 60);
  send("pointermove", 7, 10, 60);
  assert.deepEqual(controls, only());
  send("pointerdown", 8, 110, 60);
  assert.deepEqual(controls, only("right"));
});

test("the middle is read again after a resize", async () => {
  const { controls, area, send } = await connect();
  send("pointerdown", 7, 110, 60);
  assert.deepEqual(controls, only("right"));
  area.left = 100;
  send("pointermove", 7, 110, 60);
  assert.deepEqual(controls, only("left"));
});
