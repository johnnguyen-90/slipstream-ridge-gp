// Arcade car physics: velocity split into forward and sideways parts, a strong lateral
// grip that a drift can break, grass that drags, and a drift-charged boost. One step is
// pure arithmetic on the car object — no DOM — so Node can race whole fields headlessly.

import { CAR } from './config.js';
import { nearestOnTrack } from './track.js';

export function createCar(slot, driverIndex) {
  return {
    x: slot.x,
    y: slot.y,
    angle: slot.angle,
    vx: 0,
    vy: 0,
    driver: driverIndex,
    skill: 1,
    steerVis: 0,
    drifting: false,
    offTrack: false,
    boostMeter: 0,
    boostTime: 0,
    // Race bookkeeping, kept by race.js; trackHint is this file's own nearest-point memory.
    sampleHint: 0,
    trackHint: 0,
    progress: 0, // continuous arc distance travelled, in world units
    lap: 1,
    lapStart: 0,
    lapTimes: [],
    bestLap: 0,
    finished: false,
    finishTime: 0,
    wrongWay: false,
    // Frame effects read by the renderer and sound.
    smoke: 0,
    sparks: 0,
    rumble: 0,
    speed: 0,
  };
}

const clampSpeed = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * Advance one car by dt. input is { throttle 0..1, brake 0..1, steer -1..1, drift bool }.
 * `topFactor` scales the car's top speed (AI skill and rubber-banding).
 */
export function stepCar(car, input, track, dt, topFactor = 1) {
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = -fy;
  const ry = fx;
  let forward = car.vx * fx + car.vy * fy;
  let lateral = car.vx * rx + car.vy * ry;

  const near = nearestOnTrack(track, car.x, car.y, car.trackHint);
  car.trackHint = near.index;
  car.offTrack = near.distance > track.halfWidth - 6;

  // Steering: the lock shrinks with speed so a fast car stays calm; drifting sharpens it.
  const speedRatio = clampSpeed(Math.abs(forward) / CAR.topSpeed, 0, 1);
  const lock = CAR.steerLock * (1 - 0.45 * speedRatio) * (input.drift ? 1.25 : 1);
  const steerAngle = input.steer * lock;
  car.steerVis += (input.steer - car.steerVis) * Math.min(1, dt * 10);
  if (Math.abs(forward) > 4) {
    const yaw = (forward / CAR.wheelBase) * Math.tan(steerAngle);
    car.angle += yaw * dt * (input.drift ? 1.18 : 1);
  }

  // Engine, brake and drag along the heading.
  const topSpeed = (car.offTrack ? CAR.grassTopSpeed : CAR.topSpeed) * topFactor;
  if (input.throttle > 0 && forward < topSpeed) {
    forward += CAR.accel * input.throttle * dt * (1 - Math.max(0, forward) / (topSpeed * 1.25));
  }
  if (car.boostTime > 0) {
    car.boostTime -= dt;
    forward += CAR.boostAccel * dt;
  }
  if (input.brake > 0) {
    if (forward > 12) forward -= CAR.brake * input.brake * dt;
    else forward = Math.max(-CAR.reverseMax, forward - CAR.accel * 0.55 * input.brake * dt);
  }
  forward -= forward * CAR.drag * 0.12 * dt + Math.sign(forward) * Math.min(Math.abs(forward), CAR.rollingDrag * dt);
  if (car.offTrack) forward -= Math.sign(forward) * Math.min(Math.abs(forward), CAR.grassDrag * dt);
  if (forward > CAR.topSpeed * 1.3) forward = CAR.topSpeed * 1.3;

  // Grip: sideways velocity bleeds away; a drift, grass or a handbrake turn keeps it alive.
  const wantDrift = input.drift && Math.abs(forward) > 150 && Math.abs(input.steer) > 0.25;
  car.drifting = wantDrift || (car.drifting && input.drift && Math.abs(forward) > 90);
  const grip = car.offTrack ? CAR.grassGrip : car.drifting ? CAR.driftGrip : CAR.grip;
  lateral *= Math.exp(-grip * dt);
  if (car.drifting && !car.offTrack) {
    // Sliding scrubs a little speed and pays boost charge for it.
    forward -= Math.sign(forward) * Math.min(Math.abs(forward), 26 * dt);
    car.boostMeter = Math.min(1, car.boostMeter + CAR.boostChargeRate * dt);
    car.smoke = Math.min(1, car.smoke + dt * 5);
  } else {
    car.smoke = Math.max(0, car.smoke - dt * 3);
  }
  // Releasing the drift with a charged meter fires the boost.
  if (!input.drift && car.boostMeter >= CAR.boostMinCharge) {
    car.boostTime = car.boostMeter * CAR.boostSecondsPerCharge;
    car.boostMeter = 0;
  } else if (!input.drift && car.boostMeter > 0) {
    car.boostMeter = Math.max(0, car.boostMeter - dt * 0.5);
  }

  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  car.vx = nfx * forward + -nfy * lateral;
  car.vy = nfy * forward + nfx * lateral;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = forward;
  car.rumble = car.offTrack && Math.abs(forward) > 40 ? 1 : Math.max(0, car.rumble - dt * 4);
  return car;
}

/** Circle collision between two cars: push apart and trade a little velocity. */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d2 = dx * dx + dy * dy;
  const min = CAR.radius * 2;
  if (d2 <= 0.0001 || d2 >= min * min) return false;
  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  const push = (min - d) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const impulse = -rel * 0.62;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
    a.sparks = 1;
    b.sparks = 1;
    return true;
  }
  return false;
}
