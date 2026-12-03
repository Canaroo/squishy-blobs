// Tiny synth + sample player. Every squish, boing and giggle is generated on the fly,
// so the only audio files are the Kenney CC0 samples in assets/kenney/sounds.

let ctx = null;
let master = null;
let noiseBuf = null;
let muted = false;
const samples = {};
const last = {};

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.7;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    for (const name of ['coin', 'jump', 'land', 'fall']) loadSample(name);
  }
  if (ctx.state === 'suspended') ctx.resume();
}

export function setMuted(m) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.7;
}
export const isMuted = () => muted;

async function loadSample(name) {
  try {
    const res = await fetch(`assets/kenney/sounds/${name}.mp3`);
    samples[name] = await ctx.decodeAudioData(await res.arrayBuffer());
  } catch { /* sounds are optional */ }
}

// Stops the same sound stacking up dozens of times in one frame.
function gate(name, ms = 45) {
  if (!ctx || muted) return false;
  const now = performance.now();
  if (last[name] && now - last[name] < ms) return false;
  last[name] = now;
  return true;
}

function osc(type, f0, f1, t0, dur, vol, out = master) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(out);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
  return o;
}

function noise(t0, dur, vol, type, f0, f1, q = 1) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t0);
  f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(f).connect(g).connect(master);
  s.start(t0, Math.random() * 0.5);
  s.stop(t0 + dur + 0.02);
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export const sfx = {
  sample(name, rate = 1, vol = 0.6) {
    if (!gate('s' + name, 60) || !samples[name]) return;
    const s = ctx.createBufferSource();
    s.buffer = samples[name];
    s.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = vol;
    s.connect(g).connect(master);
    s.start();
  },
  // Wet, generic squish: a filtered noise smear plus a soft falling blip.
  squish(p = 1, v = 0.5) {
    if (!gate('squish')) return;
    const t = ctx.currentTime;
    v = clamp(v, 0.05, 1);
    noise(t, 0.16, 0.35 * v, 'bandpass', 1400 * p, 300 * p, 3);
    osc('sine', 420 * p, 140 * p, t, 0.14, 0.4 * v);
  },
  // Jelly "blub": quick pitch drop like a water drop.
  blub(p = 1, v = 0.6) {
    if (!gate('blub')) return;
    const t = ctx.currentTime;
    osc('sine', 260 * p, 900 * p, t, 0.05, 0.35 * v);
    osc('sine', 900 * p, 180 * p, t + 0.04, 0.16, 0.4 * v);
  },
  boing(p = 1, v = 0.6) {
    if (!gate('boing', 80)) return;
    const t = ctx.currentTime;
    const o = osc('triangle', 140 * p, 520 * p, t, 0.45, 0.35 * clamp(v, 0.1, 1));
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = 18;
    lg.gain.value = 40 * p;
    lfo.connect(lg).connect(o.frequency);
    lfo.start(t);
    lfo.stop(t + 0.5);
  },
  pop(p = 1, v = 0.6) {
    if (!gate('pop')) return;
    const t = ctx.currentTime;
    osc('sine', 500 * p, 1400 * p, t, 0.07, 0.5 * v);
    noise(t, 0.05, 0.2 * v, 'highpass', 2000, 4000);
  },
  thud(p = 1, v = 0.6) {
    if (!gate('thud', 70)) return;
    const t = ctx.currentTime;
    osc('sine', 150 * p, 45 * p, t, 0.22, 0.6 * clamp(v, 0.1, 1));
    noise(t, 0.08, 0.15 * v, 'lowpass', 600, 200);
  },
  tinkle(p = 1, v = 0.5) {
    if (!gate('tinkle', 60)) return;
    const t = ctx.currentTime;
    const base = 1400 * p;
    for (let i = 0; i < 3; i++) {
      const f = base * [1, 1.5, 2.01, 2.67][Math.floor(Math.random() * 4)];
      osc('triangle', f, f * 0.98, t + i * 0.045, 0.35, 0.16 * v);
    }
  },
  squeak(p = 1, v = 0.5) {
    if (!gate('squeak', 60)) return;
    const t = ctx.currentTime;
    osc('square', 500 * p, 900 * p, t, 0.12, 0.08 * v);
    osc('sine', 700 * p, 1300 * p, t, 0.14, 0.25 * v);
  },
  pfft(dur = 1) {
    if (!gate('pfft', 300)) return;
    const t = ctx.currentTime;
    noise(t, dur, 0.35, 'bandpass', 900, 250, 0.8);
    osc('sawtooth', 120, 60, t, dur, 0.05);
  },
  giggle(p = 1) {
    if (!gate('giggle', 400)) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 5; i++) {
      const f = (620 + Math.random() * 160) * p;
      osc('sine', f, f * 1.25, t + i * 0.085, 0.07, 0.22);
    }
  },
  schlorp(p = 1) {
    if (!gate('schlorp', 150)) return;
    const t = ctx.currentTime;
    noise(t, 0.22, 0.3, 'bandpass', 300 * p, 1600 * p, 4);
    osc('sine', 120 * p, 500 * p, t, 0.2, 0.3);
  },
  rip() {
    if (!gate('rip', 90)) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 6; i++) noise(t + i * 0.03, 0.05, 0.25, 'highpass', 2500 + Math.random() * 2000, 1800, 1);
  },
  fanfare() {
    if (!gate('fanfare', 500)) return;
    const t = ctx.currentTime;
    [523, 659, 784, 1047].forEach((f, i) => osc('triangle', f, f, t + i * 0.08, 0.35, 0.18));
    osc('sine', 1047, 1047, t + 0.32, 0.6, 0.12);
  },
  chomp(p = 1) {
    if (!gate('chomp', 110)) return;
    const t = ctx.currentTime;
    noise(t, 0.07, 0.3, 'bandpass', 900 * p, 500 * p, 2);
    osc('sine', 300 * p, 160 * p, t, 0.08, 0.3);
  },
  yawn(p = 1) {
    if (!gate('yawn', 1500)) return;
    const t = ctx.currentTime;
    osc('sine', 420 * p, 520 * p, t, 0.35, 0.18);
    osc('sine', 520 * p, 220 * p, t + 0.3, 0.7, 0.2);
    noise(t, 0.9, 0.05, 'lowpass', 900, 300);
  },
  snore(p = 1) {
    if (!gate('snore', 1200)) return;
    const t = ctx.currentTime;
    noise(t, 0.9, 0.08, 'lowpass', 260 * p, 120 * p, 3);
    osc('sine', 90 * p, 70 * p, t, 0.9, 0.06);
  },
  rumble() {
    if (!gate('rumble', 2500)) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 3; i++) osc('sine', 70 + Math.random() * 20, 50, t + i * 0.13, 0.16, 0.35);
  },
  bleh(p = 1) {
    if (!gate('bleh', 400)) return;
    const t = ctx.currentTime;
    osc('sawtooth', 260 * p, 150 * p, t, 0.35, 0.07);
    osc('square', 180 * p, 120 * p, t, 0.35, 0.04);
  },
  aww(p = 1) {
    if (!gate('aww', 800)) return;
    const t = ctx.currentTime;
    osc('triangle', 520 * p, 330 * p, t, 0.6, 0.18);
  },
  chime() {
    if (!gate('chime', 600)) return;
    const t = ctx.currentTime;
    [880, 1175].forEach((f, i) => osc('sine', f, f, t + i * 0.12, 0.5, 0.15));
  },
  zap() {
    if (!gate('zap', 150)) return;
    const t = ctx.currentTime;
    osc('sawtooth', 1800, 300, t, 0.25, 0.06);
    osc('sine', 2400, 900, t, 0.22, 0.12);
    noise(t, 0.25, 0.12, 'highpass', 3000, 6000);
  },
  // Shivering "brrr" after thawing out.
  brr(p = 1) {
    if (!gate('brr', 600)) return;
    const t = ctx.currentTime;
    const o = osc('square', 220 * p, 200 * p, t, 0.6, 0.05);
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = 28;
    lg.gain.value = 40;
    lfo.connect(lg).connect(o.frequency);
    lfo.start(t);
    lfo.stop(t + 0.65);
  },
  whoosh() {
    if (!gate('whoosh', 150)) return;
    noise(ctx.currentTime, 0.35, 0.18, 'bandpass', 400, 1800, 1.5);
  },
};

// Short buzz on phones that support it (Android). iOS ignores it.
export function buzz(ms = 8) {
  if (muted) return;
  try { navigator.vibrate?.(ms); } catch { /* not supported */ }
}
