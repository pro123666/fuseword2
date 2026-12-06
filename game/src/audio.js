/**
 * audio.js — all sound is synthesised with WebAudio; the game ships zero audio files.
 *
 * That keeps the bundle at one HTML file and removes any chance of a network request being counted
 * against us. Browsers refuse to start an AudioContext before a gesture, so `unlock()` is called
 * from the first tap/keypress and every play() is a no-op until then.
 */

let ctx = null;
let master = null;
let muted = false;

export function isMuted() {
  return muted;
}

export function setMuted(next) {
  muted = !!next;
  if (master) master.gain.value = muted ? 0 : 0.5;
}

export function unlock() {
  if (ctx) {
    if (ctx.state === "suspended") ctx.resume();
    return;
  }
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return;
  ctx = new Ctor();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
}

function tone({ freq, dur = 0.12, type = "sine", gain = 0.35, at = 0, slide = 0 }) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(env);
  env.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

/** Rising arpeggio that climbs with the combo: the higher the chain, the higher the pitch. */
export function sfxSolve(combo = 1) {
  const step = Math.min(10, Math.max(1, combo));
  const root = 392 * Math.pow(2, (step - 1) / 12);
  tone({ freq: root, dur: 0.1, type: "triangle", gain: 0.3 });
  tone({ freq: root * 1.5, dur: 0.12, type: "triangle", gain: 0.24, at: 0.06 });
  if (combo >= 3) tone({ freq: root * 2, dur: 0.14, type: "sine", gain: 0.2, at: 0.12 });
}

export function sfxWrong() {
  tone({ freq: 200, dur: 0.16, type: "sawtooth", gain: 0.22, slide: -90 });
}

export function sfxTile() {
  tone({ freq: 620, dur: 0.045, type: "square", gain: 0.12 });
}

export function sfxHint() {
  tone({ freq: 520, dur: 0.08, type: "sine", gain: 0.16 });
  tone({ freq: 700, dur: 0.1, type: "sine", gain: 0.14, at: 0.07 });
}

export function sfxLevel() {
  [523, 659, 784, 1046].forEach((f, i) => tone({ freq: f, dur: 0.16, type: "triangle", gain: 0.22, at: i * 0.08 }));
}

export function sfxBadge() {
  [784, 988, 1318].forEach((f, i) => tone({ freq: f, dur: 0.2, type: "sine", gain: 0.2, at: i * 0.1 }));
}

export function sfxTick() {
  tone({ freq: 880, dur: 0.03, type: "square", gain: 0.08 });
}

export function sfxOver() {
  [392, 330, 262].forEach((f, i) => tone({ freq: f, dur: 0.26, type: "sawtooth", gain: 0.2, at: i * 0.12 }));
}
