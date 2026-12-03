// Every sound is synthesised with WebAudio: no audio files, no network.
// An engine hum that follows speed, countdown beeps, a boost whoosh and a
// finish fanfare. The context only starts on a real gesture, so a silent
// screenshot run never throws.
export function createSound() {
  const sound = {
    ctx: null,
    master: null,
    engineOsc: null,
    engineOsc2: null,
    engineGain: null,
    noiseBuffer: null,
    muted: false,
    started: false,
  };
  return sound;
}

function ensureContext(sound) {
  if (sound.ctx) return true;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    sound.ctx = new Ctx();
    sound.master = sound.ctx.createGain();
    sound.master.gain.value = 0.5;
    sound.master.connect(sound.ctx.destination);
    // Engine: two detuned saws through a low-pass, pitched by speed.
    sound.engineOsc = sound.ctx.createOscillator();
    sound.engineOsc.type = 'sawtooth';
    sound.engineOsc2 = sound.ctx.createOscillator();
    sound.engineOsc2.type = 'square';
    const filter = sound.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    sound.engineGain = sound.ctx.createGain();
    sound.engineGain.gain.value = 0;
    sound.engineOsc.connect(filter);
    sound.engineOsc2.connect(filter);
    filter.connect(sound.engineGain);
    sound.engineGain.connect(sound.master);
    sound.engineOsc.start();
    sound.engineOsc2.start();
    // White noise, reused by the boost whoosh.
    const len = sound.ctx.sampleRate;
    sound.noiseBuffer = sound.ctx.createBuffer(1, len, sound.ctx.sampleRate);
    const data = sound.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    sound.started = true;
    return true;
  } catch {
    return false;
  }
}

export function unlockSound(sound) {
  if (!ensureContext(sound)) return;
  if (sound.ctx.state === 'suspended') {
    sound.ctx.resume().catch(() => {});
  }
}

export function setMuted(sound, muted) {
  sound.muted = muted;
  if (sound.master) sound.master.gain.value = muted ? 0 : 0.5;
}

export function updateEngineSound(sound, speed, boosting, racing) {
  if (!sound.started || sound.muted) {
    if (sound.engineGain) sound.engineGain.gain.value = 0;
    return;
  }
  const t = sound.ctx.currentTime;
  const base = 55 + (speed / 650) * 165;
  sound.engineOsc.frequency.setTargetAtTime(base, t, 0.05);
  sound.engineOsc2.frequency.setTargetAtTime(base * 1.5 + 3, t, 0.05);
  const gain = racing ? 0.05 + (speed / 650) * 0.075 + (boosting ? 0.03 : 0) : 0;
  sound.engineGain.gain.setTargetAtTime(gain, t, 0.08);
}

export function playBeep(sound, frequency = 440, duration = 0.14) {
  if (!sound.started || sound.muted) return;
  try {
    const osc = sound.ctx.createOscillator();
    const gain = sound.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.25, sound.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, sound.ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(sound.master);
    osc.start();
    osc.stop(sound.ctx.currentTime + duration);
  } catch { /* sound is decoration; never break the game */ }
}

export function playWhoosh(sound) {
  if (!sound.started || sound.muted || !sound.noiseBuffer) return;
  try {
    const src = sound.ctx.createBufferSource();
    src.buffer = sound.noiseBuffer;
    const filter = sound.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(400, sound.ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(2400, sound.ctx.currentTime + 0.4);
    const gain = sound.ctx.createGain();
    gain.gain.setValueAtTime(0.3, sound.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, sound.ctx.currentTime + 0.5);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(sound.master);
    src.start();
    src.stop(sound.ctx.currentTime + 0.5);
  } catch { /* sound is decoration; never break the game */ }
}

export function playFanfare(sound) {
  if (!sound.started || sound.muted) return;
  const notes = [523, 659, 784, 1047, 784, 1047];
  notes.forEach((freq, i) => {
    window.setTimeout(() => playBeep(sound, freq, 0.22), i * 130);
  });
}
