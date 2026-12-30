import * as THREE from "three";
import { TRAIL_END_WIDTH, TRAIL_START_WIDTH } from "./scale.ts";

// A két szárnyvégi csík. Egyetlen hálóban, lágy szélű szalagokként
// rajzolódnak, ezért együtt egy rajzolási hívásba kerülnek.

/** Ennyi időnként rögzül egy új keresztmetszet (s). */
const SAMPLE_INTERVAL = 0.0375;
/** A megőrzött keresztmetszetek legnagyobb száma. */
export const MAX_SAMPLES = 80;

/** Ennyi idő alatt halványul el egy pont (s); ez adja a csík hosszát. */
const LIFETIME = 2.7;
const OPACITY = 0.75;

/** A csíkok száma; a sorrend a `plane.trailOrigins` sorrendje. */
const STRANDS = 2;
/** Egy szalag keresztmetszete: bal szél, közép, jobb szél. */
const ACROSS = 3;
const ROW = STRANDS * ACROSS;

/**
 * A csíkok létrehozása és hozzáadása a jelenethez.
 *
 * @param light a fény színe; a hívó módosíthatja, a csíkok követik
 * @returns `mesh`: a kirajzolt háló; `update()`: képkockánként léptet
 */
export function createTrails(
  scene: THREE.Scene,
  light: Readonly<THREE.Color> = new THREE.Color(1, 1, 1),
) {
  // A mintákon túl egy sor a csíkok eleje, amely minden képkockán mozog.
  const rows = MAX_SAMPLES + 1;
  const positions = new Float32Array(rows * ROW * 3);
  // A csík végig fehér, képkockánként csak az átlátszóság változik.
  const colors = new Float32Array(rows * ROW * 4).fill(1);
  const indices: number[] = [];
  for (let row = 0; row < MAX_SAMPLES; row++)
    for (let strand = 0; strand < STRANDS; strand++)
      for (let side = 0; side < ACROSS - 1; side++) {
        const a = row * ROW + strand * ACROSS + side;
        indices.push(a, a + 1, a + ROW, a + 1, a + ROW + 1, a + ROW);
      }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage),
  );
  geometry.setAttribute(
    "color",
    new THREE.BufferAttribute(colors, 4).setUsage(THREE.DynamicDrawUsage),
  );
  geometry.setIndex(indices);
  geometry.setDrawRange(0, 0);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  // The shared object, so the material follows every change of the light.
  mesh.material.color = light as THREE.Color;
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  scene.add(mesh);

  const createSample = () => ({
    time: 0,
    right: new THREE.Vector3(),
    points: Array.from({ length: STRANDS }, () => new THREE.Vector3()),
  });
  type Sample = ReturnType<typeof createSample>;
  // Minden minta itt jön létre, később csak a két lista között vándorol.
  const free = Array.from({ length: MAX_SAMPLES }, createSample);
  const samples: Sample[] = [];
  const head = createSample();
  let time = 0;
  let sinceSample = SAMPLE_INTERVAL;

  function store(
    sample: Sample,
    origins: readonly THREE.Vector3[],
    right: THREE.Vector3,
  ) {
    sample.time = time;
    sample.right.copy(right);
    for (let i = 0; i < STRANDS; i++) sample.points[i].copy(origins[i]);
  }

  /** Egy minta kiírása a háló megadott sorába. */
  function writeRow(sample: Sample, row: number) {
    const life = Math.min(1, (time - sample.time) / LIFETIME);
    const width =
      TRAIL_START_WIDTH + (TRAIL_END_WIDTH - TRAIL_START_WIDTH) * life;
    for (let i = 0; i < STRANDS; i++) {
      const { x, y, z } = sample.points[i];
      for (let side = 0; side < ACROSS; side++) {
        const vertex = row * ROW + i * ACROSS + side;
        const offset = (side - 1) * width;
        positions[vertex * 3] = x + sample.right.x * offset;
        positions[vertex * 3 + 1] = y + sample.right.y * offset;
        positions[vertex * 3 + 2] = z + sample.right.z * offset;
        // Csak a közép látszik, a szélek átlátszók: ettől lágy a perem.
        colors[vertex * 4 + 3] = side === 1 ? OPACITY * (1 - life) : 0;
      }
    }
  }

  return {
    mesh,

    /**
     * The points are stored in world coordinates and never move again. Each of them therefore
     * keeps the height that belongs to the terrain at its own place.
     *
     * @param origins a csíkok kezdőpontja: a két szárnyvég
     * @param right a pálya oldaliránya (egységvektor), erre szélesednek
     * @param delta eltelt idő másodpercben
     */
    update(
      origins: readonly THREE.Vector3[],
      right: THREE.Vector3,
      delta: number,
    ): void {
      time += delta;
      sinceSample += delta;
      while (samples.length && time - samples[0].time >= LIFETIME)
        free.push(samples.shift()!);
      if (sinceSample >= SAMPLE_INTERVAL) {
        sinceSample %= SAMPLE_INTERVAL;
        // Ha nincs szabad hely, a legrégebbi mintáé szabadul fel.
        const sample = free.pop() ?? samples.shift()!;
        store(sample, origins, right);
        samples.push(sample);
      }
      store(head, origins, right);
      for (let i = 0; i < samples.length; i++) writeRow(samples[i], i);
      writeRow(head, samples.length);
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.color.needsUpdate = true;
      geometry.setDrawRange(0, samples.length * STRANDS * (ACROSS - 1) * 6);
    },
  };
}
