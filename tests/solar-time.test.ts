// The time of the day (KAN-54): the constant day, the speed of the cycle, the time in the
// background and the border of the cycle. A test clock replaces the browser. The panel is
// tested by e2e/day-night.e2e.ts. See docs/day-night.md.
import assert from "node:assert/strict";
import { Color, MathUtils, Scene, Vector3 } from "three";
import { test } from "vitest";
import {
  createDayNight,
  createSolarTime,
  sunDirection,
  sunlight,
} from "../src/earth/dayNight.ts";
import { createFlight, NO_CONTROLS } from "../src/flight.ts";
import { createFrameClock } from "../src/frameClock.ts";
import { createManeuvers, stepFlight } from "../src/maneuvers.ts";

/** The time of a frame in seconds, the longest that the game uses. */
const FRAME = 0.05;
/** The seconds of a whole day at speed 1. */
const DAY = 600;
/** The fastest turn of the Sun after a change of the mode, in radians per second. */
const TURN = Math.PI / 3;
const START = sunDirection(-30, 26);
const near = (a: number, b: number, limit = 1e-6) =>
  assert.ok(Math.abs(a - b) <= limit, `${a} and ${b}`);

/** Creates the Sun of the game at the start of the flight. */
function createSun() {
  const direction = sunDirection(-15, 60);
  const time = createSolarTime(direction);
  time.start(START);
  /** Passes the given seconds in frames. Returns the largest turn of one frame. */
  const pass = (seconds: number, position = START) => {
    let largest = 0;
    for (let i = 0; i < Math.round(seconds / FRAME); i++) {
      const before = direction.clone();
      time.advance(FRAME, position);
      largest = Math.max(largest, before.angleTo(direction));
    }
    return largest;
  };
  return { direction, time, pass };
}

test("KAN-54 AC1: the constant day stays bright on a flight around the Earth", () => {
  const { direction, time } = createSun();
  assert.equal(time.mode, "day");
  const day = createDayNight(new Scene());
  // Over both poles, back to the start and further.
  const flight = createFlight(START.clone(), new Vector3(0, 1, 0));
  const maneuvers = createManeuvers();
  const color = new Color();
  let travelled = 0;
  while (travelled < 2.2 * Math.PI) {
    // The ground 42 degrees away is the farthest in the picture.
    const farthest =
      flight.position.angleTo(direction) + MathUtils.degToRad(42);
    assert.deepEqual(
      sunlight(Math.cos(farthest), color).toArray(),
      [1, 1, 1],
      `after ${travelled}`,
    );
    const { lat, lon } = placeOf(direction);
    day.setSun(lat, lon);
    day.update(flight.position);
    assert.deepEqual(day.light.toArray(), [1, 1, 1]);
    near(direction.length(), 1);
    const before = flight.position.clone();
    stepFlight(flight, maneuvers, NO_CONTROLS, FRAME);
    travelled += before.angleTo(flight.position);
    time.advance(FRAME, flight.position);
  }
});

test("KAN-54 AC2: the Sun moves ten times as far at ten times the speed", () => {
  const measure = (speed: number) => {
    const { direction, time, pass } = createSun();
    time.setMode("cycle");
    // The Sun reaches the path of the cycle first.
    pass(3);
    time.setSpeed(speed);
    const phase = time.phase;
    const before = direction.clone();
    pass(10);
    return {
      phase: MathUtils.euclideanModulo(time.phase - phase, 1),
      angle: before.angleTo(direction),
    };
  };
  const [slow, fast] = [measure(1), measure(10)];
  near(slow.phase, 10 / DAY);
  near(fast.phase, 10 * slow.phase);
  assert.ok(fast.angle > 5 * slow.angle, `${fast.angle}, ${slow.angle}`);
});

test("KAN-54 AC3: ten minutes in the background do not move the Sun", () => {
  const { direction, time } = createSun();
  const clock = createFrameClock();
  time.setMode("cycle");
  let now = 1000;
  const frame = (milliseconds: number) => {
    now += milliseconds;
    time.advance(clock.next(now), START);
  };
  for (let i = 0; i < 200; i++) frame(16);
  const phase = time.phase;
  const before = direction.clone();
  clock.reset();
  frame(600_000);
  assert.equal(time.phase, phase);
  assert.deepEqual(direction, before);
  // Then it goes on from there.
  frame(16);
  near(time.phase - phase, (0.016 * time.speed) / DAY, 1e-9);
});

test("KAN-54 AC4: the end of a whole day is not a jump", () => {
  const { direction, time, pass } = createSun();
  time.setMode("cycle");
  time.setSpeed(10);
  pass(3);
  const step = (FRAME * 10) / DAY;
  let borders = 0;
  // Two whole days of one minute.
  for (let i = 0; i < 2 * (DAY / 10 / FRAME); i++) {
    const phase = time.phase;
    const before = direction.clone();
    const light = sunlight(START.dot(direction), new Color()).toArray();
    time.advance(FRAME, START);
    assert.ok(time.phase >= 0 && time.phase < 1);
    near(MathUtils.euclideanModulo(time.phase - phase, 1), step, 1e-9);
    assert.ok(before.angleTo(direction) <= step * 2 * Math.PI + 1e-6);
    sunlight(START.dot(direction), new Color())
      .toArray()
      .forEach((value, channel) =>
        assert.ok(Math.abs(value - light[channel]) < 0.03, `flash at ${i}`),
      );
    if (time.phase < phase) {
      borders++;
      // The rest of the step is kept.
      near(time.phase, phase + step - 1, 1e-9);
    }
  }
  assert.equal(borders, 2);
});

test("KAN-54 AC5: a change of the mode or of the speed is gradual", () => {
  const { direction, time, pass } = createSun();
  const limit = TURN * FRAME + 1e-6;
  time.setMode("cycle");
  assert.ok(pass(3) <= limit);
  time.setSpeed(10);
  // Until midnight at the plane.
  let frames = 0;
  while (START.dot(direction) > -0.7) {
    assert.ok(++frames < 2000, "the night never comes");
    pass(FRAME);
  }
  const phase = time.phase;
  time.setSpeed(1);
  assert.equal(time.phase, phase);

  time.setMode("day");
  assert.ok(pass(3) <= limit);
  const light = sunlight(START.dot(direction), new Color()).toArray();
  assert.deepEqual(light, [1, 1, 1]);
  // The Sun on the exact opposite side has no shortest way.
  direction.copy(START).negate();
  assert.ok(pass(3) <= limit);
  assert.ok(START.angleTo(direction) < MathUtils.degToRad(25.01));
});

/** Returns the place in degrees where the Sun is overhead. */
function placeOf({ x, y, z }: Vector3) {
  return {
    lat: MathUtils.radToDeg(Math.asin(MathUtils.clamp(y, -1, 1))),
    lon: MathUtils.radToDeg(Math.atan2(-z, x)),
  };
}

test("the speed must be between 1 and 10", () => {
  const { time } = createSun();
  for (const speed of [0, 11, Number.NaN, Infinity])
    assert.throws(() => time.setSpeed(speed), /between 1 and 10/);
  assert.equal(time.speed, 5);
});

test("a long step keeps a valid phase", () => {
  const { time } = createSun();
  time.setMode("cycle");
  time.setSpeed(10);
  const phase = time.phase;
  time.advance(1000, START);
  near(time.phase, (phase + (1000 * 10) / DAY) % 1, 1e-9);
});

test("nothing changes without time", () => {
  const { direction, time } = createSun();
  for (const mode of ["day", "cycle"] as const) {
    time.setMode(mode);
    const phase = time.phase;
    const before = direction.clone();
    // A place where the Sun of the constant day would have to move.
    time.advance(0, START.clone().negate());
    assert.equal(time.phase, phase);
    assert.deepEqual(direction, before);
  }
});

test("the cycle starts from the present Sun", () => {
  const { direction, time } = createSun();
  const before = placeOf(direction).lon;
  time.setMode("cycle");
  time.advance(FRAME, START);
  assert.ok(Math.abs(placeOf(direction).lon - before) <= 3);
  const phase = time.phase;
  time.setMode("cycle");
  assert.equal(time.phase, phase);
});

test("a held Sun waits for the next choice", () => {
  const { direction, time } = createSun();
  const away = START.clone().negate();
  const before = direction.clone();
  time.hold();
  time.advance(FRAME, away);
  assert.deepEqual(direction, before);
  time.setMode("day");
  time.advance(FRAME, away);
  assert.ok(before.angleTo(direction) > 0);
});

test("a frame is at most 0.05 seconds", () => {
  const clock = createFrameClock();
  assert.equal(clock.next(1000), 0);
  near(clock.next(1016), 0.016);
  assert.equal(clock.next(2016), 0.05);
  clock.reset();
  assert.equal(clock.next(3000), 0);
});
