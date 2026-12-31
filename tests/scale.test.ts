// A méretarányok (src/scale.ts) elfogadási tesztjei. A várt értékek szándékosan
// számok, nem a konstansok: így egy elrontott arány is kiderül.
import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Box3, Group, Matrix4, Mesh, Scene, Vector3 } from "three";
import type { Object3D } from "three";
import { cameraPlace } from "../src/camera.ts";
import { createCloudShadows } from "../src/cloudShadow.ts";
import { createClouds } from "../src/clouds.ts";
import type { CloudSystem } from "../src/clouds.ts";
import {
  CRUISE_SPEED,
  MAX_SPEED,
  MIN_SPEED,
  advanceFlight,
  createFlight,
  dissipateClouds,
  turnRate,
  updateBank,
} from "../src/flight.ts";
import type { Cloud } from "../src/flight.ts";
import { createManeuvers, stepFlight } from "../src/maneuvers.ts";
import type { Maneuvers } from "../src/maneuvers.ts";
import { createPlane } from "../src/plane.ts";
import {
  ALTITUDE,
  CAMERA_ALTITUDE,
  DISSIPATE_ANGLE,
  FLIGHT_ALTITUDE,
  RADIUS,
} from "../src/scale.ts";
import { MAX_PUFFS, PUFF_LIFETIME, createSmoke } from "../src/smoke.ts";
import { createAircraftShadow } from "../src/shadows.ts";
import { toKmh } from "../src/speed.ts";
import { createTrails } from "../src/trail.ts";

const FRAME = 1 / 60;
const FAR = new Vector3(100, 100, 100);
const CENTER = new Vector3(0.6, 0, 0.8);
const NO_KEYS = { accelerate: false, brake: false, left: false, right: false };
const close = (actual: number, expected: number, epsilon = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`);
const source = (name: string) => readFileSync(`src/${name}.ts`, "utf8");

/** A gép a pályáján, ugyanúgy elhelyezve, ahogy a `main.ts` teszi. */
function placePlane(
  plane: ReturnType<typeof createPlane>,
  maneuvers: Maneuvers,
  bank = 0,
  flight = createFlight(new Vector3(1, 0, 0), new Vector3(0, 1, 0)),
) {
  const right = new Vector3().crossVectors(flight.position, flight.heading);
  plane.group.position
    .copy(flight.position)
    .multiplyScalar(RADIUS + FLIGHT_ALTITUDE);
  plane.group.quaternion.setFromRotationMatrix(
    new Matrix4().makeBasis(right, flight.position, flight.heading),
  );
  plane.update(maneuvers, bank, 0);
  return right;
}

/** A gép törzsének és szárnyának mérete a jelenetben. */
function planeSize() {
  const plane = createPlane();
  plane.update(createManeuvers(), 0, 0);
  return new Box3().setFromObject(plane.body, true).getSize(new Vector3());
}

const groupsOf = (system: CloudSystem) =>
  system.mesh.children.filter((child) => child instanceof Group);
const newClouds = () => createClouds(new Scene(), RADIUS, ALTITUDE, CENTER);

test("KAN-24 AC1: a Föld sugara 10", () => {
  assert.equal(RADIUS, 10);
});

test("KAN-24 AC2: a gép modelljének scale értéke minden tengelyen azonos", () => {
  for (const value of createPlane().model.scale.toArray()) close(value, 0.4);
});

test("KAN-24 AC3: a szárnyfesztáv kb. 1:25, a törzshossz kb. 1:26", () => {
  const { x: span, z: length } = planeSize();
  close((span / 10) * 25, 1, 0.03);
  close((length / 10) * 26, 1, 0.03);
});

test("KAN-24 AC4: minden méret a scale.ts-ből jön, a RADIUS arányaként", () => {
  const users: Record<string, string[]> = {
    main: ["RADIUS", "ALTITUDE", "FLIGHT_ALTITUDE", "DISSIPATE_ANGLE"],
    camera: ["CAMERA_ALTITUDE", "CAMERA_TILT"],
    plane: ["PLANE_SCALE"],
    clouds: [
      "CLOUD_WIDTH",
      "CLOUD_HEIGHT",
      "CLOUD_GROUP_SPREAD",
      "CLOUD_MIN_DISTANCE",
    ],
    trail: ["TRAIL_START_WIDTH", "TRAIL_END_WIDTH"],
    smoke: [
      "PUFF_START_SIZE",
      "PUFF_END_SIZE",
      "PUFF_SPACING",
      "PUFF_CONTACT_RADIUS",
      "PUFF_DISPERSE_SPEED",
    ],
    maneuvers: ["LOOP_RADIUS"],
    shadows: ["SHADOW_ALTITUDE"],
    flight: ["CLOUD_PUSH_SPEED"],
  };
  const scale = source("scale");
  for (const [file, names] of Object.entries(users)) {
    const code = source(file);
    const imported = /import \{([^}]*)\} from "\.\/scale\.ts"/.exec(code)?.[1];
    assert.ok(imported, `${file}.ts nem importál a scale.ts-ből`);
    for (const name of names) {
      assert.match(imported, new RegExp(`\\b${name}\\b`), `${file}: ${name}`);
      // Az importon kívül is szerepel, és nincs helyi másolata.
      assert.ok(code.split(new RegExp(`\\b${name}\\b`)).length > 2, name);
      assert.doesNotMatch(code, new RegExp(`(const|let) ${name}\\b`));
      const value = new RegExp(`export const ${name}\\b([^;]*);`).exec(scale);
      assert.ok(value, `hiányzik: ${name}`);
      // A szög és maga a sugár nem arány, minden más a sugárból számolódik.
      // A gép a felhők között repül, ezért a magassága maga az ALTITUDE.
      if (name === "FLIGHT_ALTITUDE")
        assert.equal(value[1].trim(), "= ALTITUDE");
      else if (!["RADIUS", "DISSIPATE_ANGLE", "CAMERA_TILT"].includes(name))
        assert.match(value[1], /\bRADIUS \*/, name);
    }
  }
  // A main.ts-ben nem marad szám a távolságok és az eloszlatás helyén.
  const main = source("main");
  assert.doesNotMatch(main, /(RADIUS|ALTITUDE) \+ [\d.]/);
  assert.match(main, /createClouds\(\s*scene,\s*RADIUS,\s*ALTITUDE,/);
  assert.match(main, /dissipateClouds\([^)]*\bDISSIPATE_ANGLE\b/);
});

test("AC7: a hurok sugara 0,3, az ideje továbbra is 2,2 másodperc", () => {
  const maneuvers = createManeuvers();
  maneuvers.start();
  let [highest, furthest, time] = [0, 0, 0];
  while (maneuvers.active) {
    maneuvers.update(1 / 600);
    time += 1 / 600;
    highest = Math.max(highest, maneuvers.lift);
    furthest = Math.max(furthest, Math.abs(maneuvers.forward));
  }
  close(highest, 0.6, 1e-4);
  close(furthest, 0.3, 1e-4);
  close(time, 2.2, 0.005);
});

// --- Earth View Rescaling ---

/** Egységnyi hossz képernyőpontban, az 1920 × 1080-as kép közepén. */
const pixelsPerUnit = (distance: number) =>
  1080 / (2 * distance * Math.tan((21 * Math.PI) / 180));

test("AC1: a kamera 4,8 magasan van, a gép 125–140 képpont széles", () => {
  close(RADIUS, 10);
  close(CAMERA_ALTITUDE, 4.8);
  for (const value of createPlane().model.scale.toArray()) close(value, 0.4);
  const pixels =
    planeSize().x * pixelsPerUnit(CAMERA_ALTITUDE - FLIGHT_ALTITUDE);
  assert.ok(pixels >= 125 && pixels <= 140, `${pixels}`);
});

test("AC2: a 4K térkép egy képpontja legfeljebb 4,6 képernyőpont", () => {
  const texel = (2 * Math.PI * RADIUS) / 4096;
  const pixels = texel * pixelsPerUnit(CAMERA_ALTITUDE);
  assert.ok(pixels > 4 && pixels <= 4.6, `${pixels}`);
});

test("AC5: 0,026, 0,039 és 0,065 rad/s, egy kör 155–170 másodperc", () => {
  assert.deepEqual([MIN_SPEED, CRUISE_SPEED, MAX_SPEED], [0.026, 0.039, 0.065]);
  assert.deepEqual(
    [MIN_SPEED, CRUISE_SPEED, MAX_SPEED].map(toKmh),
    [160, 240, 400],
  );
  const start = new Vector3(1, 0, 0);
  const flight = createFlight(start, new Vector3(0, 1, 0));
  let time = 0;
  // Az egyenlítői indulástól a körbeérésig: az y újra pozitívra vált.
  let previous: number;
  do {
    previous = flight.position.y;
    advanceFlight(flight, NO_KEYS, FRAME);
    time += FRAME;
  } while (time < 1 || !(previous < 0 && flight.position.y >= 0));
  assert.ok(time >= 155 && time <= 170, `${time}`);
});

test("AC6: a fordulás 0,61 rad/s, a bedőlés és a kanyar íve marad", () => {
  const left = { ...NO_KEYS, left: true };
  assert.equal(turnRate(left), 0.61);
  assert.equal(turnRate({ ...NO_KEYS, right: true }), -0.61);
  let bank = 0;
  for (let i = 0; i < 300; i++) bank = updateBank(bank, left, FRAME);
  close(bank, 0.448, 1e-3);

  const flight = createFlight(new Vector3(1, 0, 0), new Vector3(0, 1, 0));
  // A beállás után egy teljes kör két legtávolabbi pontja adja az átmérőt.
  for (let i = 0; i < 180; i++) advanceFlight(flight, left, FRAME);
  const from = flight.position.clone();
  let diameter = 0;
  for (let i = 0; i < 14 * 60; i++) {
    advanceFlight(flight, left, FRAME);
    diameter = Math.max(diameter, flight.position.angleTo(from));
  }
  // Korábban 0,09 rad/s haladás és 1,4 rad/s fordulás volt.
  close(diameter / 2 / Math.atan(0.09 / 1.4), 1, 0.05);
});

test("AC7: a gép és a felhők egyaránt 0,52 magasan vannak", () => {
  close(FLIGHT_ALTITUDE, 0.52);
  close(ALTITUDE, 0.52);
  const plane = createPlane();
  placePlane(plane, createManeuvers());
  close(plane.center.length() - 10, 0.52);
  for (const group of groupsOf(newClouds()))
    close(group.position.length() - 10, 0.52);
});

test("AC7: manőver közben a gép nem ér a felszínhez és a kamerához", () => {
  const plane = createPlane();
  const points = [plane.body, plane.propeller].flatMap((mesh) => {
    const position = mesh.geometry.getAttribute("position");
    return Array.from({ length: position.count }, (_, i) => ({
      mesh,
      point: new Vector3().fromBufferAttribute(position, i),
    }));
  });
  const camera = cameraPlace(
    new Vector3(1, 0, 0),
    new Vector3(0, 1, 0),
    new Vector3(),
  );
  const world = new Vector3();
  const seen = new Set<string>();
  for (const flipped of [false, true])
    for (const bank of [-0.448, 0, 0.448]) {
      const maneuvers = createManeuvers();
      if (flipped) maneuvers.toggleFlip();
      // Egymás után a hurok és az orsó.
      for (let run = 0; run < 2; run++) {
        maneuvers.start();
        while (maneuvers.active) {
          seen.add(maneuvers.active);
          maneuvers.update(1 / 20);
          placePlane(plane, maneuvers, bank);
          assert.ok(plane.center.distanceTo(camera) >= 3);
          let lowest = Infinity;
          for (const { mesh, point } of points)
            lowest = Math.min(
              lowest,
              world.copy(point).applyMatrix4(mesh.matrixWorld).lengthSq(),
            );
          assert.ok(Math.sqrt(lowest) > 10, `${Math.sqrt(lowest)}`);
        }
      }
    }
  assert.deepEqual([...seen], ["loop", "roll"]);
});

test("AC8: 240 felhő van, 2,5-szeres méretben és szórással", () => {
  const system = newClouds();
  assert.equal(system.clouds.length, 240);
  system.update(0, 0);
  let index = 0;
  let furthest = 0;
  for (const group of groupsOf(system))
    for (const { scale } of group.children) {
      assert.ok(scale.x >= 0.495 - 1e-9 && scale.x <= 0.99 + 1e-9);
      assert.ok(scale.y >= 0.405 - 1e-9 && scale.y <= 1.035 + 1e-9);
      const { position } = system.clouds[index++];
      furthest = Math.max(furthest, position.angleTo(group.position) * 10);
    }
  assert.ok(furthest > 0.486 && furthest <= 0.675 + 1e-6, `${furthest}`);
});

test("AC9: a csoportok a 16:9-es képen kívül lépnek be és távoznak", () => {
  /** Egy felhőrendszer a játék árnyékaival; a két lista sorrendje azonos. */
  const withShadows = () => {
    const scene = new Scene();
    const system = createClouds(scene, RADIUS, ALTITUDE, CENTER);
    const shadows = createCloudShadows(
      scene,
      system.clouds,
      system.meshes,
      () => RADIUS,
    );
    return { system, shadows, drawn: scene.children.at(-1)!.children };
  };
  /** Egy most belépett csoport helye, felhőinek és árnyékaiknak négy sarka. */
  const expectEntry = (
    { system, shadows, drawn }: ReturnType<typeof withShadows>,
    group: Object3D,
    center: Vector3,
  ) => {
    shadows.update();
    const angle = group.position.angleTo(center);
    assert.ok(angle >= 0.67 - 1e-9 && angle <= 0.73 + 1e-9, `${angle}`);
    group.updateWorldMatrix(true, true);
    const visible = group.children.flatMap((cloud) => {
      const shadow = drawn[system.meshes.indexOf(cloud as Mesh)];
      shadow.updateWorldMatrix(true, false);
      return [cloud, shadow];
    });
    for (const mesh of visible)
      for (const x of [-0.5, 0.5])
        for (const y of [-0.5, 0.5]) {
          const corner = new Vector3(x, y, 0).applyMatrix4(mesh.matrixWorld);
          // A 16:9-es kép sarka 0,485 radiánra van a közepétől.
          assert.ok(corner.angleTo(center) > 0.485);
        }
  };
  // Pótlás: a felhők eltüntetése után megjelenő új csoportok.
  const replaced = withShadows();
  const { system } = replaced;
  for (let round = 0; round < 5; round++) {
    const count = system.clouds.length;
    const visible = system.clouds.filter((cloud) => cloud.visible);
    for (const cloud of visible.slice(0, 23)) cloud.drifting = true;
    system.update(0, 2);
    assert.ok(system.clouds.length > count);
    expectEntry(replaced, groupsOf(system).at(-1)!, CENTER);
  }

  // Áthelyezés: repülés közben a lemaradó csoportok elöl térnek vissza.
  const recycled = withShadows();
  const moving = recycled.system;
  const center = CENTER.clone();
  const before = groupsOf(moving).map((group) => group.position.clone());
  let moved = 0;
  let furthest = 0;
  for (let i = 0; i < 1500; i++) {
    center.applyAxisAngle(new Vector3(0, 1, 0), MAX_SPEED / 20);
    moving.update(i / 20, 1 / 20, center);
    groupsOf(moving).forEach((group, j) => {
      furthest = Math.max(furthest, group.position.angleTo(center));
      if (group.position.angleTo(before[j]) > 0.1) {
        moved++;
        expectEntry(recycled, group, center);
      }
      before[j].copy(group.position);
    });
  }
  assert.ok(moved > 11, `${moved}`);
  assert.ok(furthest > 0.78 && furthest <= 0.79 + 1e-9, `${furthest}`);
});

test("AC10: 0,029 radiánról 0,3 egység/s-mal meglöki, 0,031-ről nem", () => {
  const cloudAt = (angle: number): Cloud => ({
    position: new Vector3(Math.cos(angle), 0, Math.sin(angle)),
    velocity: new Vector3(),
    visible: true,
    drifting: false,
    opacity: 1,
  });
  const clouds = [cloudAt(0.029), cloudAt(0.031)];
  const { position, heading } = createFlight(
    new Vector3(1, 0, 0),
    new Vector3(0, 1, 0),
  );
  assert.ok(dissipateClouds(clouds, position, DISSIPATE_ANGLE, heading));
  assert.deepEqual(
    clouds.map(({ drifting }) => drifting),
    [true, false],
  );
  close(clouds[0].velocity.length(), 0.3);
});

test("AC10: a meglökött felhők elhalványulnak, 23 után új csoport jön", () => {
  const system = newClouds();
  system.update(0, 0);
  const groups = groupsOf(system).length;
  const heading = new Vector3(0, 1, 0);
  const removed = () => system.clouds.filter((cloud) => !cloud.visible).length;
  while (removed() < 23) {
    assert.equal(groupsOf(system).length, groups);
    const cloud = system.clouds.find(({ visible }) => visible)!;
    // A többi felhőt kihagyva egyszerre egyet lök meg.
    assert.ok(
      dissipateClouds(
        [cloud],
        cloud.position.clone(),
        DISSIPATE_ANGLE,
        heading,
      ),
    );
    system.update(0, 0.5);
    assert.ok(cloud.visible && cloud.opacity > 0 && cloud.opacity < 1);
    system.update(0, 1);
    assert.equal(cloud.visible, false);
  }
  assert.equal(groupsOf(system).length, groups + 1);
});

test("AC11: az árnyékok 0,08 magasan vannak, a gépé 0,3-del tolódik el", () => {
  assert.match(source("scale"), /export const SHADOW_ALTITUDE = RADIUS \*/);
  assert.match(source("shadows"), /surfaceOffset: SHADOW_ALTITUDE\b/);
  const scene = new Scene();
  const plane = createPlane();
  const maneuvers = createManeuvers();
  placePlane(plane, maneuvers);
  const shadow = createAircraftShadow(scene, plane.group, () => RADIUS);
  shadow.update(maneuvers, 0, plane.model);
  const { position } = shadow.group;
  close(position.length() - 10, 0.08);
  const up = plane.group.position.clone().normalize();
  close(position.clone().projectOnPlane(up).length(), 0.3, 0.02);

  const system = createClouds(scene, RADIUS, ALTITUDE, CENTER);
  system.update(0, 0);
  createCloudShadows(
    scene,
    system.clouds,
    system.meshes,
    () => RADIUS,
  ).update();
  const shadows = scene.children.at(-1)!.children;
  assert.equal(shadows.length, 240);
  for (const cloud of shadows) close(cloud.position.length() - 10, 0.08);
});

test("AC12: a csík 0,006-ról 0,021-re szélesedik, legalább 0,95 hosszú", () => {
  const plane = createPlane();
  const trails = createTrails(new Scene());
  const maneuvers = createManeuvers();
  const flight = createFlight(new Vector3(1, 0, 0), new Vector3(0, 1, 0));
  const position = trails.mesh.geometry.getAttribute("position");
  /** Egy sor adott csíkjának középpontja és félszélessége. */
  const section = (row: number, strand: number) => {
    const at = (side: number) =>
      new Vector3().fromBufferAttribute(position, row * 6 + strand * 3 + side);
    return { middle: at(1), width: at(1).distanceTo(at(2)) };
  };
  /** Az utolsó sor a csík eleje; szakaszonként és csíkonként 12 index. */
  const head = () => trails.mesh.geometry.drawRange.count / 24;
  /** Repülés képkockánként, közben a csík elejének ellenőrzése. */
  const fly = (seconds: number, left: boolean) => {
    for (let i = 0; i < seconds * 60; i++) {
      stepFlight(flight, maneuvers, { ...NO_KEYS, left }, FRAME);
      const right = placePlane(plane, maneuvers, left ? 0.3 : 0, flight);
      trails.update(plane.trailOrigins, right, FRAME);
      for (const strand of [0, 1]) {
        const { middle, width } = section(head(), strand);
        assert.ok(middle.distanceTo(plane.trailOrigins[strand]) < 1e-5);
        close(width, 0.006, 1e-5);
      }
    }
  };
  maneuvers.start();
  fly(2, true);
  // 2,7 másodpercnél hosszabb egyenes után a kanyar már nincs a csíkban.
  fly(5, false);
  const { middle, width } = section(0, 0);
  assert.ok(width > 0.0204 && width <= 0.021 + 1e-5, `${width}`);
  const length = middle.distanceTo(plane.trailOrigins[0]);
  // 2,7 s alatt 0,039 rad/s-mal legfeljebb 1,12 egységet halad.
  assert.ok(length >= 0.95 && length <= 1.12, `${length}`);
});

/** Egy kirajzolt füstpamacs helye és mérete. */
const puff = (smoke: ReturnType<typeof createSmoke>, i: number) => {
  const matrix = new Matrix4().fromArray(
    smoke.mesh.instanceMatrix.array,
    i * 16,
  );
  return {
    position: new Vector3().setFromMatrixPosition(matrix),
    size: new Vector3().setFromMatrixColumn(matrix, 0).length(),
  };
};

test("AC13: a füst a farokból indul, a méretei a géppel duplázódnak", () => {
  const plane = createPlane();
  placePlane(plane, createManeuvers());
  /** Egyetlen pamacs a gép farkánál, a füst utána kikapcsol. */
  const single = () => {
    const smoke = createSmoke(new Scene());
    smoke.toggle();
    smoke.update(plane.tail, FAR, FRAME);
    smoke.toggle();
    assert.equal(smoke.mesh.count, 1);
    return smoke;
  };
  const smoke = single();
  assert.ok(puff(smoke, 0).position.distanceTo(plane.tail) < 1e-5);
  // A farok a gép közepe mögött van, a modell hátsó végénél.
  close(plane.tail.y - plane.center.y, -0.176, 1e-6);
  close(puff(smoke, 0).size, 0.2, 1e-5);
  smoke.update(FAR, FAR, PUFF_LIFETIME - 0.01);
  close(puff(smoke, 0).size, 0.6, 1e-3);

  for (const [distance, left] of [
    [0.16, 0],
    [0.2, 1],
  ]) {
    const touched = single();
    touched.update(FAR, FAR, 1.5);
    const near = plane.tail.clone().add(new Vector3(0, 0, distance));
    touched.update(FAR, near, FRAME);
    touched.update(FAR, FAR, 0.7);
    assert.equal(touched.mesh.count, left, `${distance}`);
  }

  const line = createSmoke(new Scene());
  line.toggle();
  const tail = new Vector3(0, 10, 0);
  for (let i = 0; i < 60; i++) {
    tail.x += 1.5 * FRAME;
    line.update(tail, FAR, FRAME);
  }
  const xs = Array.from(
    { length: line.mesh.count },
    (_, i) => puff(line, i).position.x,
  ).sort((a, b) => a - b);
  assert.ok(xs.length > 20);
  for (let i = 1; i < xs.length; i++) close(xs[i] - xs[i - 1], 0.06, 1e-4);
});

test("AC13: a leggyorsabb, folyamatosan hurkoló gép füstje is belefér", () => {
  const plane = createPlane();
  const smoke = createSmoke(new Scene());
  const flight = createFlight(new Vector3(1, 0, 0), new Vector3(0, 1, 0));
  flight.speed = MAX_SPEED;
  smoke.toggle();
  let maneuvers = createManeuvers();
  let most = 0;
  for (let i = 0; i < 20 * 60; i++) {
    // Az új állapot első manővere mindig hurok.
    if (!maneuvers.active) (maneuvers = createManeuvers()).start();
    stepFlight(flight, maneuvers, { ...NO_KEYS, accelerate: true }, FRAME);
    placePlane(plane, maneuvers, 0, flight);
    smoke.update(plane.tail, FAR, FRAME);
    most = Math.max(most, smoke.mesh.count);
  }
  assert.equal(MAX_PUFFS, 480);
  assert.equal(PUFF_LIFETIME, 6);
  // Ha nem telik be, egy pamacs helye sem íródik felül a 6 másodperc előtt.
  assert.ok(most > 60 && most < MAX_PUFFS, `${most}`);
});

test("AC14: a jelenet hálóinak száma nem nő", () => {
  const scene = new Scene();
  scene.add(createPlane().group);
  createTrails(scene);
  createSmoke(scene);
  const system = createClouds(scene, RADIUS, ALTITUDE, CENTER);
  createCloudShadows(
    scene,
    system.clouds,
    system.meshes,
    () => RADIUS,
  ).update();
  let meshes = 0;
  scene.traverse((object) => (meshes += Number(object instanceof Mesh)));
  assert.equal(meshes, 3 + 1 + 1 + 240 + 240);
});

test("AC16: a dokumentáció az új értékeket és a nézet szabályait írja le", () => {
  const read = (name: string) => readFileSync(`docs/${name}.md`, "utf8");
  const doc = read("scale");
  for (const heading of ["Constants", "Relations", "Tuning", "Manual checks"])
    assert.match(doc, new RegExp(`^## ${heading}$`, "m"));
  // Minden exportált konstans szerepel a leírásban.
  for (const [, name] of source("scale").matchAll(/export const (\w+)/g))
    assert.ok(doc.includes(`\`${name}\``), name);
  assert.match(doc, /`CAMERA_ALTITUDE`.*4\.8/);
  assert.match(doc, /`CAMERA_TILT`.*25°/);
  assert.match(doc, /`FLIGHT_ALTITUDE`.*0\.52/);
  assert.match(doc, /`verticalFov\(\)`/);
  assert.match(doc, /16:9/);
  // A térkép felbontása és a kamera magassága közötti összefüggés.
  assert.match(doc, /4K.*4\.5/);
  const aircraft = read("aircraft");
  assert.match(aircraft, /`CRUISE_SPEED`.*0\.026, 0\.039, 0\.065 rad\/s/);
  assert.match(aircraft, /`TURN_SPEED`.*0\.61/);
  assert.match(aircraft, /`LIFETIME`.*2\.7 s/);
  assert.match(aircraft, /`LOOP_RADIUS`.*0\.3/);
  assert.match(aircraft, /`MAX_PUFFS`.*480/);
  const clouds = read("clouds");
  assert.match(clouds, /`REGION_ENTRY`.*0\.67–0\.73 rad/);
  assert.match(clouds, /`REGION_EXIT`.*0\.79 rad/);
  assert.match(clouds, /`CLOUD_DRIFT_SPEED`.*0\.0017/);
  assert.match(read("shadows"), /`SHADOW_ALTITUDE`/);
  assert.match(read("architecture"), /src\/camera\.ts/);
  assert.match(read("graphics-quality"), /field of view/);
});
