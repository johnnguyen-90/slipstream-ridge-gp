// The screenshot scenes behind ?shot=start|play|end. Each stages the real game from a
// fresh race with the player's car on autopilot (the same driver the rivals use), stepped
// a fixed number of fixed steps, so a seed always deals the same frame: the title over
// the orbiting start line, a mid-race corner with the field around the player, and the
// results table after a full three-lap race.

import { STEP } from './config.js';
import { SCREEN_FINISHED, SCREEN_RACING, SCREEN_TITLE } from './race.js';

const IDLE_INPUT = { throttle: 0, brake: 0, steer: 0, drift: false };

function stepSeconds(race, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) race.step(IDLE_INPUT);
}

/** Set `race` to the named scene and return the screen it should be drawn on. */
export function stageShot(name, race) {
  race.reset();
  race.autoPilot = true;
  if (name !== 'play' && name !== 'end') {
    // Let the title orbit settle at a three-quarter view of the grid and grandstand,
    // timed so the "press enter" pulse is near its brightest.
    stepSeconds(race, 9.8);
    return SCREEN_TITLE;
  }
  race.startRace();
  stepSeconds(race, 3.4); // through the countdown, lights out
  if (name === 'play') {
    // Run until the player is mid-corner at speed, then a breath further for tyre smoke.
    let waited = 0;
    while (waited < 46) {
      stepSeconds(race, 0.25);
      waited += 0.25;
      const player = race.cars[0];
      const sample = race.track.samples[player.sampleHint];
      if (race.raceTime > 7 && Math.abs(sample.curvature) > 0.0015 && Math.abs(player.speed) > 285) break;
    }
    stepSeconds(race, 0.3);
    return SCREEN_RACING;
  }
  // end: the whole race, until the player crosses the line and the results are up.
  let waited = 0;
  while (race.screen !== SCREEN_FINISHED && waited < 420) {
    stepSeconds(race, 0.5);
    waited += 0.5;
  }
  stepSeconds(race, 0.4);
  return SCREEN_FINISHED;
}
