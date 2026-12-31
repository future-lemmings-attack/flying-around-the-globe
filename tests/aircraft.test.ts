import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { InstancedMesh, Mesh, Scene, Vector3 } from "three";
import {
  CRUISE_SPEED,
  MAX_SPEED,
  MIN_SPEED,
  advanceFlight,
  createFlight,
  turnRate,
  updateBank,
  updateSpeed,
} from "../src/flight.ts";
import type { Controls } from "../src/flight.ts";
import { createInput } from "../src/input.ts";
import { createManeuvers, stepFlight } from "../src/maneuvers.ts";
import { createPlane } from "../src/plane.ts";
import { MAX_PUFFS, PUFF_LIFETIME, createSmoke } from "../src/smoke.ts";
import { createSpeedometer, toKmh } from "../src/speed.ts";
import { createTrails } from "../src/trail.ts";

const FRAME = 1 / 60;
const keys = (pressed: Partial<Controls> = {}): Controls => ({
  accelerate: false,
  brake: false,
  left: false,
  right: false,
  ...pressed,
});
const newFlight = () =>
  createFlight(new Vector3(1, 0, 0), new Vector3(0, 1, 0));
const close = (actual: number, expected: number, epsilon = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`);
/** `seconds` ideig hívja a lépést, `fps` képkockával másodpercenként. */
const run = (
  seconds: number,
  step: (delta: number) => void,
  fps: number = 60,
) => {
  for (let i = 0; i < Math.round(seconds * fps); i++) step(1 / fps);
};

// --- Sebesség és irányítás ---

test("AC1: három sebességszint, a leggyorsabb is lassabb a korábbi felénél", () => {
  assert.ok(MIN_SPEED > 0 && MIN_SPEED < CRUISE_SPEED);
  assert.ok(CRUISE_SPEED < MAX_SPEED);
  // A korábbi alapsebesség 0,12, a maximum 0,36 rad/s volt.
  assert.ok(CRUISE_SPEED < 0.12);
  assert.ok(MAX_SPEED < 0.36 / 2);
  assert.equal(newFlight().speed, CRUISE_SPEED);
});

/** A sebesség alakulása `seconds` ideig nyomva tartott gombokkal. */
const speeds = (from: number, pressed: Controls, seconds = 8) => {
  const flight = newFlight();
  flight.speed = from;
  const values = [from];
  run(seconds, (delta) => {
    updateSpeed(flight, pressed, delta);
    values.push(flight.speed);
  });
  return values;
};
/** Monoton, ugrásmentes, egyre lassuló közelítés a célhoz. */
const expectSmooth = (values: number[], target: number) => {
  const direction = Math.sign(target - values[0]);
  let previous = Infinity;
  for (let i = 1; i < values.length; i++) {
    const step = (values[i] - values[i - 1]) * direction;
    assert.ok(step >= 0 && step < 0.003);
    // Kivétel az utolsó lépés, amely a célra kerekít; ez alig látható.
    assert.ok(step <= previous + 1e-12 || step <= 1.1e-4);
    previous = step;
  }
  assert.equal(values.at(-1), target);
};

test("AC2: W nyomva tartására lágyan a legnagyobb sebességre ér", () => {
  expectSmooth(speeds(CRUISE_SPEED, keys({ accelerate: true })), MAX_SPEED);
});

test("AC3: S nyomva tartására lágyan a legkisebb sebességre lassít", () => {
  expectSmooth(speeds(CRUISE_SPEED, keys({ brake: true })), MIN_SPEED);
  expectSmooth(speeds(MAX_SPEED, keys({ brake: true })), MIN_SPEED);
});

test("AC4: elengedve és W+S mellett lágyan a közepes sebességre áll", () => {
  for (const pressed of [keys(), keys({ accelerate: true, brake: true })])
    for (const from of [MIN_SPEED, MAX_SPEED])
      expectSmooth(speeds(from, pressed), CRUISE_SPEED);
});

test("AC5: 30 és 120 FPS-sel azonos a sebesség, az átfordulás és a manőver", () => {
  const simulate = (fps: number) => {
    const flight = newFlight();
    const maneuvers = createManeuvers();
    run(1, (d) => updateSpeed(flight, keys({ accelerate: true }), d), fps);
    run(0.5, (d) => updateSpeed(flight, keys(), d), fps);
    maneuvers.toggleFlip();
    run(0.2, (d) => maneuvers.update(d), fps);
    maneuvers.start();
    run(0.7, (d) => maneuvers.update(d), fps);
    return [
      flight.speed,
      maneuvers.flip,
      maneuvers.pitch,
      maneuvers.lift,
      maneuvers.forward,
    ];
  };
  const slow = simulate(30);
  simulate(120).forEach((value, i) => close(value, slow[i]));
});

test("AC6: a fordulás lágyan indul, és nem függ a haladási sebességtől", () => {
  const turns = (speed: number, pressed: Controls) => {
    const flight = newFlight();
    flight.speed = speed;
    const values = [0];
    run(2, (delta) => {
      advanceFlight(flight, pressed, delta);
      values.push(flight.turn);
    });
    return values;
  };
  for (const pressed of [keys({ left: true }), keys({ right: true })]) {
    const slow = turns(MIN_SPEED, pressed);
    assert.deepEqual(turns(MAX_SPEED, pressed), slow);
    close(slow.at(-1)!, turnRate(pressed), 1e-3);
    for (let i = 1; i < slow.length; i++)
      assert.ok(Math.abs(slow[i] - slow[i - 1]) < 0.2);
  }
  // Elengedés után a fordulás lágyan megszűnik.
  const flight = newFlight();
  run(1, (delta) => advanceFlight(flight, keys({ left: true }), delta));
  const turning = flight.turn;
  advanceFlight(flight, keys(), FRAME);
  assert.ok(flight.turn < turning && flight.turn > turning * 0.8);
  run(3, (delta) => advanceFlight(flight, keys(), delta));
  assert.equal(flight.turn, 0);
});

test("AC7: gomb nélkül a gép egyenesen, főkörön halad", () => {
  assert.equal(turnRate(keys()), 0);
  const flight = newFlight();
  run(10, (delta) => advanceFlight(flight, keys(), delta));
  // A kezdeti sík: x–y, tehát a z-koordináta végig nulla.
  close(flight.position.z, 0);
  close(Math.atan2(flight.position.y, flight.position.x), CRUISE_SPEED * 10);
});

test("AC8: A/D alatt a gép a fordulás irányába dől, elengedve kisimul", () => {
  let bank = 0;
  run(1, (delta) => (bank = updateBank(bank, keys({ left: true }), delta)));
  assert.ok(bank > 0.2);
  run(2, (delta) => (bank = updateBank(bank, keys(), delta)));
  close(bank, 0, 1e-3);
  run(1, (delta) => (bank = updateBank(bank, keys({ right: true }), delta)));
  assert.ok(bank < -0.2);
});

// --- Hasra fordulás ---

test("a bedőlés gyorsítás és lassítás közben is 0,448 radiánhoz tart", () => {
  for (const pressed of [{}, { accelerate: true }, { brake: true }]) {
    let bank = 0;
    run(
      3,
      (delta) =>
        (bank = updateBank(bank, keys({ left: true, ...pressed }), delta)),
    );
    close(bank, 0.448, 1e-3);
  }
});

test("AC9: F fél másodperc alatt, folyamatosan fordít át és vissza", () => {
  const maneuvers = createManeuvers();
  for (const [from, to] of [
    [0, Math.PI],
    [Math.PI, 0],
  ]) {
    maneuvers.toggleFlip();
    run(0.4, (delta) => {
      const before = maneuvers.flip;
      maneuvers.update(delta);
      assert.ok(Math.abs(maneuvers.flip - before) < 0.25);
      assert.ok((maneuvers.flip - before) * (to - from) > 0);
    });
    assert.notEqual(maneuvers.flip, to);
    run(0.15, (delta) => maneuvers.update(delta));
    assert.equal(maneuvers.flip, to);
  }
});

test("AC10: átfordulás közbeni F ugrás nélkül vált irányt", () => {
  const maneuvers = createManeuvers();
  maneuvers.toggleFlip();
  run(0.25, (delta) => maneuvers.update(delta));
  const middle = maneuvers.flip;
  assert.ok(middle > 1 && middle < 2);
  maneuvers.toggleFlip();
  assert.equal(maneuvers.flip, middle);
  maneuvers.update(FRAME);
  assert.ok(maneuvers.flip < middle && middle - maneuvers.flip < 0.25);
  run(0.5, (delta) => maneuvers.update(delta));
  assert.equal(maneuvers.flip, 0);
});

test("AC11: átfordítva a pálya változatlan, a bedőlés független szög", () => {
  const normal = newFlight();
  const flipped = newFlight();
  const straight = createManeuvers();
  const inverted = createManeuvers();
  inverted.toggleFlip();
  for (const pressed of [keys({ left: true }), keys({ right: true }), keys()])
    run(0.6, (delta) => {
      stepFlight(normal, straight, pressed, delta);
      stepFlight(flipped, inverted, pressed, delta);
    });
  assert.equal(inverted.flip, Math.PI);
  assert.deepEqual(flipped, normal);

  const plane = createPlane();
  plane.update(straight, 0.3, 0);
  close(plane.model.rotation.z, -0.3);
  plane.update(inverted, 0.3, 0);
  close(plane.model.rotation.z, Math.PI - 0.3);
});

// --- Manőverek ---

test("AC12: hurok, orsó, majd ismét hurok következik", () => {
  const maneuvers = createManeuvers();
  for (const expected of ["loop", "roll", "loop"]) {
    assert.equal(maneuvers.start(), true);
    assert.equal(maneuvers.active, expected);
    run(3, (delta) => maneuvers.update(delta));
    assert.equal(maneuvers.active, null);
  }
});

test("AC13: a manőver egy teljes, ugrásmentes fordulat, nullára zárva", () => {
  const maneuvers = createManeuvers();
  for (const axis of ["pitch", "roll"] as const) {
    maneuvers.start();
    let previous = 0;
    let total = 0;
    let highest = 0;
    run(3, (delta) => {
      maneuvers.update(delta);
      // A teljes fordulat végén 2π-ről 0-ra váltó szög ugyanaz a helyzet.
      const step = Math.atan2(
        Math.sin(maneuvers[axis] - previous),
        Math.cos(maneuvers[axis] - previous),
      );
      assert.ok(Math.abs(step) < 0.25, `${axis}: ${step}`);
      total += step;
      previous = maneuvers[axis];
      highest = Math.max(highest, maneuvers.lift);
    });
    close(Math.abs(total), Math.PI * 2);
    assert.equal(highest > 0.1, axis === "pitch");
    for (const value of [
      maneuvers.pitch,
      maneuvers.roll,
      maneuvers.lift,
      maneuvers.forward,
    ])
      assert.equal(value, 0);
  }
});

test("AC14: manőver közben is működik minden irányítás", () => {
  const flight = newFlight();
  const maneuvers = createManeuvers();
  maneuvers.start();
  assert.equal(maneuvers.start(), false);
  run(1, (delta) =>
    stepFlight(
      flight,
      maneuvers,
      keys({ accelerate: true, left: true }),
      delta,
    ),
  );
  assert.equal(maneuvers.active, "loop");
  assert.ok(flight.speed > CRUISE_SPEED);
  assert.ok(flight.heading.z > 0.3);
  const fast = flight.speed;
  maneuvers.toggleFlip();
  run(0.6, (delta) =>
    stepFlight(flight, maneuvers, keys({ brake: true, right: true }), delta),
  );
  assert.equal(maneuvers.active, "loop");
  assert.ok(flight.speed < fast);
  assert.ok(flight.turn < 0);
  assert.equal(maneuvers.flip, Math.PI);
});

test("AC15: a manőver irányítás közben sem módosítja a gép útját", () => {
  const plain = newFlight();
  const acrobatic = newFlight();
  const idle = createManeuvers();
  const maneuvers = createManeuvers();
  for (const pressed of [
    keys(),
    keys({ left: true, accelerate: true }),
    keys({ right: true, brake: true }),
  ])
    run(2, (delta) => {
      maneuvers.start();
      stepFlight(plain, idle, pressed, delta);
      stepFlight(acrobatic, maneuvers, pressed, delta);
    });
  assert.deepEqual(acrobatic, plain);
});

test("AC16: nyomva tartva egyszer vált, módosítóval semmi sem reagál", () => {
  const target = new EventTarget();
  const count = { KeyF: 0, KeyE: 0, KeyG: 0 };
  const controls = createInput(target, {
    KeyF: () => count.KeyF++,
    KeyE: () => count.KeyE++,
    KeyG: () => count.KeyG++,
  });
  const send = (type: string, fields: object = {}) => {
    const event = new Event(type, { cancelable: true });
    target.dispatchEvent(Object.assign(event, fields));
    return event.defaultPrevented;
  };
  for (const code of ["KeyF", "KeyE", "KeyG"]) {
    assert.equal(send("keydown", { code }), true);
    for (let i = 0; i < 5; i++) send("keydown", { code, repeat: true });
    send("keyup", { code });
  }
  assert.deepEqual(count, { KeyF: 1, KeyE: 1, KeyG: 1 });

  for (const modifier of ["ctrlKey", "altKey", "metaKey"])
    for (const code of ["KeyF", "KeyE", "KeyG", "KeyW", "KeyA"])
      assert.equal(send("keydown", { code, [modifier]: true }), false);
  assert.deepEqual(count, { KeyF: 1, KeyE: 1, KeyG: 1 });
  assert.deepEqual(controls, keys());

  for (const [code, name] of [
    ["KeyW", "accelerate"],
    ["KeyS", "brake"],
    ["KeyA", "left"],
    ["KeyD", "right"],
  ]) {
    send("keydown", { code });
    assert.deepEqual(controls, keys({ [name]: true }));
    send("keyup", { code });
    assert.deepEqual(controls, keys());
  }
  send("keydown", { code: "KeyW" });
  send("keydown", { code: "KeyD" });
  send("blur");
  assert.deepEqual(controls, keys());
  assert.equal(send("keydown", { code: "KeyX" }), false);
});

// --- Füst ---

const FAR = new Vector3(100, 100, 100);
const opacity = (smoke: ReturnType<typeof createSmoke>, i: number) =>
  smoke.mesh.geometry.getAttribute("aOpacity").getX(i);
const puffPosition = (smoke: ReturnType<typeof createSmoke>, i: number) =>
  new Vector3().fromArray(smoke.mesh.instanceMatrix.array, i * 16 + 12);
/** Egyenes vonalban, a gömb fölött húzza a füstöt. */
const fly = (
  smoke: ReturnType<typeof createSmoke>,
  seconds: number,
  unitsPerSecond: number,
  fps: number = 60,
  from = 0,
) => {
  const tail = new Vector3(from, 10, 0);
  run(
    seconds,
    (delta) => {
      tail.x += unitsPerSecond * delta;
      smoke.update(tail, FAR, delta);
    },
    fps,
  );
  return tail;
};

test("AC17: G kapcsolja a füstöt, a kint lévő pamacsok kihunynak", () => {
  const smoke = createSmoke(new Scene());
  fly(smoke, 1, 1.2);
  assert.equal(smoke.mesh.count, 0);
  const maneuvers = createManeuvers();
  maneuvers.start();
  assert.equal(smoke.toggle(), true);
  fly(smoke, 1, 1.2);
  const emitted = smoke.mesh.count;
  assert.ok(emitted > 5);
  assert.equal(smoke.toggle(), false);
  fly(smoke, 1, 1.2, 60, 50);
  assert.equal(smoke.mesh.count, emitted);
  fly(smoke, PUFF_LIFETIME, 1.2, 60, 50);
  assert.equal(smoke.mesh.count, 0);
  // Újra bekapcsolva nem köti össze a régi és az új helyet.
  smoke.toggle();
  fly(smoke, FRAME, 1.2, 60, 90);
  assert.ok(smoke.mesh.count <= 2);
});

test("AC18: a rózsaszín pamacsok a gép mögött fokozatosan tűnnek el", () => {
  const smoke = createSmoke(new Scene());
  const color = smoke.color.getHSL({ h: 0, s: 0, l: 0 });
  assert.ok(color.h > 0.85 && color.h < 0.97 && color.l > 0.5);
  smoke.toggle();
  const tail = fly(smoke, 1, 1.2);
  for (let i = 0; i < smoke.mesh.count; i++)
    assert.ok(puffPosition(smoke, i).x <= tail.x + 1e-6);
  smoke.toggle();
  let previous = opacity(smoke, 0);
  assert.ok(previous > 0.4);
  run(PUFF_LIFETIME - 1.2, (delta) => {
    smoke.update(FAR, FAR, delta);
    assert.ok(opacity(smoke, 0) <= previous);
    assert.ok(previous - opacity(smoke, 0) < 0.05);
    previous = opacity(smoke, 0);
  });
  assert.ok(previous < 0.2);
  run(1.5, (delta) => smoke.update(FAR, FAR, delta));
  assert.equal(smoke.mesh.count, 0);
});

test("AC19: az érintett pamacs szétsodródik, a friss és a távoli nem", () => {
  const smoke = createSmoke(new Scene());
  smoke.toggle();
  fly(smoke, 2, 1.2);
  smoke.toggle();
  const count = smoke.mesh.count;
  const old = puffPosition(smoke, 0);
  const fresh = puffPosition(smoke, count - 1);
  const contact = old.clone().add(new Vector3(0, 0, 0.05));

  smoke.update(FAR, fresh, FRAME);
  run(0.3, (delta) => smoke.update(FAR, FAR, delta));
  assert.equal(smoke.mesh.count, count);
  assert.ok(puffPosition(smoke, count - 1).distanceTo(fresh) < 1e-6);

  smoke.update(FAR, contact, FRAME);
  run(0.3, (delta) => smoke.update(FAR, FAR, delta));
  assert.ok(puffPosition(smoke, 0).distanceTo(contact) > 0.1);
  assert.ok(opacity(smoke, 0) < opacity(smoke, count - 1));
  assert.ok(puffPosition(smoke, count - 1).distanceTo(fresh) < 1e-6);
  run(0.35, (delta) => smoke.update(FAR, FAR, delta));
  assert.ok(smoke.mesh.count < count);
  assert.ok(smoke.mesh.count > count / 2);
});

test("AC20: a pamacsok száma korlátos, a helyük újrahasznosul", () => {
  const smoke = createSmoke(new Scene());
  assert.equal(MAX_PUFFS, 480);
  smoke.toggle();
  const buffer = smoke.mesh.instanceMatrix.array;
  const tail = new Vector3(0, 10, 0);
  // 1,6 egység/s a valódi maximum; ennél még egy pamacs sem íródhat felül.
  run(20, (delta) => {
    tail.x += 1.6 * delta;
    smoke.update(tail, FAR, delta);
  });
  assert.ok(smoke.mesh.count > 100 && smoke.mesh.count < MAX_PUFFS);
  for (const speed of [3.7, 37])
    run(60, (delta) => {
      tail.x += speed * delta;
      smoke.update(tail, FAR, delta);
      assert.ok(smoke.mesh.count <= MAX_PUFFS);
    });
  assert.equal(smoke.mesh.count, MAX_PUFFS);
  assert.equal(smoke.mesh.instanceMatrix.array, buffer);
  assert.equal(buffer.length, MAX_PUFFS * 16);
  const newest = Math.max(
    ...Array.from({ length: MAX_PUFFS }, (_, i) => puffPosition(smoke, i).x),
  );
  assert.ok(tail.x - newest < 0.2);
});

test("AC21: a pamacsok távolsága 30 és 120 FPS-nél is egyenletes", () => {
  const spacing = (fps: number) => {
    const smoke = createSmoke(new Scene());
    smoke.toggle();
    fly(smoke, 2, 3.7, fps);
    const xs = Array.from(
      { length: smoke.mesh.count },
      (_, i) => puffPosition(smoke, i).x,
    ).sort((a, b) => a - b);
    return xs.slice(1).map((x, i) => x - xs[i]);
  };
  const gaps = [...spacing(30), ...spacing(120)];
  assert.ok(gaps.length > 100);
  for (const gap of gaps) close(gap, gaps[0], 1e-4);
});

// --- Sebességmutató ---

test("AC22: a három sebességszint 160, 240 és 400 km/h", () => {
  assert.equal(toKmh(MIN_SPEED), 160);
  assert.equal(toKmh(CRUISE_SPEED), 240);
  assert.equal(toKmh(MAX_SPEED), 400);
  assert.ok(Number.isInteger(toKmh(0.1234)));
  const element = { textContent: "" };
  createSpeedometer(element).update(CRUISE_SPEED);
  assert.equal(element.textContent, "240 km/h");
});

// --- Megjelenés ---

/** A test háromszögeinek közepe, normálisa és a festés ott látható színe. */
function faces() {
  const { body } = createPlane();
  const { index, attributes } = body.geometry;
  const { data, width, height } = body.material.map!.image as {
    data: Uint8Array;
    width: number;
    height: number;
  };
  return Array.from({ length: index!.count / 3 }, (_, i) => {
    const corners = [0, 1, 2].map((j) => index!.getX(i * 3 + j));
    const [a, b, c] = corners.map((corner) =>
      new Vector3().fromBufferAttribute(attributes.position, corner),
    );
    const average = (get: (corner: number) => number) =>
      corners.reduce((sum, corner) => sum + get(corner), 0) / 3;
    const u = average((corner) => attributes.uv.getX(corner));
    const v = average((corner) => attributes.uv.getY(corner));
    const pixel = (Math.floor(v * height) * width + Math.floor(u * width)) * 4;
    return {
      center: a.clone().add(b).add(c).divideScalar(3),
      area: b.clone().sub(a).cross(c.clone().sub(a)).length() / 2,
      normal: b.clone().sub(a).cross(c.clone().sub(a)).normalize(),
      smooth: new Vector3()
        .fromBufferAttribute(attributes.normal, corners[0])
        .normalize(),
      color: [data[pixel], data[pixel + 1], data[pixel + 2]],
    };
  });
}
const isYellow = ([r, g, b]: number[]) => r > 200 && g > 130 && b < 90;
const isNavy = ([r, g, b]: number[]) => r < 60 && g < 70 && b > r + 20;
const isWhite = (rgb: number[]) => Math.min(...rgb) > 215;

test("AC25: légcsavaros műrepülőgép, minden fő elemmel, külső modell nélkül", () => {
  const { parts, body, canopy } = createPlane();
  assert.deepEqual(parts, {
    blade: 3,
    spinner: 1,
    canopy: 1,
    wheel: 2,
    fin: 1,
  });
  assert.equal(canopy.material.transparent, true);
  assert.ok(canopy.material.opacity < 0.6);
  // Fényes lakk: a gép az eget tükrözi.
  assert.ok(body.material.envMap);
  assert.ok(body.material.roughnessMap && body.material.metalnessMap);
  // A szárnyvég egyenes, nem hajlik felfelé.
  const tips = faces().filter(({ center }) => Math.abs(center.x) > 0.49);
  assert.ok(tips.length);
  for (const { center } of tips) assert.ok(Math.abs(center.y) < 0.02);
  for (const folder of ["public", "src"])
    for (const file of readdirSync(folder, { recursive: true }))
      assert.doesNotMatch(String(file), /\.(glb|gltf|obj|fbx|stl)$/i);
});

test("AC26: felül sárga, alul sötétkék-fehér festés, kifelé néző lapokkal", () => {
  const all = faces();
  const size = (list: typeof all) =>
    list.reduce((sum, { area }) => sum + area, 0);
  // Felületarány: a darabszám torzítana, mert az élnél sűrűbbek a lapok.
  const share = (list: typeof all, check: (rgb: number[]) => boolean) =>
    size(list.filter(({ color }) => check(color))) / size(list);
  // A szárny középső része, mindkét oldalon.
  for (const side of [-1, 1]) {
    const wing = all
      .filter(({ center }) => center.x * side > 0.12 && center.x * side < 0.4)
      .filter(({ center }) => center.y > -0.04 && center.z > -0.1);
    const up = wing.filter(({ normal }) => normal.y > 0.5);
    const down = wing.filter(({ normal }) => normal.y < -0.5);
    assert.ok(up.length > 20 && down.length > 20);
    assert.ok(share(up, isYellow) > 0.5);
    assert.equal(share(down, isYellow), 0);
    assert.ok(share(down, isNavy) > 0.5);
    assert.ok(share(down, isWhite) > 0.05);
  }
  // Az árnyaláshoz használt normálisok a lapokéval egy irányba néznek.
  assert.ok(all.every(({ normal, smooth }) => normal.dot(smooth) > -0.3));
});

test("AC27: a légcsavar egyenletesen forog, láng nincs", () => {
  const plane = createPlane();
  const idle = createManeuvers();
  const angle = (time: number) => {
    plane.update(idle, 0, time);
    return plane.propeller.rotation.z;
  };
  const third = (Math.PI * 2) / 3;
  const step = angle(FRAME) - angle(0);
  // Képkockánként kevesebbet fordul, mint a lapátok közének fele, különben
  // állni vagy visszafelé forogni látszana.
  assert.ok(Math.abs(step) > 0.1 && Math.abs(step) < third / 2);
  close(angle(2 * FRAME) - angle(FRAME), step);
  assert.ok(!("flame" in plane));
});

test("AC28: csak a két szárnyvégtől indul csík, a hajtóműtől nem", () => {
  const plane = createPlane();
  const maneuvers = createManeuvers();
  plane.update(maneuvers, 0, 0);
  assert.equal(plane.trailOrigins.length, 2);
  const [a, b] = plane.trailOrigins;
  const halfSpan = Math.max(...faces().map(({ center }) => center.x));
  const scale = plane.model.scale.x;
  assert.ok(Math.abs(a.x) > halfSpan * scale * 0.95);
  close(a.x, -b.x);
  // Negyed orsónál a szárnyvégek egymás fölött vannak, a csíkkezdetek is.
  maneuvers.roll = Math.PI / 2;
  plane.update(maneuvers, 0, 0);
  assert.ok(Math.abs(a.y - b.y) > halfSpan * scale * 1.8);
});

test("AC28: a csíkok vége elhalványul, 2,7 másodpercnél régebbi nem látszik", () => {
  const trails = createTrails(new Scene());
  const origins = [0, 1].map((y) => new Vector3(0, y, 0));
  const right = new Vector3(0, 1, 0);
  run(5, (delta) => {
    // Az x-koordináta maga az eltelt idő.
    for (const origin of origins) origin.x += delta;
    trails.update(origins, right, delta);
  });
  const { geometry } = trails.mesh;
  const position = geometry.getAttribute("position");
  const alpha = geometry.getAttribute("color");
  const used = new Set(
    Array.from({ length: geometry.drawRange.count }, (_, i) =>
      geometry.index!.getX(i),
    ),
  );
  for (const strand of [0, 1]) {
    const visible = [...used]
      .filter((i) => Math.abs(position.getY(i) - strand) < 0.4)
      .map((i) => ({
        age: origins[0].x - position.getX(i),
        alpha: alpha.getW(i),
      }))
      .filter((point) => point.alpha > 0)
      .sort((p, q) => p.age - q.age);
    assert.ok(visible.length > 10);
    const oldest = visible.at(-1)!.age;
    assert.ok(oldest <= 2.7 + 1e-4 && oldest > 2.6);
    for (let i = 1; i < visible.length; i++)
      assert.ok(visible[i].alpha <= visible[i - 1].alpha);
  }
});

// --- Teljesítmény és dokumentáció ---

test("AC29: gép 3, csíkok 1, füst 1 rajzolási hívás, 12000 háromszög", () => {
  let meshes = 0;
  let triangles = 0;
  createPlane().group.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    assert.ok(!Array.isArray(object.material));
    meshes++;
    const { index, attributes } = object.geometry;
    triangles += (index ?? attributes.position).count / 3;
  });
  assert.equal(meshes, 3);
  assert.ok(triangles <= 12000, `${triangles}`);

  const sky = new Scene();
  createTrails(sky);
  assert.equal(sky.children.length, 1);
  assert.ok(sky.children[0] instanceof Mesh);

  const scene = new Scene();
  const smoke = createSmoke(scene);
  assert.equal(scene.children.length, 1);
  assert.ok(scene.children[0] instanceof InstancedMesh);
  fly(smoke, 1, 1.2);
  assert.equal(smoke.mesh.visible, false);
  smoke.toggle();
  fly(smoke, 1, 1.2);
  assert.equal(smoke.mesh.visible, true);
});

test("AC32: a dokumentáció leírja a billentyűket és a kézi ellenőrzést", () => {
  const doc = readFileSync("docs/aircraft.md", "utf8");
  for (const key of ["W", "S", "A", "D", "F", "E", "G"])
    assert.match(doc, new RegExp(`\\*\\*${key}\\*\\*`));
  for (const heading of ["Controls", "Tuning", "Manual checks"])
    assert.match(doc, new RegExp(`^## ${heading}$`, "m"));
});
