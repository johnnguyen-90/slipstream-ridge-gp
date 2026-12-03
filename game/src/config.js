// Slipstream Ridge GP — every constant the game runs on, in one place.
// Distances are world units (about a tenth of a metre each at the speeds the HUD shows);
// times are seconds. The renderer draws a 1280x720 stage and scales it to the window.

export const VIEW = { width: 1280, height: 720 };

/** The fixed step the whole simulation advances in; rendering never changes it. */
export const STEP = 1 / 60;

export const RACE = {
  laps: 3,
  cars: 6,
  countdownSeconds: 3.2,
  /** How long the results screen keeps simulating the field behind the panel. */
  finishWatchSeconds: 25,
};

export const CAR = {
  radius: 17,
  length: 44,
  width: 22,
  accel: 340,
  brake: 520,
  reverseMax: 90,
  /** Top speed on tarmac before per-car skill and rubber-banding scale it. */
  topSpeed: 640,
  drag: 0.55,
  rollingDrag: 26,
  /** Lateral grip: how fast sideways slide dies out, per second. Higher grips harder. */
  grip: 8.5,
  driftGrip: 2.1,
  /** Steering lock in radians at parking speed, shrinking as speed rises. */
  steerLock: 0.62,
  wheelBase: 30,
  /** Drift: charge gained per second of clean (on-track) drifting. */
  boostChargeRate: 0.55,
  boostMinCharge: 0.3,
  boostAccel: 430,
  boostSecondsPerCharge: 1.35,
  grassDrag: 190,
  grassGrip: 4.2,
  grassTopSpeed: 240,
};

/** The circuit's control points, driven clockwise (screen y grows downward). */
export const TRACK_POINTS = [
  [0, 0], [700, -60], [1300, 40], [1750, 320],
  [1620, 800], [1850, 1150],
  [1500, 1560], [900, 1480],
  [620, 1850], [120, 1780],
  [-380, 1500], [-560, 950],
  [-420, 480], [-480, 60],
];

export const TRACK = {
  halfWidth: 78,
  sampleSpacing: 5,
  kerbCurvature: 0.0016,
};

/** Driver names and paint, player first. Paints are body, roof stripe, and glow. */
export const DRIVERS = [
  { name: 'YOU', body: '#ff7a1a', stripe: '#ffffff', dark: '#8a3c00' },
  { name: 'VESK', body: '#2e9bff', stripe: '#dff2ff', dark: '#0d4a7a' },
  { name: 'JUNO', body: '#ffd23e', stripe: '#3a2c00', dark: '#8a6d00' },
  { name: 'TALO', body: '#37d67a', stripe: '#063d1e', dark: '#0f6b34' },
  { name: 'RHEA', body: '#ff4d6d', stripe: '#ffe3ea', dark: '#7d1229' },
  { name: 'MARLOWE', body: '#b78bff', stripe: '#2c1454', dark: '#4c2a85' },
];

/** Per-AI-driver skill: top-speed factor and steering calm. The player is 1. */
export const AI_SKILL = [1, 0.965, 0.945, 0.93, 0.915, 0.9];

export const BEST_KEY = 'slipstream-ridge-best';
