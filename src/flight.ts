import { Vector3 } from "three";

export interface Controls {
  forward: boolean;
  left: boolean;
  right: boolean;
}

export interface Flight {
  position: Vector3;
  heading: Vector3;
}

export interface Cloud {
  position: Vector3;
  visible: boolean;
}

export function createFlight(position: Vector3, heading: Vector3): Flight {
  const normal = position.clone().normalize();
  const forward = heading
    .clone()
    .addScaledVector(normal, -heading.dot(normal))
    .normalize();
  return { position: normal, heading: forward };
}

export function turnRate(controls: Controls, turnSpeed = 1.4): number {
  if (!controls.forward && !controls.left && !controls.right) return 0.4;
  return (Number(controls.left) - Number(controls.right)) * turnSpeed;
}

export function updateBank(
  bank: number,
  controls: Controls,
  delta: number,
): number {
  const target = turnRate(controls) * 0.32;
  return bank + (target - bank) * (1 - Math.exp(-5 * delta));
}

export function advanceFlight(
  flight: Flight,
  controls: Controls,
  delta: number,
  speed = 0.12,
  turnSpeed = 1.4,
): void {
  flight.heading.applyAxisAngle(
    flight.position,
    turnRate(controls, turnSpeed) * delta,
  );
  const axis = new Vector3()
    .crossVectors(flight.position, flight.heading)
    .normalize();
  const angle = speed * delta;
  flight.position.applyAxisAngle(axis, angle).normalize();
  flight.heading.applyAxisAngle(axis, angle).normalize();
}

export function dissipateClouds(
  clouds: Cloud[],
  position: Vector3,
  radius: number,
): boolean {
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
