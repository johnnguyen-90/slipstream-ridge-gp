// Boot and the one loop: input is read every frame, the race advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The race moves between title, countdown, racing and the results; P pauses.
//
// ?seed=N fixes the scenery and staging. ?shot=start|play|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady.

import { BEST_KEY, STEP } from './config.js';
import { createRace, SCREEN_FINISHED, SCREEN_RACING, SCREEN_TITLE } from './race.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, formatTime } from './render.js';
import { createSound } from './sound.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const race = createRace(seed);
const renderer = createRenderer(canvas);
const input = createInput(canvas);
const sound = createSound();

function readBest() {
  try {
    const raw = window.localStorage.getItem(BEST_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveBest(pos, time) {
  try {
    const best = readBest();
    if (!best || pos < best.pos || (pos === best.pos && time < best.time)) {
      window.localStorage.setItem(BEST_KEY, JSON.stringify({ pos, time }));
    }
  } catch {
    // Private mode: the title just shows no best.
  }
}

function refreshBestText() {
  const best = readBest();
  race.bestText = best ? `Your best so far: P${best.pos} in ${formatTime(best.time)} — beat it.` : '';
}
refreshBestText();

if (shot) {
  stageShot(shot, race);
  renderer.draw(race, false);
  renderer.draw(race, false);
  window.__shotReady = true;
} else {
  let last = performance.now();
  let accumulator = 0;
  let lastThud = 0;
  const say = (text) => {
    if (status) status.textContent = text;
  };
  const frame = (now) => {
    requestAnimationFrame(frame);
    let elapsed = (now - last) / 1000;
    last = now;
    if (elapsed > MAX_FRAME) elapsed = MAX_FRAME;
    // Actions first: they change the screen the steps below advance.
    let action = input.takeAction();
    while (action) {
      if (action === ACTION_CONFIRM) {
        sound.open();
        if (race.screen === SCREEN_TITLE) {
          race.startRace();
          say('Race started. Three laps.');
        } else if (race.screen === SCREEN_FINISHED) {
          race.startRace();
          say('New race started.');
        }
      } else if (action === ACTION_PAUSE) {
        if (race.screen === SCREEN_RACING) race.paused = !race.paused;
      } else if (action === ACTION_MUTE) {
        sound.toggleMute();
      }
      action = input.takeAction();
    }
    if (!race.paused) {
      accumulator += elapsed;
      const drive = input.drive();
      while (accumulator >= STEP) {
        race.step(drive);
        accumulator -= STEP;
      }
    }
    // Sound follows the race's events and the player's car.
    for (const event of race.events.splice(0)) {
      if (event === 'count3' || event === 'count2' || event === 'count1') sound.countBeep(false);
      else if (event === 'go') {
        sound.countBeep(true);
        say('Go!');
      } else if (event === 'lap') {
        sound.lapJingle();
        say(`Lap ${race.cars[0].lap} of 3.`);
      } else if (event === 'finalLap') {
        sound.lapJingle();
        say('Final lap.');
      } else if (event === 'finish') {
        sound.finishJingle();
      } else if (event === 'podium') {
        const pos = race.playerPosition();
        saveBest(pos, race.cars[0].finishTime);
        refreshBestText();
        say(`Finished. Position ${pos} of 6.`);
      } else if (event === 'thud' && now - lastThud > 160) {
        lastThud = now;
        sound.thud();
      }
    }
    const player = race.cars[0];
    let skid = player.drifting ? 1 : 0;
    if (!skid) {
      for (const car of race.cars) {
        if (car.drifting && Math.hypot(car.x - player.x, car.y - player.y) < 300) skid = 0.5;
      }
    }
    sound.update(player, skid, race.screen === SCREEN_RACING || race.screen === SCREEN_FINISHED);
    renderer.draw(race, input.touchMode);
  };
  requestAnimationFrame(frame);
}
