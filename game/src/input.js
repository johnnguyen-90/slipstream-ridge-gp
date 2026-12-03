// Keyboard, mouse and touch input. The race reads one plain input object per step —
// { throttle, brake, steer, drift } — plus edge-triggered actions (confirm, pause, mute)
// the screens consume. Touch zones appear only on touch devices and mirror the keys.

export const ACTION_CONFIRM = 'confirm';
export const ACTION_PAUSE = 'pause';
export const ACTION_MUTE = 'mute';

const KEYS = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  drift: ['Space', 'ShiftLeft', 'ShiftRight'],
};

export function createInput(canvas) {
  const held = new Set();
  const actions = [];
  const touch = { left: false, right: false, gas: false, brake: false, drift: false };
  let touchSeen = false;

  const press = (code) => {
    if (KEYS.up.includes(code) || KEYS.down.includes(code) || KEYS.left.includes(code) || KEYS.right.includes(code) || code === 'Space') return true;
    return false;
  };
  window.addEventListener('keydown', (event) => {
    if (press(event.code)) event.preventDefault();
    if (event.repeat) return;
    held.add(event.code);
    if (event.code === 'Enter' || event.code === 'Space') actions.push(ACTION_CONFIRM);
    if (event.code === 'KeyP' || event.code === 'Escape') actions.push(ACTION_PAUSE);
    if (event.code === 'KeyM') actions.push(ACTION_MUTE);
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());
  canvas.addEventListener('pointerdown', () => actions.push(ACTION_CONFIRM));

  // Touch zones: steer on the left half's lower corners, pedals on the right.
  const zoneFor = (x, y, w, h) => {
    if (y < h * 0.55) return null;
    if (x < w * 0.22) return 'left';
    if (x < w * 0.44) return 'right';
    if (x > w * 0.86) return 'gas';
    if (x > w * 0.64) return 'brake';
    return 'drift';
  };
  const pointers = new Map();
  const applyPointers = () => {
    touch.left = touch.right = touch.gas = touch.brake = touch.drift = false;
    for (const zone of pointers.values()) if (zone) touch[zone] = true;
  };
  canvas.addEventListener('pointerdown', (event) => {
    touchSeen = true;
    const rect = canvas.getBoundingClientRect();
    pointers.set(event.pointerId, zoneFor(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height));
    applyPointers();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!pointers.has(event.pointerId)) return;
    const rect = canvas.getBoundingClientRect();
    pointers.set(event.pointerId, zoneFor(event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height));
    applyPointers();
  });
  const release = (event) => {
    pointers.delete(event.pointerId);
    applyPointers();
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  const anyHeld = (codes) => codes.some((code) => held.has(code));
  return {
    /** The driving input for this step. */
    drive() {
      return {
        throttle: anyHeld(KEYS.up) || touch.gas ? 1 : 0,
        brake: anyHeld(KEYS.down) || touch.brake ? 1 : 0,
        steer: (anyHeld(KEYS.left) || touch.left ? -1 : 0) + (anyHeld(KEYS.right) || touch.right ? 1 : 0),
        drift: anyHeld(KEYS.drift) || touch.drift,
      };
    },
    /** Pop the next queued action, or null. */
    takeAction() {
      return actions.length > 0 ? actions.shift() : null;
    },
    get touchMode() {
      return touchSeen;
    },
  };
}
