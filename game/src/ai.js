// The rival drivers: each steers for a look-ahead point on its own racing line, brakes for
// the curvature it can see coming, drifts the sharp corners, and is gently rubber-banded
// toward the player so the field stays close for the whole race. The player's staged
// autopilot (for screenshots) is the same driver with a flag set.

import { CAR } from './config.js';
import { pointAt } from './track.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function angleDiff(target, from) {
  let d = target - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Per-driver state the AI keeps between frames (its lane phase and drift memory). */
export function createDriver(car, index) {
  return {
    car,
    laneBase: [-30, 26, -8, 34, -38, 12][index % 6],
    lanePhase: index * 1.7,
    driftHold: 0,
  };
}

/**
 * The input a driver gives its car this step. `playerProgress` is the race leader reference
 * for rubber-banding: this driver's own total progress against the player's.
 */
export function driveInput(driver, track, cars, playerProgress, dt) {
  const car = driver.car;
  const speed = Math.abs(car.speed);
  const look = 52 + speed * 0.42;
  // The racing line wanders across the road slowly, differently for each driver.
  const lane = driver.laneBase + Math.sin(car.progress * 0.0016 + driver.lanePhase) * 18;
  const target = pointAt(track, car.progress + look);
  const tx = target.x + target.nx * lane;
  const ty = target.y + target.ny * lane;
  let steer = clamp(angleDiff(Math.atan2(ty - car.y, tx - car.x), car.angle) * 2.4, -1, 1);

  // Curvature ahead sets the target speed: brake early for the sharp ones.
  const ahead = pointAt(track, car.progress + look * 1.7 + 60);
  const bend = Math.abs(ahead.curvature);
  let targetSpeed = CAR.topSpeed * driver.car.skill;
  if (bend > 0.0009) targetSpeed = Math.min(targetSpeed, 470);
  if (bend > 0.0016) targetSpeed = Math.min(targetSpeed, 360);
  if (bend > 0.0024) targetSpeed = Math.min(targetSpeed, 275);
  // Rubber band: a rival far behind the player gains a little, one far ahead loses a little.
  const gap = car.progress - playerProgress;
  targetSpeed *= clamp(1 - gap * 0.000012, 0.94, 1.07);

  let throttle = 1;
  let brake = 0;
  if (car.speed > targetSpeed + 24) {
    throttle = 0;
    brake = car.speed > targetSpeed + 90 ? 0.85 : 0.35;
  } else if (car.speed > targetSpeed) {
    throttle = 0.25;
  }

  // Drift the sharp corners: hold the slide while the bend is close and the speed is up.
  const near = pointAt(track, car.progress + 66);
  if (Math.abs(near.curvature) > 0.0019 && car.speed > 300 && Math.abs(steer) > 0.42) {
    driver.driftHold = 0.55;
  }
  if (driver.driftHold > 0) driver.driftHold -= dt;
  const drift = driver.driftHold > 0;

  // Manners: lift and edge away from a car directly ahead.
  for (const other of cars) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const aheadDist = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
    const sideDist = -dx * Math.sin(car.angle) + dy * Math.cos(car.angle);
    if (aheadDist > 6 && aheadDist < 58 && Math.abs(sideDist) < 26) {
      throttle = Math.min(throttle, 0.45);
      steer = clamp(steer + (sideDist > 0 ? -0.35 : 0.35), -1, 1);
    }
  }
  return { throttle, brake, steer, drift };
}
