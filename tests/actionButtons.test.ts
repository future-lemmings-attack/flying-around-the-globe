// Tests of the touch handling in src/controls/actionButtons.ts, with replaced elements,
// and of the text about the buttons in the page and in the documentation.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test, vi } from "vitest";

/** Imported on demand, so that every test fails on its own while it is missing. */
const buttons = () => import("../src/controls/actionButtons.ts");
const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const KEYS = ["KeyF", "KeyE", "KeyG"] as const;
type Key = (typeof KEYS)[number];

afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * The three buttons on fake elements, because the tests run without a browser.
 * Input: whether the browser refuses to capture the pointers.
 * Returns the number of calls of each action, the captured pointers, and the helpers that
 * send events and tell which buttons look pressed.
 */
async function connect({ failCapture = false } = {}) {
  const { createActionButtons } = await buttons();
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  const captured: [Key, number][] = [];
  const elements = KEYS.map((key) => {
    const classes = new Set<string>();
    return Object.assign(new EventTarget(), {
      dataset: { key },
      classes,
      classList: {
        add: (name: string) => classes.add(name),
        remove: (name: string) => classes.delete(name),
        toggle: (name: string, on: boolean) =>
          on ? classes.add(name) : classes.delete(name),
      },
      setPointerCapture: (id: number) => {
        if (failCapture) throw new Error("InvalidStateError");
        captured.push([key, id]);
      },
    });
  });
  const container = { hidden: true, querySelectorAll: () => elements };
  const calls = { KeyF: 0, KeyE: 0, KeyG: 0 };
  createActionButtons(container as unknown as HTMLElement, {
    KeyF: () => calls.KeyF++,
    KeyE: () => calls.KeyE++,
    KeyG: () => calls.KeyG++,
  });
  const send = (key: Key, type: string, pointerId: number) =>
    elements[KEYS.indexOf(key)].dispatchEvent(
      Object.assign(new Event(type), { pointerId }),
    );
  /** Interrupts the touch of pointer 7 in the given way. */
  const interrupt = (key: Key, reason: string) => {
    if (reason === "blur") window.dispatchEvent(new Event(reason));
    else if (reason === "visibilitychange") {
      document.hidden = true;
      document.dispatchEvent(new Event(reason));
      document.hidden = false;
      document.dispatchEvent(new Event(reason));
    } else send(key, reason, 7);
  };
  const pressed = () =>
    KEYS.filter((_, index) => elements[index].classes.has("pressed"));
  return { container, calls, captured, send, interrupt, pressed };
}

test.each(KEYS)("AC2: touching %s runs its action once", async (key) => {
  const { container, calls, captured, send, pressed } = await connect();
  assert.equal(container.hidden, false);
  const once = { KeyF: 0, KeyE: 0, KeyG: 0, [key]: 1 };
  send(key, "pointerdown", 7);
  assert.deepEqual(calls, once);
  assert.deepEqual(captured, [[key, 7]]);
  assert.deepEqual(pressed(), [key]);
  // A long touch that also moves.
  for (let i = 0; i < 50; i++) send(key, "pointermove", 7);
  assert.deepEqual(calls, once);
  // The browser sends all of these after a touch.
  for (const type of ["pointerup", "lostpointercapture", "click"])
    send(key, type, 7);
  assert.deepEqual(calls, once);
  assert.deepEqual(pressed(), []);
});

test("AC3: every button follows its own pointer", async () => {
  const { calls, send, pressed } = await connect();
  send("KeyF", "pointerdown", 7);
  send("KeyG", "pointerdown", 8);
  assert.deepEqual(calls, { KeyF: 1, KeyE: 0, KeyG: 1 });
  assert.deepEqual(pressed(), ["KeyF", "KeyG"]);
  // A second finger on a pressed button.
  send("KeyF", "pointerdown", 9);
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
    send("KeyF", type, 9);
  assert.deepEqual(calls, { KeyF: 1, KeyE: 0, KeyG: 1 });
  assert.deepEqual(pressed(), ["KeyF", "KeyG"]);
  send("KeyF", "pointerup", 7);
  assert.deepEqual(pressed(), ["KeyG"]);
  send("KeyG", "pointerup", 8);
  assert.deepEqual(pressed(), []);
});

test.each([
  ...["pointerup", "pointercancel", "lostpointercapture"],
  ...["visibilitychange", "blur"],
])("AC4: %s releases the button without an action", async (reason) => {
  for (const key of KEYS) {
    const { calls, send, interrupt, pressed } = await connect();
    send(key, "pointerdown", 7);
    interrupt(key, reason);
    assert.deepEqual(pressed(), []);
    for (const type of ["pointermove", "pointerup", "lostpointercapture"])
      send(key, type, 7);
    assert.equal(calls[key], 1);
    send(key, "pointerdown", 8);
    assert.equal(calls[key], 2);
    assert.deepEqual(pressed(), [key]);
  }
});

test("AC4: a failed capture leaves no pressed button", async () => {
  const { calls, send, pressed } = await connect({ failCapture: true });
  send("KeyG", "pointerdown", 7);
  assert.equal(calls.KeyG, 1);
  assert.deepEqual(pressed(), []);
  send("KeyG", "pointerdown", 8);
  assert.equal(calls.KeyG, 2);
});

test("AC9: the page and the documents describe the finished buttons", () => {
  assert.doesNotMatch(read("index.html"), /coming soon/i);
  const controls = read("docs/controls.md");
  for (const topic of [
    ...["src/controls/actionButtons.ts", "createActionButtons()"],
    ...["data-key", "pointerdown", "KeyF", "KeyE", "KeyG"],
  ])
    assert.ok(controls.includes(topic), `docs/controls.md: ${topic}`);
  assert.doesNotMatch(controls, /coming soon|do not exist yet/i);
  for (const [path, topic] of [
    ["docs/architecture.md", "src/controls/actionButtons.ts"],
    ["docs/COVERAGE.md", "src/controls/actionButtons.ts"],
    ["docs/browser-tests.md", "buttons"],
    ["docs/compass.md", "above the buttons"],
  ])
    assert.ok(read(path).includes(topic), `${path}: ${topic}`);
});

test("a visible page does not release a button", async () => {
  const { send, pressed } = await connect();
  send("KeyE", "pointerdown", 7);
  document.dispatchEvent(new Event("visibilitychange"));
  assert.deepEqual(pressed(), ["KeyE"]);
});

test("a button without an action is reported", async () => {
  const { createActionButtons } = await buttons();
  const container = {
    hidden: true,
    querySelectorAll: () => [{ dataset: { key: "KeyX" } }],
  };
  assert.throws(
    () => createActionButtons(container as unknown as HTMLElement, {}),
    /KeyX/,
  );
});

test("KAN-45 AC9: the documents describe the low landscape layout", () => {
  for (const path of ["docs/controls.md", "docs/compass.md"]) {
    const text = read(path);
    for (const topic of ["low landscape", "320", "568×232"])
      assert.ok(text.includes(topic), `${path}: ${topic}`);
  }
});
