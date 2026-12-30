// Sons et musique, entièrement synthétisés.
import { store } from './store.js';

let ctx, out, fx, tune, hum, noise;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

/** À appeler depuis un geste : les navigateurs l'exigent. */
export function wake() {
  if (ctx) { if (ctx.state !== 'running') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  out = ctx.createDynamicsCompressor();
  out.connect(ctx.destination);
  fx = ctx.createGain(); tune = ctx.createGain();
  fx.connect(out); tune.connect(out);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  // Moteur du joueur : deux scies désaccordées dans un filtre.
  const gain = ctx.createGain(), filter = ctx.createBiquadFilter();
  gain.gain.value = 0; filter.type = 'lowpass'; filter.frequency.value = 300; filter.Q.value = 5;
  const osc = [0, 7].map((c) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 55; o.detune.value = c; o.connect(filter); o.start(); return o; });
  filter.connect(gain).connect(fx);
  hum = { gain, filter, osc };
  levels();
  next = ctx.currentTime + 0.1;
  setInterval(schedule, 60);
}

export function levels() {
  if (!ctx) return;
  fx.gain.setTargetAtTime(store.sound ? 0.8 : 0, ctx.currentTime, 0.03);
  tune.gain.setTargetAtTime(store.music ? 0.5 : 0, ctx.currentTime, 0.1);
}
export const sleep = () => ctx?.suspend();

function tone(dest, { f, to = f, type = 'square', at = 0, len = 0.1, vol = 0.2, cut = 6000 }) {
  const t = Math.max(ctx.currentTime, at || ctx.currentTime);
  const o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createBiquadFilter();
  o.type = type; l.type = 'lowpass'; l.frequency.setValueAtTime(cut, t); l.frequency.exponentialRampToValueAtTime(Math.max(80, cut * 0.3), t + len);
  o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(l).connect(g).connect(dest); o.start(t); o.stop(t + len + 0.02);
}
function hiss(dest, { at = 0, len = 0.2, vol = 0.3, type = 'lowpass', from = 4000, to = 200 }) {
  const t = Math.max(ctx.currentTime, at || ctx.currentTime);
  const s = ctx.createBufferSource(), g = ctx.createGain(), l = ctx.createBiquadFilter();
  s.buffer = noise; l.type = type; l.frequency.setValueAtTime(from, t); l.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(l).connect(g).connect(dest); s.start(t, Math.random() * 0.5); s.stop(t + len);
}

const SOUNDS = {
  turn: () => tone(fx, { f: 520, to: 260, len: 0.07, vol: 0.09, cut: 2600 }),
  boost: () => hiss(fx, { type: 'bandpass', from: 500, to: 3800, len: 0.35, vol: 0.35 }),
  graze: () => tone(fx, { f: 2100, to: 2600, type: 'triangle', len: 0.03, vol: 0.05 }),
  crash: () => { hiss(fx, { len: 0.9, vol: 0.7, from: 5200, to: 90 }); tone(fx, { f: 170, to: 28, type: 'sine', len: 0.7, vol: 0.7 }); },
  far: () => { hiss(fx, { len: 0.6, vol: 0.4, from: 3200, to: 120 }); tone(fx, { f: 120, to: 32, type: 'sine', len: 0.45, vol: 0.4 }); },
  bomb: () => tone(fx, { f: 180, to: 420, type: 'triangle', len: 0.16, vol: 0.25 }),
  blast: () => { hiss(fx, { len: 0.7, vol: 0.5, from: 3000, to: 80 }); tone(fx, { f: 110, to: 30, type: 'sine', len: 0.6, vol: 0.6 }); tone(fx, { f: 880, to: 110, type: 'sawtooth', len: 0.3, vol: 0.08 }); },
  shot: () => { tone(fx, { f: 1500, to: 160, type: 'sawtooth', len: 0.18, vol: 0.14 }); hiss(fx, { len: 0.2, vol: 0.2, from: 6000, to: 900 }); },
  take: () => [69, 74, 81].forEach((m, i) => tone(fx, { f: hz(m), at: ctx.currentTime + i * 0.05, len: 0.12, vol: 0.1, type: 'triangle' })),
  move: () => tone(fx, { f: 330, to: 340, len: 0.04, vol: 0.08, cut: 2000 }),
  pick: () => { tone(fx, { f: 392, len: 0.08, vol: 0.12 }); tone(fx, { f: 587, at: ctx.currentTime + 0.07, len: 0.16, vol: 0.12 }); },
  dive: () => hiss(fx, { type: 'bandpass', from: 200, to: 2400, len: 1.1, vol: 0.4 }),
  count: () => tone(fx, { f: 294, len: 0.14, vol: 0.18, cut: 3000 }),
  go: () => tone(fx, { f: 587, len: 0.4, vol: 0.2, cut: 5000 }),
  win: () => [62, 66, 69, 76].forEach((m, i) => tone(fx, { f: hz(m), at: ctx.currentTime + i * 0.09, len: 0.4, vol: 0.13 })),
  lose: () => [59, 55, 52].forEach((m, i) => tone(fx, { f: hz(m), at: ctx.currentTime + i * 0.13, len: 0.5, vol: 0.13, type: 'sawtooth', cut: 1500 })),
};
export const play = (name) => { if (ctx?.state === 'running') SOUNDS[name](); };

export function engine(on, boosting) {
  if (!ctx) return;
  const t = ctx.currentTime;
  hum.gain.gain.setTargetAtTime(on ? (boosting ? 0.13 : 0.075) : 0, t, 0.06);
  hum.filter.frequency.setTargetAtTime(boosting ? 1300 : 380, t, 0.08);
  for (const o of hum.osc) o.frequency.setTargetAtTime(boosting ? 98 : 62, t, 0.1);
}

// Musique : boucle de huit mesures à 124 bpm. L'accueil n'en joue que la nappe et l'arpège.
let next = 0, beat = 0, intense = false;
export const drive = (on) => { intense = on; };
const ROOTS = [40, 40, 43, 38, 40, 40, 45, 47];
const BASS = [0, null, 0, 12, null, 0, null, 7, 0, null, 10, null, 0, 12, null, 7];
const ARP = [0, 7, 14, 10, 7, 15, 12, 7];
function schedule() {
  if (ctx.state !== 'running') return;
  const s16 = 60 / 124 / 4;
  if (next < ctx.currentTime - 0.3) next = ctx.currentTime + 0.05;
  while (next < ctx.currentTime + 0.18) {
    const s = beat % 16, bar = (beat >> 4) % 8, root = ROOTS[bar];
    if (store.music) {
      if (intense) {
        if (s % 4 === 0) tone(tune, { f: 150, to: 42, type: 'sine', at: next, len: 0.2, vol: 0.75 });
        if (s % 8 === 4) hiss(tune, { at: next, len: 0.14, vol: 0.22, type: 'bandpass', from: 2400, to: 1200 });
        if (s % 2) hiss(tune, { at: next, len: 0.04, vol: 0.09, type: 'highpass', from: 8000, to: 9000 });
        if (BASS[s] !== null) tone(tune, { f: hz(root - 12 + BASS[s]), type: 'sawtooth', at: next, len: 0.17, vol: 0.34, cut: 700 + 500 * Math.sin(beat / 40) });
      }
      if (intense ? bar > 3 || s % 2 === 0 : s % 2 === 0) tone(tune, { f: hz(root + 24 + ARP[(beat + bar) % 8]), at: next, len: 0.13, vol: intense ? 0.06 : 0.05, cut: 2200 });
      if (s === 0) for (const n of [12, 19, 26]) tone(tune, { f: hz(root + n), type: 'sawtooth', at: next, len: s16 * 16, vol: 0.05, cut: 1100 });
    }
    next += s16; beat++;
  }
}
