import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  createPaint,
  createSky,
  createSurface,
  paintUv,
  swatchUv,
} from "./livery.ts";
import type { Band, Swatch } from "./livery.ts";
import type { Maneuvers } from "./maneuvers.ts";
import { PLANE_SCALE } from "./scale.ts";
import { AIRCRAFT_STENCIL_BIT } from "./shadows.ts";

// Légcsavaros műrepülőgép. A modell tengelyei: +Z előre, +Y felfelé, X oldalra.
// A test minden alkatrésze egyetlen geometriába olvad, a festésüket egy közös
// textúra adja, ezért a test egy rajzolási hívás. Külön háló csak az, ami
// átlátszó (kabintető) vagy mozog (légcsavar).

/** A törzs két vége a modell Z tengelyén. */
const TAIL_Z = -0.44;
const NOSE_Z = 0.4;
/** A légcsavar síkja, sugara, lapátjai és szögsebessége (rad/s). */
const PROPELLER_Z = 0.43;
const PROPELLER_RADIUS = 0.16;
const BLADES = 3;
const PROPELLER_SPEED = 38;

/** A törzs keresztmetszete: fél szélesség, fél magasság, középpont Y-ja. */
type Station = readonly [z: number, width: number, height: number, y: number];

/** A szárny metszete: helye, be- és kilépőéle (Z), relatív vastagsága. */
interface Section {
  x: number;
  y: number;
  front: number;
  back: number;
  thickness: number;
}

/**
 * Sima, áramvonalas test a keresztmetszetek között.
 *
 * @param stations hátulról előre haladva
 * @param rings a közbeiktatott metszetek száma
 * @param segments a kerület felosztása
 */
function loft(stations: readonly Station[], rings = 36, segments = 28) {
  const profile = new THREE.CubicInterpolant(
    new Float32Array(stations.map(([z]) => z)),
    new Float32Array(
      stations.flatMap(([, width, height, y]) => [width, height, y]),
    ),
    3,
  );
  const back = stations[0][0];
  const length = stations[stations.length - 1][0] - back;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let ring = 0; ring <= rings; ring++) {
    // A végeknél sűrűbb, mert ott nagyobb a görbület.
    const along = (1 - Math.cos((ring / rings) * Math.PI)) / 2;
    const z = back + along * length;
    const [width, height, y] = profile.evaluate(z);
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      const up = Math.sin(angle);
      positions.push(Math.cos(angle) * width, y + up * height, z);
      // Keresztben a gerinctől a hasig mérve, így a két oldal szimmetrikus.
      uvs.push(along, Math.acos(Math.min(1, Math.max(-1, up))) / Math.PI);
      if (ring === rings) continue;
      const a = ring * segments + i;
      const b = ring * segments + ((i + 1) % segments);
      indices.push(a, b, a + segments, b, b + segments, a + segments);
    }
  }
  return build(positions, uvs, indices);
}

/** Indexelt geometria sima normálisokkal. */
function build(positions: number[], uvs: number[], indices: number[]) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Szimmetrikus NACA-profil félvastagsága a húr mentén (0: belépőél). */
const naca = (x: number) =>
  5 *
  (0.2969 * Math.sqrt(x) -
    0.126 * x -
    0.3516 * x ** 2 +
    0.2843 * x ** 3 -
    0.1036 * x ** 4);

/**
 * Szárny a metszetek mentén, a tőtől a végéig; a metszetek síkja merőleges a
 * szárny irányára, ezért függőleges vezérsíkhoz is jó.
 *
 * @param top a felső (függőleges felületnél a bal) oldal festése
 * @param bottom az alsó oldal festése
 * @param steps metszetek száma két megadott pont között
 */
function wing(
  sections: readonly Section[],
  top: Band,
  bottom: Band,
  steps = 8,
) {
  const chords = 10;
  const row = (chords + 1) * 2;
  const path = new THREE.CubicInterpolant(
    new Float32Array(sections.map((_, i) => i)),
    new Float32Array(
      sections.flatMap(({ x, y, front, back, thickness }) => [
        x,
        y,
        front,
        back,
        thickness,
      ]),
    ),
    5,
  );
  const spans = (sections.length - 1) * steps;
  const stations = Array.from({ length: spans + 1 }, (_, i) =>
    Array.from(path.evaluate(i / steps)),
  );
  // A fesztáv mentén megtett út arányában terül szét a festés.
  const distance = [0];
  for (let i = 1; i <= spans; i++)
    distance.push(
      distance[i - 1] +
        Math.hypot(
          stations[i][0] - stations[i - 1][0],
          stations[i][1] - stations[i - 1][1],
        ),
    );

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  stations.forEach(([x, y, front, back, thickness], i) => {
    const before = stations[Math.max(0, i - 1)];
    const after = stations[Math.min(spans, i + 1)];
    const dx = after[0] - before[0];
    const dy = after[1] - before[1];
    const length = Math.hypot(dx, dy);
    // A vége lekerekítve zárul.
    const closing = Math.sqrt(1 - (i / spans) ** 12);
    for (let j = 0; j < row; j++) {
      const isTop = j <= chords;
      // Fent a kilépőéltől a belépőélig, lent vissza; az élnél sűrűbben.
      const t = isTop ? 1 - j / chords : (j - chords - 1) / chords;
      const chord = 1 - Math.cos((t * Math.PI) / 2);
      const half =
        naca(chord) * thickness * (front - back) * closing * (isTop ? 1 : -1);
      positions.push(
        x - (dy / length) * half,
        y + (dx / length) * half,
        front + (back - front) * chord,
      );
      uvs.push(
        ...paintUv(isTop ? top : bottom, distance[i] / distance[spans], chord),
      );
      if (i === spans || j === row - 1 || j === chords) continue;
      const a = i * row + j;
      indices.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  });
  return build(positions, uvs, indices);
}

/** A geometria tükörképe a gép másik oldalára. */
function mirror(source: THREE.BufferGeometry) {
  const geometry = source.clone().scale(-1, 1, 1);
  // A tükrözés kifordítja a lapokat, ezért a körüljárás is megfordul.
  const index = geometry.index!;
  for (let i = 0; i < index.count; i += 3) {
    const second = index.getX(i + 1);
    index.setX(i + 1, index.getX(i + 2));
    index.setX(i + 2, second);
  }
  return geometry;
}

/** Henger két pont között, például futószárnak. */
function rod(from: THREE.Vector3, to: THREE.Vector3, radius: number) {
  const axis = to.clone().sub(from);
  return new THREE.CylinderGeometry(radius, radius, axis.length(), 8)
    .applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        axis.clone().normalize(),
      ),
    )
    .translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
}

/** A szárny metszetei; a vége egyenes és lekerekített, innen indul a csík. */
const WING: readonly Section[] = [
  { x: 0.03, y: -0.02, front: 0.16, back: -0.075, thickness: 0.15 },
  { x: 0.24, y: -0.013, front: 0.135, back: -0.055, thickness: 0.14 },
  { x: 0.43, y: -0.006, front: 0.11, back: -0.04, thickness: 0.13 },
  { x: 0.48, y: -0.004, front: 0.098, back: -0.036, thickness: 0.12 },
  { x: 0.505, y: -0.003, front: 0.05, back: -0.03, thickness: 0.1 },
];
const WINGTIP = WING[WING.length - 1];

/**
 * A gép testének összeállítása.
 *
 * @returns az összevont geometria
 */
function buildBody() {
  const pieces: THREE.BufferGeometry[] = [];
  /** Egyszínű alkatrész: minden csúcsa a színminta közepére mutat. */
  const solid = (geometry: THREE.BufferGeometry, name: Swatch) => {
    const [u, v] = swatchUv(name);
    const uv = geometry.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u, v);
    pieces.push(geometry);
  };
  /** Egy alkatrész a gép mindkét oldalára, a jobb oldali alapján. */
  const solidPair = (geometry: THREE.BufferGeometry, name: Swatch) => {
    solid(mirror(geometry), name);
    solid(geometry, name);
  };
  const point = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  // Törzs: vékony farok, telt motorburkolat, lekerekített orr.
  const fuselage = loft([
    [TAIL_Z, 0.004, 0.014, 0.014],
    [-0.36, 0.017, 0.032, 0.01],
    [-0.22, 0.036, 0.053, 0.004],
    [-0.08, 0.054, 0.071, 0],
    [0.06, 0.066, 0.079, 0],
    [0.2, 0.074, 0.08, 0],
    [0.31, 0.076, 0.077, 0],
    [0.375, 0.066, 0.066, 0],
    [NOSE_Z, 0.044, 0.044, 0],
  ]);
  const uv = fuselage.getAttribute("uv");
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, ...paintUv("fuselage", uv.getX(i), uv.getY(i)));
  pieces.push(fuselage);

  // Orrkúp, mögötte a burkolat homloklapja és a két hűtőnyílás.
  solid(new THREE.CircleGeometry(0.045, 24).translate(0, 0, NOSE_Z), "rubber");
  solid(
    loft(
      [
        [NOSE_Z, 0.038, 0.038, 0],
        [0.43, 0.036, 0.036, 0],
        [0.47, 0.023, 0.023, 0],
        [0.5, 0.001, 0.001, 0],
      ],
      12,
      24,
    ),
    "chrome",
  );
  solidPair(
    new THREE.SphereGeometry(1, 12, 8)
      .scale(0.015, 0.011, 0.02)
      .translate(0.053, 0.012, 0.378),
    "rubber",
  );
  // Olajhűtő és két kipufogó a burkolat alatt.
  solid(
    new THREE.SphereGeometry(1, 14, 10)
      .scale(0.026, 0.02, 0.05)
      .translate(0, -0.072, 0.335),
    "yellow",
  );
  solidPair(
    rod(point(0.026, -0.07, 0.26), point(0.03, -0.094, 0.215), 0.008),
    "chrome",
  );

  // Szárny, vízszintes és függőleges vezérsík.
  const right = wing(WING, "wingTop", "wingBottom");
  pieces.push(right, mirror(right));
  const tailplane = wing(
    [
      { x: 0.005, y: 0.016, front: -0.3, back: -0.425, thickness: 0.11 },
      { x: 0.1, y: 0.017, front: -0.325, back: -0.428, thickness: 0.1 },
      { x: 0.19, y: 0.018, front: -0.355, back: -0.43, thickness: 0.09 },
    ],
    "tail",
    "wingBottom",
  );
  pieces.push(tailplane, mirror(tailplane));
  pieces.push(
    wing(
      [
        { x: 0, y: 0.03, front: -0.25, back: -0.445, thickness: 0.1 },
        { x: 0, y: 0.12, front: -0.325, back: -0.455, thickness: 0.09 },
        { x: 0, y: 0.205, front: -0.38, back: -0.46, thickness: 0.08 },
      ],
      "tail",
      "tail",
    ),
  );

  // Sötét, üres pilótafülke a kabintető alatt.
  solid(
    new THREE.SphereGeometry(1, 20, 10)
      .scale(0.044, 0.02, 0.115)
      .translate(0, 0.066, 0.03),
    "cockpit",
  );

  // Fix futómű: szárak, áramvonalas kerékburkolat, gumi, farokkerék.
  solidPair(
    rod(point(0.04, -0.055, 0.13), point(0.12, -0.15, 0.13), 0.006),
    "chrome",
  );
  solidPair(
    loft(
      [
        [0.04, 0.001, 0.002, -0.15],
        [0.08, 0.012, 0.015, -0.153],
        [0.13, 0.018, 0.023, -0.157],
        [0.17, 0.013, 0.018, -0.158],
        [0.19, 0.001, 0.001, -0.158],
      ],
      14,
      16,
    ).translate(0.12, 0, 0),
    "yellow",
  );
  solidPair(
    new THREE.CylinderGeometry(0.018, 0.018, 0.012, 16)
      .rotateZ(Math.PI / 2)
      .translate(0.12, -0.168, 0.135),
    "rubber",
  );
  solid(rod(point(0, -0.01, -0.38), point(0, -0.04, -0.42), 0.004), "chrome");

  return mergeGeometries(pieces);
}

/**
 * A légcsavar: csavart lapátok és mögöttük elhalványuló elmosódás. A csúcsok
 * színe az átlátszóságot is hordozza. Az origó a tengely.
 */
function buildPropeller() {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const radii = 6;
  /** Rács a tengelytől kifelé; `at` adja egy pont szögét, mélységét, színét. */
  const grid = (
    columns: number,
    at: (across: number, out: number) => [number, number, number, number],
  ) => {
    const start = positions.length / 3;
    for (let i = 0; i <= columns; i++)
      for (let j = 0; j <= radii; j++) {
        const out = j / radii;
        const radius = 0.03 + (PROPELLER_RADIUS - 0.03) * out;
        const [angle, depth, shade, alpha] = at(i / columns, out);
        positions.push(
          Math.cos(angle) * radius,
          Math.sin(angle) * radius,
          depth,
        );
        colors.push(shade, shade, shade, alpha);
        if (i === columns || j === radii) continue;
        const a = start + i * (radii + 1) + j;
        const b = a + radii + 1;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
  };
  for (let blade = 0; blade < BLADES; blade++) {
    const start = (blade / BLADES) * Math.PI * 2;
    // Lapát: középen a legszélesebb, kifelé egyre laposabb állásszöggel.
    grid(2, (across, out) => {
      const width = 0.012 + 0.012 * Math.sin(Math.PI * Math.min(1, out + 0.15));
      const radius = 0.03 + (PROPELLER_RADIUS - 0.03) * out;
      return [
        start + ((across - 0.5) * 2 * width) / radius,
        (across - 0.5) * 0.026 * (1 - 0.7 * out),
        out > 0.9 ? 0.75 : 0.02,
        0.95,
      ];
    });
    // Elmosódás a lapát mögött, a forgással ellentétes irányban.
    grid(8, (across) => [start - across * 1.7, 0, 0.1, 0.3 * (1 - across)]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  return geometry;
}

/** How strongly the canopy mirrors the sky by day. */
const CANOPY_REFLECTION = 1.2;

/**
 * A repülőgép modellje.
 *
 * @returns `group`: ezt kell a pályához igazítani; `model`: a benne lévő, a
 *   manőverekkel forgó rész; `tail`, `center`: a látható gép farka és közepe
 *   világkoordinátában, az utolsó `update()` szerint; `trailOrigins`: a csíkok
 *   kezdőpontja ugyanígy, a két szárnyvég
 */
export function createPlane() {
  const sky = createSky();
  const surface = createSurface();
  const body = new THREE.Mesh(
    buildBody(),
    new THREE.MeshStandardMaterial({
      map: createPaint(),
      roughnessMap: surface,
      metalnessMap: surface,
      roughness: 1,
      metalness: 1,
      envMap: sky,
      envMapIntensity: 1,
      stencilWrite: true,
      stencilWriteMask: AIRCRAFT_STENCIL_BIT,
      stencilRef: AIRCRAFT_STENCIL_BIT,
      stencilZPass: THREE.ReplaceStencilOp,
    }),
  );
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(1, 24, 14)
      .scale(0.052, 0.072, 0.135)
      .translate(0, 0.066, 0.03),
    new THREE.MeshStandardMaterial({
      color: 0x2a3d4a,
      roughness: 0.05,
      metalness: 0.2,
      envMap: sky,
      envMapIntensity: CANOPY_REFLECTION,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    }),
  );
  const propeller = new THREE.Mesh(
    buildPropeller(),
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  propeller.position.z = PROPELLER_Z;
  // Az átlátszó részek a csíkok és a felhők után rajzolódnak.
  canopy.renderOrder = 3;
  propeller.renderOrder = 4;

  const model = new THREE.Group();
  model.scale.setScalar(PLANE_SCALE);
  model.add(body, canopy, propeller);
  const group = new THREE.Group();
  group.add(model);

  const tail = new THREE.Vector3();
  const center = new THREE.Vector3();
  // Az `update()` ezekből, a modellhez rögzített pontokból számol.
  const origins = [-1, 1].map(
    (side) => new THREE.Vector3(side * WINGTIP.x, WINGTIP.y, WINGTIP.back),
  );
  const trailOrigins = origins.map((origin) => origin.clone());

  return {
    group,
    model,
    body,
    canopy,
    propeller,
    tail,
    center,
    trailOrigins,
    /** A fő elemek darabszáma. */
    parts: {
      blade: BLADES,
      spinner: 1,
      canopy: 1,
      wheel: 2,
      fin: 1,
    },

    /**
     * Darkens the reflections of the painted sky; the lamps of the scene do the rest.
     *
     * @param light the light at the plane, 1 by day; `nearLight` of dayNight.ts
     */
    setLight(light: Readonly<THREE.Color>): void {
      body.material.envMapIntensity = light.g;
      canopy.material.envMapIntensity = CANOPY_REFLECTION * light.g;
    },

    /**
     * A modell beállítása; a `group` helyzetének frissítése után hívandó.
     *
     * @param maneuvers az átfordulás és a manőver aktuális állapota
     * @param bank bedőlés kanyarban, radiánban
     * @param time eltelt idő másodpercben, a légcsavar forgásához
     */
    update(maneuvers: Maneuvers, bank: number, time: number): void {
      model.position.set(0, maneuvers.lift, maneuvers.forward);
      // Az átfordulás, az orsó és a bedőlés ugyanarra a tengelyre összeadódik.
      model.rotation.set(
        maneuvers.pitch,
        0,
        maneuvers.flip + maneuvers.roll - bank,
      );
      propeller.rotation.z = (time * PROPELLER_SPEED) % (Math.PI * 2);
      // Az égbolt a Föld felszínéhez igazodik, ezért mindenhol felül van.
      body.material.envMapRotation.setFromQuaternion(group.quaternion);
      canopy.material.envMapRotation.copy(body.material.envMapRotation);

      group.updateMatrixWorld();
      center.setFromMatrixPosition(model.matrixWorld);
      tail.set(0, 0, TAIL_Z).applyMatrix4(model.matrixWorld);
      for (let i = 0; i < origins.length; i++)
        trailOrigins[i].copy(origins[i]).applyMatrix4(model.matrixWorld);
    },
  };
}
