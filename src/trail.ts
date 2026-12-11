import * as THREE from "three";

const LIFETIME = 8;
const SAMPLE_INTERVAL = 0.08;
const MAX_POINTS = 160;

export function createTrail(scene: THREE.Scene) {
  const samples: { position: THREE.Vector3; time: number }[] = [];
  const positions = new Float32Array(MAX_POINTS * 3);
  const colors = new Float32Array(MAX_POINTS * 4);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage),
  );
  geometry.setAttribute(
    "color",
    new THREE.BufferAttribute(colors, 4).setUsage(THREE.DynamicDrawUsage),
  );
  geometry.setDrawRange(0, 0);
  const line = new THREE.Line(
    geometry,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }),
  );
  line.frustumCulled = false;
  scene.add(line);

  let time = 0;
  let sinceSample = SAMPLE_INTERVAL;
  return {
    line,
    update(position: THREE.Vector3, delta: number) {
      time += delta;
      sinceSample += delta;
      while (samples.length && time - samples[0].time >= LIFETIME)
        samples.shift();
      if (sinceSample >= SAMPLE_INTERVAL) {
        sinceSample %= SAMPLE_INTERVAL;
        if (samples.length === MAX_POINTS - 1) samples.shift();
        samples.push({ position: position.clone(), time });
      }
      for (let i = 0; i < samples.length; i++) {
        const sample = samples[i];
        sample.position.toArray(positions, i * 3);
        colors.set(
          [1, 1, 1, 0.7 * (1 - (time - sample.time) / LIFETIME)],
          i * 4,
        );
      }
      position.toArray(positions, samples.length * 3);
      colors.set([1, 1, 1, 0.7], samples.length * 4);
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.color.needsUpdate = true;
      geometry.setDrawRange(0, samples.length + 1);
    },
  };
}
