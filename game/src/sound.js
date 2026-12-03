// All sound is synthesised with WebAudio — an engine whose pitch follows the player's
// speed, a skid hiss while any nearby car drifts, beeps for the countdown and a small
// jingle at the finish. Nothing loads; the context opens on the first user gesture, and
// every call is safe before that (the game simply stays silent).

export function createSound() {
  let ctx = null;
  let engineOsc = null;
  let engineSub = null;
  let engineGain = null;
  let skidGain = null;
  let muted = false;

  function open() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    ctx = new AudioCtor();
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineSub = ctx.createOscillator();
    engineSub.type = 'square';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 640;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(filter);
    engineSub.connect(filter);
    filter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
    engineSub.start();
    // Skid: looped noise through a band-pass, silent until a car slides.
    const noiseLen = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLen; i += 1) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1900;
    band.Q.value = 0.8;
    skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    noise.connect(band);
    band.connect(skidGain);
    skidGain.connect(ctx.destination);
    noise.start();
  }

  function beep(freq, seconds, when = 0, type = 'sine', gain = 0.16) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(gain, ctx.currentTime + when);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + when + seconds);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(ctx.currentTime + when);
    osc.stop(ctx.currentTime + when + seconds + 0.02);
  }

  return {
    open,
    /** Per-frame: engine voice from the player's car, skid from the loudest slide. */
    update(player, skidAmount, racing) {
      if (!ctx) return;
      const speedRatio = Math.min(1, Math.abs(player.speed) / 640);
      const rpm = 55 + speedRatio * 165 + (player.boostTime > 0 ? 26 : 0);
      engineOsc.frequency.value = rpm;
      engineSub.frequency.value = rpm / 2;
      const target = muted || !racing ? 0 : 0.05 + speedRatio * 0.05;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      skidGain.gain.setTargetAtTime(muted ? 0 : skidAmount * 0.11, ctx.currentTime, 0.05);
    },
    countBeep(final) {
      beep(final ? 880 : 440, final ? 0.42 : 0.16, 0, 'square', 0.12);
    },
    lapJingle() {
      beep(660, 0.1, 0, 'triangle', 0.12);
      beep(990, 0.16, 0.09, 'triangle', 0.12);
    },
    finishJingle() {
      [523, 659, 784, 1047].forEach((freq, i) => beep(freq, 0.24, i * 0.11, 'triangle', 0.14));
    },
    thud() {
      beep(72, 0.14, 0, 'sine', 0.3);
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    get muted() {
      return muted;
    },
  };
}
