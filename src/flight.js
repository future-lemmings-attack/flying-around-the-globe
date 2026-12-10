import { Vector3 } from 'three';

export function createFlight(position, heading) {
  const normal = position.clone().normalize();
  const forward = heading.clone().addScaledVector(normal, -heading.dot(normal)).normalize();
  return { position: normal, heading: forward };
}

export function turnRate(controls, turnSpeed = 1.4) {
  if (!controls.forward && !controls.left && !controls.right) return 0.4;
  return (Number(controls.left) - Number(controls.right)) * turnSpeed;
}

export function updateBank(bank, controls, delta) {
  const target = turnRate(controls) * 0.32;
  return bank + (target - bank) * (1 - Math.exp(-5 * delta));
}

export function advanceFlight(flight, controls, delta, speed = 0.12, turnSpeed = 1.4) {
  flight.heading.applyAxisAngle(flight.position, turnRate(controls, turnSpeed) * delta);
  const axis = new Vector3().crossVectors(flight.position, flight.heading).normalize();
  const angle = speed * delta;
  flight.position.applyAxisAngle(axis, angle).normalize();
  flight.heading.applyAxisAngle(axis, angle).normalize();
}

export function dissipateClouds(clouds, position, radius) {
  const threshold = Math.cos(radius);
  let changed = false;
  for (const cloud of clouds) {
    if (cloud.visible && cloud.position.dot(position) >= threshold) {
      cloud.visible = false;
      changed = true;
    }
  }
  return changed;
}
