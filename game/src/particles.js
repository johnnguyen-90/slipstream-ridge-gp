// One pooled particle list for the whole field: tyre smoke from drifts, sparks from
// contact, grass clippings off the racing line and confetti at the finish. Particles live
// in world space and are drawn by the renderer between the track and the cars.

const MAX = 900;

export function createParticles(random) {
  const list = [];
  function spawn(kind, x, y, vx, vy, life, size) {
    if (list.length >= MAX) list.shift();
    list.push({ kind, x, y, vx, vy, life, maxLife: life, size, spin: random.range(-2, 2) });
  }
  return {
    list,
    /** A puff of tyre smoke at a drifting car's rear wheels. */
    smoke(x, y, strength) {
      if (random.chance(0.75)) {
        spawn('smoke', x + random.range(-7, 7), y + random.range(-7, 7),
          random.range(-14, 14), random.range(-14, 14), random.range(0.5, 1.05) * strength, random.range(7, 13));
      }
    },
    sparks(x, y) {
      for (let i = 0; i < 7; i += 1) {
        const a = random.range(0, Math.PI * 2);
        const v = random.range(60, 240);
        spawn('spark', x, y, Math.cos(a) * v, Math.sin(a) * v, random.range(0.18, 0.4), random.range(1.5, 3));
      }
    },
    grass(x, y) {
      if (random.chance(0.6)) {
        spawn('grass', x + random.range(-8, 8), y + random.range(-8, 8),
          random.range(-40, 40), random.range(-60, -5), random.range(0.3, 0.6), random.range(2, 4.5));
      }
    },
    confetti(x, y) {
      for (let i = 0; i < 90; i += 1) {
        const a = random.range(0, Math.PI * 2);
        const v = random.range(40, 330);
        spawn('confetti', x, y, Math.cos(a) * v, Math.sin(a) * v - 120, random.range(0.8, 1.7), random.range(3, 6));
      }
    },
    step(dt) {
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const p = list[i];
        p.life -= dt;
        if (p.life <= 0) {
          list.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.kind === 'smoke') {
          p.size += 15 * dt;
          p.vx *= 0.98;
          p.vy *= 0.98;
        } else if (p.kind === 'confetti' || p.kind === 'grass') {
          p.vy += 260 * dt;
          p.vx *= 0.99;
        } else if (p.kind === 'spark') {
          p.vx *= 0.92;
          p.vy *= 0.92;
        }
      }
    },
    clear() {
      list.length = 0;
    },
  };
}
