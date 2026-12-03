// The race itself: six cars on a grid, a countdown, three laps, live standings, lap
// timing and a finish. Owns the state machine (title, countdown, racing, finished) and
// every car's progress along the circuit; physics moves the cars, this says what it means.

import { AI_SKILL, DRIVERS, RACE, STEP } from './config.js';
import { createTrack, gridSlot, nearestOnTrack, pointAt } from './track.js';
import { createCar, stepCar, collideCars } from './physics.js';
import { createDriver, driveInput } from './ai.js';
import { createParticles } from './particles.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACING = 'racing';
export const SCREEN_FINISHED = 'finished';

/** Grid slots by driver index: the player (0) starts fifth, with a field to chase. */
const GRID_ORDER = [1, 2, 3, 4, 0, 5];

export function createRace(seed) {
  const random = createRandom(seed);
  const track = createTrack();
  const particles = createParticles(random);
  const race = {
    track,
    particles,
    cars: [],
    drivers: [],
    screen: SCREEN_TITLE,
    time: 0,
    raceTime: 0,
    countdown: 0,
    lastCount: 4,
    events: [],
    autoPilot: false,
    finishOrder: [],
    results: null,
    stepCount: 0,
  };

  function placeGrid() {
    race.cars = [];
    race.drivers = [];
    for (let d = 0; d < RACE.cars; d += 1) {
      const slotIndex = GRID_ORDER.indexOf(d);
      const slot = gridSlot(track, slotIndex);
      const car = createCar(slot, d);
      car.skill = AI_SKILL[d];
      const back = 46 + Math.floor(slotIndex / 2) * 56;
      const start = pointAt(track, -back);
      car.sampleHint = start.index;
      car.trackHint = start.index;
      car.progress = -back;
      car.lapStart = 0;
      race.cars.push(car);
      race.drivers.push(createDriver(car, d));
    }
    race.finishOrder = [];
    race.results = null;
  }

  function updateProgress(car) {
    const near = nearestOnTrack(track, car.x, car.y, car.sampleHint);
    const count = track.count;
    let delta = near.index - car.sampleHint;
    if (delta > count / 2) delta -= count;
    if (delta < -count / 2) delta += count;
    car.sampleHint = near.index;
    car.progress += delta * (track.length / count);
    const lapFloat = car.progress / track.length;
    const newLap = Math.floor(lapFloat) + 1;
    if (!car.finished && newLap > car.lap && car.progress > 0) {
      const lapTime = race.raceTime - car.lapStart;
      if (car.lap >= 1 && lapTime > 5) {
        car.lapTimes.push(lapTime);
        if (car.bestLap === 0 || lapTime < car.bestLap) car.bestLap = lapTime;
      }
      car.lapStart = race.raceTime;
      if (car.driver === 0) {
        if (newLap === RACE.laps) {
          race.events.push('finalLap');
          race.banner = { text: 'FINAL LAP', until: race.time + 2.2 };
        } else if (newLap <= RACE.laps) {
          race.events.push('lap');
          race.banner = { text: `LAP ${newLap}`, until: race.time + 2.2 };
        }
      }
    }
    car.lap = Math.max(1, Math.min(RACE.laps, newLap));
    if (!car.finished && car.progress >= RACE.laps * track.length) {
      car.finished = true;
      car.finishTime = race.raceTime;
      race.finishOrder.push(car);
      if (car.driver === 0) race.events.push('finish');
    }
    // Wrong way: moving backwards along the circuit while actually travelling.
    if (car.driver === 0) {
      const backwards = delta < 0 && car.speed > 60;
      car.wrongWayTime = backwards ? (car.wrongWayTime || 0) + STEP : 0;
      car.wrongWay = car.wrongWayTime > 0.7;
    }
  }

  function finishRace() {
    const player = race.cars[0];
    const standings = race.standings();
    race.results = standings.map((car) => {
      let time = car.finishTime;
      if (!time) {
        const remaining = RACE.laps * track.length - car.progress;
        const pace = car.progress > 50 && race.raceTime > 5 ? car.progress / race.raceTime : 300;
        time = race.raceTime + remaining / Math.max(140, pace);
      }
      return { driver: car.driver, name: DRIVERS[car.driver].name, time, bestLap: car.bestLap, projected: !car.finished };
    });
    race.screen = SCREEN_FINISHED;
    race.events.push('podium');
    particles.confetti(player.x, player.y);
  }

  race.standings = () => [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });

  race.playerPosition = () => race.standings().indexOf(race.cars[0]) + 1;

  race.startRace = () => {
    placeGrid();
    particles.clear();
    race.screen = SCREEN_COUNTDOWN;
    race.countdown = RACE.countdownSeconds;
    race.lastCount = 4;
    race.raceTime = 0;
  };

  race.reset = () => {
    placeGrid();
    particles.clear();
    race.screen = SCREEN_TITLE;
    race.raceTime = 0;
    race.time = 0;
  };

  race.step = (playerInput) => {
    race.time += STEP;
    race.stepCount += 1;
    particles.step(STEP);
    if (race.screen === SCREEN_TITLE) return;
    if (race.screen === SCREEN_COUNTDOWN) {
      race.countdown -= STEP;
      const count = Math.ceil(race.countdown);
      if (count < race.lastCount && count >= 1) {
        race.lastCount = count;
        race.events.push(`count${count}`);
      }
      if (race.countdown <= 0) {
        race.screen = SCREEN_RACING;
        race.events.push('go');
        race.banner = { text: 'GO!', until: race.time + 1.1 };
      }
      return;
    }
    if (race.screen === SCREEN_RACING || race.screen === SCREEN_FINISHED) {
      race.raceTime += STEP;
      const player = race.cars[0];
      for (const car of race.cars) {
        let input;
        if (car.driver === 0 && !race.autoPilot) input = playerInput;
        else input = driveInput(race.drivers[car.driver], track, race.cars, player.progress, STEP);
        const topFactor = car.driver === 0 ? 1 : car.skill;
        stepCar(car, input, track, STEP, topFactor);
        // Frame effects: smoke, grass and sparks become particles at the car.
        if (car.drifting && car.smoke > 0.3) {
          const bx = car.x - Math.cos(car.angle) * 16;
          const by = car.y - Math.sin(car.angle) * 16;
          particles.smoke(bx, by, car.smoke);
        }
        if (car.offTrack && Math.abs(car.speed) > 60) particles.grass(car.x, car.y);
        if (car.sparks > 0.6) {
          particles.sparks(car.x, car.y);
          car.sparks = 0;
        }
      }
      for (let i = 0; i < race.cars.length; i += 1) {
        for (let j = i + 1; j < race.cars.length; j += 1) {
          if (collideCars(race.cars[i], race.cars[j])) race.events.push('thud');
        }
      }
      for (const car of race.cars) updateProgress(car);
      if (player.finished && race.screen === SCREEN_RACING) finishRace();
    }
  };

  placeGrid();
  return race;
}
