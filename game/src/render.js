// Everything the player sees. The circuit and its scenery are painted once onto a big
// offscreen canvas; each frame the camera (behind and above the player's car, turned so
// the car points up-screen) blits the world, the particles and the cars, then the HUD is
// drawn in screen space: lap counter, position, speed readout, boost meter, minimap,
// banners, and the title / countdown / results screens over the live world.

import { CAR, DRIVERS, RACE, TRACK, VIEW } from './config.js';
import { createRandom } from './random.js';
import { pointAt } from './track.js';
import { SCREEN_COUNTDOWN, SCREEN_FINISHED, SCREEN_RACING, SCREEN_TITLE } from './race.js';

const W = VIEW.width;
const H = VIEW.height;
const FONT = "'Segoe UI', system-ui, Arial, sans-serif";
const MONO = "ui-monospace, Menlo, Consolas, monospace";

export function formatTime(seconds) {
  if (!seconds || seconds <= 0) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(3)}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function panel(ctx, x, y, w, h, alpha = 0.62) {
  ctx.fillStyle = `rgba(8, 12, 20, ${alpha})`;
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** Paint the whole circuit and scenery once; returns { canvas, originX, originY, scale }. */
function buildScenery(track) {
  const scale = 0.45;
  const pad = 320;
  const minX = track.bounds.minX - pad;
  const minY = track.bounds.minY - pad;
  const cw = Math.ceil((track.bounds.maxX - track.bounds.minX + pad * 2) * scale);
  const ch = Math.ceil((track.bounds.maxY - track.bounds.minY + pad * 2) * scale);
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.translate(-minX, -minY);
  const rng = createRandom(20261202);
  const worldW = track.bounds.maxX - track.bounds.minX + pad * 2;
  const worldH = track.bounds.maxY - track.bounds.minY + pad * 2;

  // Grass: base, mow stripes and worn patches.
  ctx.fillStyle = '#3e8f47';
  ctx.fillRect(minX, minY, worldW, worldH);
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  for (let x = 0; x < worldW / 260; x += 2) ctx.fillRect(minX + x * 260, minY, 260, worldH);
  for (let i = 0; i < 260; i += 1) {
    ctx.fillStyle = rng.chance(0.5) ? 'rgba(0,60,0,0.10)' : 'rgba(255,255,180,0.05)';
    ctx.beginPath();
    ctx.ellipse(minX + rng.range(0, worldW), minY + rng.range(0, worldH), rng.range(30, 130), rng.range(20, 80), rng.range(0, 3), 0, Math.PI * 2);
    ctx.fill();
  }

  const path = new Path2D();
  track.samples.forEach((s, i) => (i === 0 ? path.moveTo(s.x, s.y) : path.lineTo(s.x, s.y)));
  path.closePath();
  // Runoff apron, then asphalt, then a soft centre wear band.
  ctx.strokeStyle = '#9a8f7a';
  ctx.lineWidth = track.halfWidth * 2 + 34;
  ctx.lineJoin = 'round';
  ctx.stroke(path);
  ctx.strokeStyle = '#33373d';
  ctx.lineWidth = track.halfWidth * 2;
  ctx.stroke(path);
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = track.halfWidth * 1.1;
  ctx.stroke(path);

  // Kerbs on the corners: alternating red and white blocks hugging both edges.
  for (let i = 0; i < track.count; i += 3) {
    const s = track.samples[i];
    if (Math.abs(s.curvature) < TRACK.kerbCurvature) continue;
    ctx.fillStyle = Math.floor(i / 3) % 2 === 0 ? '#d33f2e' : '#f2f2ee';
    for (const side of [-1, 1]) {
      const ex = s.x + s.nx * side * (track.halfWidth + 6);
      const ey = s.y + s.ny * side * (track.halfWidth + 6);
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(Math.atan2(s.ty, s.tx));
      ctx.fillRect(-8, -6, 16, 12);
      ctx.restore();
    }
  }
  // Edge lines.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = 'rgba(245,245,245,0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    track.samples.forEach((s, i) => {
      const x = s.x + s.nx * side * (track.halfWidth - 3);
      const y = s.y + s.ny * side * (track.halfWidth - 3);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
  }
  // Direction chevrons on the asphalt.
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  for (let d = 500; d < track.length; d += 750) {
    const p = pointAt(track, d);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(p.ty, p.tx));
    ctx.beginPath();
    ctx.moveTo(26, 0);
    ctx.lineTo(-14, -24);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-14, 24);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // The track's name painted on the start straight.
  const nameAt = pointAt(track, 300);
  ctx.save();
  ctx.translate(nameAt.x, nameAt.y);
  ctx.rotate(Math.atan2(nameAt.ty, nameAt.tx));
  ctx.fillStyle = 'rgba(255,255,255,0.30)';
  ctx.font = `900 54px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('SLIPSTREAM RIDGE', 0, 18);
  ctx.restore();
  // Start/finish: a checkered band across the road at s = 0.
  const start = pointAt(track, 0);
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(Math.atan2(start.ty, start.tx));
  const cell = (track.halfWidth * 2) / 8;
  for (let r = 0; r < 2; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#101216' : '#f4f4f0';
      ctx.fillRect(-9 + r * 9, -track.halfWidth + c * cell, 9, cell);
    }
  }
  ctx.restore();

  // Grandstand beside the start straight: stepped rows and a crowd of dots.
  const standAt = pointAt(track, 170);
  const sx = standAt.x + standAt.nx * -215;
  const sy = standAt.y + standAt.ny * -215;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(Math.atan2(standAt.ty, standAt.tx));
  ctx.fillStyle = '#5a6270';
  ctx.fillRect(-190, -46, 380, 92);
  ctx.fillStyle = '#79828f';
  for (let r = 0; r < 4; r += 1) ctx.fillRect(-190, -46 + r * 22, 380, 12);
  const crowd = ['#ffd23e', '#ff4d6d', '#2e9bff', '#ffffff', '#37d67a', '#ff7a1a'];
  for (let i = 0; i < 340; i += 1) {
    ctx.fillStyle = crowd[rng.int(0, crowd.length - 1)];
    ctx.beginPath();
    ctx.arc(rng.range(-184, 184), rng.range(-42, 42), 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#20242c';
  ctx.fillRect(-196, -58, 392, 14);
  ctx.fillStyle = '#ffd23e';
  ctx.font = `900 15px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('SLIPSTREAM RIDGE GRAND PRIX', 0, -47);
  ctx.restore();

  // Trees and tyre stacks, kept clear of the road.
  const clearOf = (x, y, extra) => {
    for (let i = 0; i < track.count; i += 7) {
      const s = track.samples[i];
      const dx = x - s.x;
      const dy = y - s.y;
      if (dx * dx + dy * dy < (track.halfWidth + extra) * (track.halfWidth + extra)) return false;
    }
    return true;
  };
  for (let i = 0; i < 130; i += 1) {
    const x = rng.range(track.bounds.minX - 240, track.bounds.maxX + 240);
    const y = rng.range(track.bounds.minY - 240, track.bounds.maxY + 240);
    if (!clearOf(x, y, 42)) continue;
    const r = rng.range(20, 42);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(x + 7, y + 9, r, r * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rng.chance(0.5) ? '#2c7031' : '#357f3a';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.beginPath();
    ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < track.count; i += 1) {
    const s = track.samples[i];
    if (Math.abs(s.curvature) < 0.0022 || i % 47 !== 0) continue;
    const side = s.curvature > 0 ? 1 : -1;
    const x = s.x + s.nx * side * (track.halfWidth + 34);
    const y = s.y + s.ny * side * (track.halfWidth + 34);
    for (let k = 0; k < 3; k += 1) {
      ctx.fillStyle = k % 2 === 0 ? '#e8e8e4' : '#c93327';
      ctx.beginPath();
      ctx.arc(x + (k - 1) * 13, y, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#26262a';
      ctx.beginPath();
      ctx.arc(x + (k - 1) * 13, y, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return { canvas, originX: minX, originY: minY, scale };
}

function drawCar(ctx, car, isPlayer, time) {
  const paint = DRIVERS[car.driver];
  ctx.save();
  ctx.translate(car.x, car.y);
  // Soft shadow first, unrotated with the body.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(4, 6, CAR.length * 0.58, CAR.width * 0.72, car.angle, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(car.angle);
  // Boost flame.
  if (car.boostTime > 0) {
    const flick = 14 + Math.sin(time * 61) * 5;
    ctx.fillStyle = 'rgba(255,150,40,0.9)';
    ctx.beginPath();
    ctx.moveTo(-CAR.length / 2, -5);
    ctx.lineTo(-CAR.length / 2 - flick, 0);
    ctx.lineTo(-CAR.length / 2, 5);
    ctx.closePath();
    ctx.fill();
  }
  // Wheels; the front pair turns with the steering.
  ctx.fillStyle = '#15161a';
  const wy = CAR.width / 2 + 1;
  for (const [wx, front] of [[13, true], [-13, false]]) {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(wx, side * wy);
      if (front) ctx.rotate(car.steerVis * 0.42);
      roundRect(ctx, -6, -3.4, 12, 6.8, 2.5);
      ctx.fill();
      ctx.restore();
    }
  }
  // Body, nose taper, cockpit and stripe.
  ctx.fillStyle = paint.body;
  roundRect(ctx, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 8);
  ctx.fill();
  ctx.fillStyle = paint.dark;
  roundRect(ctx, CAR.length / 2 - 13, -CAR.width / 2 + 3, 10, CAR.width - 6, 4);
  ctx.fill();
  ctx.fillStyle = paint.stripe;
  ctx.fillRect(-CAR.length / 2 + 4, -2.6, CAR.length - 10, 5.2);
  ctx.fillStyle = '#1b2432';
  roundRect(ctx, -7, -CAR.width / 2 + 4.5, 15, CAR.width - 9, 5);
  ctx.fill();
  ctx.fillStyle = 'rgba(160,220,255,0.75)';
  roundRect(ctx, 3.5, -CAR.width / 2 + 5.5, 4.5, CAR.width - 11, 2);
  ctx.fill();
  // Rear wing.
  ctx.fillStyle = paint.dark;
  ctx.fillRect(-CAR.length / 2 - 1.5, -CAR.width / 2 - 1.5, 5, CAR.width + 3);
  ctx.restore();
  // The player's marker: a bobbing chevron so your car is never lost in the pack.
  if (isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y - 42 + Math.sin(time * 5) * 3.5);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.moveTo(0, 9);
    ctx.lineTo(-8.5, -5);
    ctx.lineTo(8.5, -5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawParticles(ctx, particles) {
  for (const p of particles.list) {
    const lifeRatio = p.life / p.maxLife;
    if (p.kind === 'smoke') {
      ctx.fillStyle = `rgba(228,228,230,${0.34 * lifeRatio})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'spark') {
      ctx.fillStyle = `rgba(255,${150 + Math.floor(80 * lifeRatio)},40,${lifeRatio})`;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    } else if (p.kind === 'grass') {
      ctx.fillStyle = `rgba(46,110,40,${lifeRatio})`;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size * 0.6);
    } else if (p.kind === 'confetti') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.spin * p.life * 3);
      ctx.fillStyle = ['#ffd23e', '#ff4d6d', '#2e9bff', '#37d67a'][Math.abs(Math.floor(p.x + p.y)) % 4];
      ctx.globalAlpha = Math.min(1, lifeRatio * 1.6);
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = W;
  canvas.height = H;
  let scenery = null;
  let sceneryTrack = null;

  function cameraFor(race) {
    const player = race.cars[0];
    if (race.screen === SCREEN_TITLE) {
      // A slow orbit around the start line: the grid and the grandstand wheel past behind the title.
      const anchor = pointAt(race.track, 120);
      return { orbit: true, focusX: anchor.x, focusY: anchor.y, rot: -race.time * 0.07, zoom: 0.85 };
    }
    const speedRatio = Math.min(1, Math.abs(player.speed) / CAR.topSpeed);
    return {
      x: player.x - Math.cos(player.angle) * 26,
      y: player.y - Math.sin(player.angle) * 26,
      rot: -player.angle - Math.PI / 2,
      zoom: 1.22 - speedRatio * 0.3,
      orbit: false,
    };
  }

  function applyCamera(cam) {
    ctx.translate(W / 2, H * 0.62);
    ctx.scale(cam.zoom, cam.zoom);
    if (cam.orbit) {
      // Look from the camera position toward the anchor: rotate the world so the anchor sits centre-up.
      ctx.rotate(cam.rot);
      ctx.translate(-cam.focusX, -cam.focusY);
    } else {
      ctx.rotate(cam.rot);
      ctx.translate(-cam.x, -cam.y);
    }
  }

  function drawWorld(race) {
    if (sceneryTrack !== race.track) {
      scenery = buildScenery(race.track);
      sceneryTrack = race.track;
    }
    const cam = cameraFor(race);
    ctx.save();
    ctx.fillStyle = '#35763c';
    ctx.fillRect(0, 0, W, H);
    applyCamera(cam);
    ctx.drawImage(scenery.canvas, scenery.originX, scenery.originY, scenery.canvas.width / scenery.scale, scenery.canvas.height / scenery.scale);
    drawParticles(ctx, race.particles);
    const sorted = [...race.cars].sort((a, b) => a.driver - b.driver);
    for (const car of sorted) if (car.driver !== 0) drawCar(ctx, car, false, race.time);
    drawCar(ctx, race.cars[0], true, race.time);
    ctx.restore();
    // Speed streaks at the frame edges when the player is really moving.
    const player = race.cars[0];
    const speedRatio = Math.abs(player.speed) / CAR.topSpeed;
    if ((race.screen === SCREEN_RACING || race.screen === SCREEN_FINISHED) && speedRatio > 0.62) {
      ctx.strokeStyle = `rgba(255,255,255,${(speedRatio - 0.62) * 0.55})`;
      ctx.lineWidth = 2;
      const rng = createRandom(Math.floor(race.time * 24));
      for (let i = 0; i < 9; i += 1) {
        const side = rng.chance(0.5) ? 0 : 1;
        const x = side === 0 ? rng.range(0, 90) : W - rng.range(0, 90);
        const y = rng.range(0, H);
        const len = rng.range(24, 74) * speedRatio;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + len);
        ctx.stroke();
      }
    }
    return cam;
  }

  function drawMinimap(race, x, y, w, h) {
    const b = race.track.bounds;
    const pad = 130;
    const sx = w / (b.maxX - b.minX + pad * 2);
    const sy = h / (b.maxY - b.minY + pad * 2);
    const s = Math.min(sx, sy);
    const ox = x + w / 2 - ((b.minX + b.maxX) / 2) * s;
    const oy = y + h / 2 - ((b.minY + b.maxY) / 2) * s;
    panel(ctx, x, y, w, h, 0.5);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    race.track.samples.forEach((p, i) => {
      const px = ox + p.x * s;
      const py = oy + p.y * s;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
    for (const car of race.cars) {
      const px = ox + car.x * s;
      const py = oy + car.y * s;
      ctx.fillStyle = DRIVERS[car.driver].body;
      ctx.beginPath();
      ctx.arc(px, py, car.driver === 0 ? 5 : 3.6, 0, Math.PI * 2);
      ctx.fill();
      if (car.driver === 0) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
    }
  }

  function drawHud(race) {
    const player = race.cars[0];
    // Lap and times, top-left.
    panel(ctx, 18, 18, 252, 104);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 30px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(`LAP ${player.lap}/${RACE.laps}`, 34, 56);
    ctx.font = `500 16.5px ${MONO}`;
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    const current = race.raceTime - player.lapStart;
    ctx.fillText(`now  ${formatTime(current)}`, 34, 84);
    ctx.fillText(`best ${formatTime(player.bestLap)}`, 34, 108);
    // Position and race clock, top-right.
    panel(ctx, W - 218, 18, 200, 104);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffd23e';
    ctx.font = `900 44px ${FONT}`;
    ctx.fillText(`P${race.playerPosition()}`, W - 118, 66);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 24px ${FONT}`;
    ctx.fillText(`/ ${RACE.cars}`, W - 34, 66);
    ctx.font = `500 16.5px ${MONO}`;
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.fillText(formatTime(race.raceTime), W - 34, 102);
    // Speed readout and boost meter, bottom-right.
    panel(ctx, W - 268, H - 128, 250, 110);
    const kmh = Math.round(Math.abs(player.speed) * 0.36);
    ctx.textAlign = 'right';
    ctx.fillStyle = player.boostTime > 0 ? '#ffb03a' : '#ffffff';
    ctx.font = `900 56px ${FONT}`;
    ctx.fillText(`${kmh}`, W - 96, H - 62);
    ctx.font = `700 17px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText('km/h', W - 34, H - 62);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    roundRect(ctx, W - 244, H - 46, 202, 11, 5);
    ctx.fill();
    ctx.fillStyle = player.boostMeter >= 0.99 ? '#ffd23e' : '#ff7a1a';
    if (player.boostMeter > 0.01 || player.boostTime > 0) {
      roundRect(ctx, W - 244, H - 46, 202 * (player.boostTime > 0 ? 1 : player.boostMeter), 11, 5);
      ctx.fill();
    }
    ctx.font = `700 13.5px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = player.drifting ? '#ffb03a' : 'rgba(255,255,255,0.66)';
    ctx.fillText(player.drifting ? 'DRIFTING — release SPACE to boost!' : 'BOOST — hold SPACE into a corner to charge it', W / 2, H - 12);
    // Minimap, bottom-left.
    drawMinimap(race, 18, H - 168, 216, 150);
    // Banner: lap calls and GO.
    if (race.banner && race.time < race.banner.until && race.screen === SCREEN_RACING) {
      const remain = race.banner.until - race.time;
      ctx.globalAlpha = Math.min(1, remain * 2.4);
      ctx.textAlign = 'center';
      ctx.font = `900 64px ${FONT}`;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 8;
      ctx.strokeText(race.banner.text, W / 2, 138);
      ctx.fillText(race.banner.text, W / 2, 138);
      ctx.globalAlpha = 1;
    }
    if (player.wrongWay && race.screen === SCREEN_RACING) {
      ctx.textAlign = 'center';
      ctx.font = `900 40px ${FONT}`;
      ctx.fillStyle = Math.floor(race.time * 3) % 2 === 0 ? '#ff5252' : '#ffffff';
      ctx.fillText('WRONG WAY!', W / 2, 196);
    }
  }

  function drawCountdown(race) {
    ctx.fillStyle = 'rgba(5,8,14,0.25)';
    ctx.fillRect(0, 0, W, H);
    const count = Math.ceil(race.countdown);
    // Start lights: three reds fill, then green at GO (drawn by the banner).
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.arc(W / 2 - 52 + i * 52, 120, 19, 0, Math.PI * 2);
      ctx.fillStyle = count <= 3 - i ? '#ff3b30' : 'rgba(255,255,255,0.18)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 120px ${FONT}`;
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 10;
    const label = count >= 1 ? `${count}` : 'GO!';
    ctx.strokeText(label, W / 2, 330);
    ctx.fillText(label, W / 2, 330);
    ctx.font = `700 25px ${FONT}`;
    ctx.fillText('Feather the throttle — a clean start beats a smoky one', W / 2, 386);
  }

  function drawTitle(race) {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, 'rgba(6,10,18,0.66)');
    grad.addColorStop(0.55, 'rgba(6,10,18,0.28)');
    grad.addColorStop(1, 'rgba(6,10,18,0.72)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23e';
    ctx.font = `900 27px ${FONT}`;
    ctx.fillText('S L I P S T R E A M   R I D G E', W / 2, 92);
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 92px ${FONT}`;
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 10;
    ctx.strokeText('GRAND PRIX', W / 2, 178);
    ctx.fillText('GRAND PRIX', W / 2, 178);
    ctx.font = `600 21px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillText('Six cars. Three laps. One very twisty ridge. Finish first — or finish loudest.', W / 2, 216);
    // How to play.
    panel(ctx, W / 2 - 330, 248, 660, 196, 0.78);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd23e';
    ctx.font = `800 20px ${FONT}`;
    ctx.fillText('HOW TO RACE', W / 2 - 300, 284);
    ctx.fillStyle = '#ffffff';
    ctx.font = `600 19.5px ${FONT}`;
    const lines = [
      '↑ / W  accelerate          ↓ / S  brake & reverse',
      '← → / A D  steer            SPACE  drift (hold into a corner)',
      'Release SPACE with a charged meter for a BOOST.',
      'Brake early for the red-and-white kerbs. Grass is slow —',
      'the ridge does not forgive shortcuts. P pauses, M mutes.',
    ];
    lines.forEach((line, i) => ctx.fillText(line, W / 2 - 300, 318 + i * 26));
    // The field.
    const chipW = 118;
    DRIVERS.forEach((driver, i) => {
      const x = W / 2 - (DRIVERS.length * chipW) / 2 + i * chipW + 6;
      ctx.fillStyle = driver.body;
      roundRect(ctx, x, 470, chipW - 12, 34, 8);
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.72)';
      ctx.font = `800 14.5px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(driver.name, x + (chipW - 12) / 2, 492);
    });
    ctx.textAlign = 'center';
    const pulse = 0.72 + Math.sin(race.time * 4) * 0.28;
    ctx.fillStyle = `rgba(255,210,62,${pulse})`;
    ctx.font = `900 30px ${FONT}`;
    ctx.fillText('PRESS ENTER OR CLICK TO RACE', W / 2, 566);
    if (race.bestText) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = `600 18px ${FONT}`;
      ctx.fillText(race.bestText, W / 2, 602);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = `500 15px ${FONT}`;
    ctx.fillText('Touch: steer and pedals appear on touch screens. Your orange car starts fifth — the podium is earned.', W / 2, 664);
  }

  function drawResults(race) {
    ctx.fillStyle = 'rgba(5,8,14,0.45)';
    ctx.fillRect(0, 0, W, H);
    const pos = race.playerPosition();
    panel(ctx, W / 2 - 330, 108, 660, 452, 0.88);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 54px ${FONT}`;
    ctx.fillText(pos === 1 ? 'YOU WIN!' : `FINISH — P${pos}`, W / 2, 178);
    ctx.font = `600 18px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText(pos === 1 ? 'The ridge is yours. The confetti was budgeted for exactly this.' : 'Full standings — times marked ~ were projected as you crossed the line.', W / 2, 208);
    const rows = race.results || [];
    rows.forEach((row, i) => {
      const y = 240 + i * 44;
      if (row.driver === 0) {
        ctx.fillStyle = 'rgba(255,122,26,0.25)';
        roundRect(ctx, W / 2 - 306, y - 27, 612, 38, 8);
        ctx.fill();
      }
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffd23e';
      ctx.font = `900 22px ${FONT}`;
      ctx.fillText(`${i + 1}`, W / 2 - 292, y);
      ctx.fillStyle = DRIVERS[row.driver].body;
      roundRect(ctx, W / 2 - 258, y - 19, 26, 18, 4);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 20px ${FONT}`;
      ctx.fillText(row.name, W / 2 - 218, y);
      ctx.textAlign = 'right';
      ctx.font = `500 19px ${MONO}`;
      ctx.fillText(`${formatTime(row.time)}${row.projected ? ' ~' : ''}`, W / 2 + 118, y);
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.font = `500 15px ${MONO}`;
      ctx.fillText(`best ${formatTime(row.bestLap)}`, W / 2 + 296, y);
    });
    const pulse = 0.72 + Math.sin(race.time * 4) * 0.28;
    ctx.fillStyle = `rgba(255,210,62,${pulse})`;
    ctx.font = `900 24px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('PRESS ENTER OR CLICK TO RACE AGAIN', W / 2, 528);
  }

  function drawTouch(race, touchMode) {
    if (!touchMode || race.screen === SCREEN_TITLE) return;
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    const zones = [
      [36, H - 120, 84, 84, '◀'],
      [140, H - 120, 84, 84, '▶'],
      [W - 120, H - 120, 84, 84, 'GAS'],
      [W - 224, H - 120, 84, 84, 'BRK'],
      [W / 2 - 52, H - 104, 104, 62, 'DRIFT'],
    ];
    ctx.font = `900 24px ${FONT}`;
    ctx.textAlign = 'center';
    for (const [x, y, w, h, label] of zones) {
      roundRect(ctx, x, y, w, h, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(label, x + w / 2, y + h / 2 + 8);
      ctx.fillStyle = 'rgba(255,255,255,0.13)';
    }
  }

  return {
    draw(race, touchMode) {
      ctx.clearRect(0, 0, W, H);
      drawWorld(race);
      if (race.screen === SCREEN_TITLE) {
        drawTitle(race);
        return;
      }
      drawHud(race);
      if (race.screen === SCREEN_COUNTDOWN) drawCountdown(race);
      if (race.screen === SCREEN_FINISHED) drawResults(race);
      if (race.paused) {
        ctx.fillStyle = 'rgba(5,8,14,0.55)';
        ctx.fillRect(0, 0, W, H);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 54px ${FONT}`;
        ctx.fillText('PAUSED', W / 2, H / 2);
        ctx.font = `600 20px ${FONT}`;
        ctx.fillText('P or Esc to resume', W / 2, H / 2 + 40);
      }
      drawTouch(race, touchMode);
    },
  };
}
