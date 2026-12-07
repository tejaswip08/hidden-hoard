/**
 * Hidden Hoard audio, all synthesized live with the Web Audio API: no audio files to download.
 *  - one-shot sound effects (play)
 *  - forest ambience that follows the time of day (setDayPhase)
 *  - a gentle looping background tune, which turns tense while the witch chases you (setTense)
 * Audio starts on the first user gesture (browser autoplay rules). Mute is remembered.
 */
import type { DayPhase } from './three/daycycle';

export type Sfx = 'click' | 'open' | 'close' | 'step' | 'stepRun' | 'splash' | 'swim' | 'dig' | 'treasure' | 'decoy'
  | 'empty' | 'coin' | 'potion' | 'heal' | 'hurt' | 'witch' | 'witchWake' | 'witchLaugh' | 'bolt' | 'boom' | 'sell'
  | 'fail' | 'whoosh' | 'drink' | 'start' | 'wow' | 'poof' | 'door' | 'snore' | 'defeat' | 'sparkle' | 'heartbeat'
  | 'steal' | 'magic';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;   // everything
let sfxBus: GainNode | null = null;   // effects
let ambBus: GainNode | null = null;   // ambience
let musBus: GainNode | null = null;   // music
let out: AudioNode | null = null;     // where tone()/noise() currently connect
let noiseBuf: AudioBuffer | null = null;
let muted = (() => { try { return localStorage.getItem('hh-muted') === '1'; } catch { return false; } })();
const listeners = new Set<(m: boolean) => void>();
let phase: DayPhase = 'afternoon';
let tense = false;
let indoors = false;
let started = false;

const MASTER = 0.6;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = muted ? 0 : MASTER; master.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 1; sfxBus.connect(master);
  ambBus = ctx.createGain(); ambBus.gain.value = 0.9; ambBus.connect(master);
  musBus = ctx.createGain(); musBus.gain.value = 0; musBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}

/** unlock audio on the first tap/key anywhere */
export function initSfx() {
  const unlock = () => {
    const c = ensure();
    if (!c) return;
    if (c.state === 'suspended') void c.resume();
    if (!started) { started = true; startAmbient(); startMusic(); musBus!.gain.setTargetAtTime(0.32, c.currentTime, 2); }
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend(); else void ctx.resume();
  });
}

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try { localStorage.setItem('hh-muted', m ? '1' : '0'); } catch { /* ignore */ }
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : MASTER, ctx.currentTime, 0.05);
  listeners.forEach((f) => f(m));
}
export function onMuteChange(f: (m: boolean) => void) { listeners.add(f); return () => { listeners.delete(f); }; }
export function setDayPhase(p: DayPhase) { phase = p; }
/** the witch is chasing: the music turns tense */
export function setTense(t: boolean) { tense = t; }
/** inside the cottage: the outdoors goes muffled and quiet */
export function setIndoors(i: boolean) {
  indoors = i;
  if (ambBus && ctx) ambBus.gain.setTargetAtTime(i ? 0.15 : 0.9, ctx.currentTime, 0.3);
}

// ---------- building blocks ----------

/** a pitched note with an envelope */
function tone(freq: number, at: number, dur: number, opt: { type?: OscillatorType; vol?: number; slide?: number; attack?: number; pan?: number } = {}) {
  const c = ctx!, o = c.createOscillator(), g = c.createGain();
  o.type = opt.type ?? 'sine';
  o.frequency.setValueAtTime(freq, at);
  if (opt.slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * opt.slide), at + dur);
  const v = opt.vol ?? 0.3, a = Math.min(opt.attack ?? 0.008, dur * 0.5);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(v, at + a);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  let node: AudioNode = o.connect(g);
  if (opt.pan) { const p = c.createStereoPanner(); p.pan.value = opt.pan; node = node.connect(p); }
  node.connect(out!);
  o.start(at); o.stop(at + dur + 0.05);
}
/** a filtered noise burst */
function noise(at: number, dur: number, opt: { freq?: number; q?: number; type?: BiquadFilterType; vol?: number; slide?: number; attack?: number; pan?: number } = {}) {
  const c = ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noiseBuf; s.loop = true;
  f.type = opt.type ?? 'bandpass'; f.frequency.setValueAtTime(opt.freq ?? 1000, at); f.Q.value = opt.q ?? 1;
  if (opt.slide) f.frequency.exponentialRampToValueAtTime(Math.max(40, (opt.freq ?? 1000) * opt.slide), at + dur);
  const v = opt.vol ?? 0.3, a = Math.min(opt.attack ?? 0.005, dur * 0.5);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(v, at + a);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  let node: AudioNode = s.connect(f).connect(g);
  if (opt.pan) { const p = c.createStereoPanner(); p.pan.value = opt.pan; node = node.connect(p); }
  node.connect(out!);
  s.start(at, Math.random() * 1.5); s.stop(at + dur + 0.05);
}
/** one synthesized voice: a sawtooth through two formant filters moving between vowels */
function voice(at: number, f0: number, vol: number, pan: number, shape: { pitch: [number, number][]; f1: [number, number][]; f2: [number, number][]; dur: number }) {
  const c = ctx!, o = c.createOscillator(), vib = c.createOscillator(), vg = c.createGain();
  o.type = 'sawtooth';
  shape.pitch.forEach(([k, m], i) => i === 0 ? o.frequency.setValueAtTime(f0 * m, at + k) : o.frequency.exponentialRampToValueAtTime(f0 * m, at + k));
  vib.frequency.value = 5.5; vg.gain.value = f0 * 0.025; vib.connect(vg).connect(o.frequency);
  const g = c.createGain();
  const f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter();
  [f1, f2].forEach((f) => { f.type = 'bandpass'; f.Q.value = 6; o.connect(f); f.connect(g); });
  shape.f1.forEach(([k, f], i) => i === 0 ? f1.frequency.setValueAtTime(f, at + k) : f1.frequency.linearRampToValueAtTime(f, at + k));
  shape.f2.forEach(([k, f], i) => i === 0 ? f2.frequency.setValueAtTime(f, at + k) : f2.frequency.linearRampToValueAtTime(f, at + k));
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + Math.min(0.15, shape.dur * 0.3));
  g.gain.setValueAtTime(vol, at + shape.dur * 0.65);
  g.gain.exponentialRampToValueAtTime(0.0001, at + shape.dur);
  const p = c.createStereoPanner(); p.pan.value = pan;
  g.connect(p).connect(out!);
  o.start(at); vib.start(at); o.stop(at + shape.dur + 0.05); vib.stop(at + shape.dur + 0.05);
}
const WOW = { dur: 1.35, pitch: [[0, 0.8], [0.45, 1.5], [0.75, 1.5], [1.25, 0.9]] as [number, number][],
  f1: [[0, 300], [0.5, 750], [1.2, 380]] as [number, number][], f2: [[0, 870], [0.5, 1200], [1.2, 800]] as [number, number][] };

/** a cartoon "hee-hee-hee~": bright "ee" vowels hopping upward, the last one sliding up and down */
function giggle(at: number, n: number, v: number) {
  const EE = (d: number, up: number) => ({ dur: d, pitch: [[0, 1], [d * 0.4, up], [d, 0.95]] as [number, number][], f1: [[0, 320]] as [number, number][], f2: [[0, 2400]] as [number, number][] });
  for (let i = 0; i < n; i++) voice(at + i * 0.13, 520 + i * 40, 0.22 * v, 0.15, EE(0.1, 1.15));
  voice(at + n * 0.13 + 0.04, 640, 0.24 * v, 0.15, { dur: 0.45, pitch: [[0, 1], [0.15, 1.35], [0.45, 0.9]], f1: [[0, 320]], f2: [[0, 2400], [0.45, 2000]] });
}

// ---------- one-shot effects ----------

const last: Partial<Record<Sfx, number>> = {};
/** play a sound effect; vol scales it (e.g. by distance), pan places it left/right */
export function play(name: Sfx, vol = 1, pan = 0) {
  if (muted || vol <= 0.01) return;
  const c = ensure();
  if (!c || c.state !== 'running') return;
  const t = c.currentTime;
  if ((last[name] ?? -1) > t - 0.04) return; // don't stack the same sound
  last[name] = t;
  const bus = c.createGain(); bus.gain.value = Math.min(1.5, vol);
  if (pan) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); bus.connect(p).connect(sfxBus!); } else bus.connect(sfxBus!);
  out = bus;
  setTimeout(() => bus.disconnect(), 4000);
  const r = () => 0.92 + Math.random() * 0.16;
  switch (name) {
    case 'click': tone(880 * r(), t, 0.07, { type: 'triangle', vol: 0.12, slide: 1.4 }); break;
    case 'open': // a bubbly "bloop" upward plus a soft paper swish
      tone(420, t, 0.16, { type: 'sine', vol: 0.18, slide: 2.2 });
      tone(840, t + 0.06, 0.14, { type: 'triangle', vol: 0.07, slide: 1.6 });
      noise(t, 0.18, { freq: 2500, q: 0.6, vol: 0.035, slide: 0.5 });
      break;
    case 'close': tone(760, t, 0.13, { type: 'sine', vol: 0.14, slide: 0.45 }); noise(t, 0.12, { freq: 1500, vol: 0.025, slide: 0.4 }); break;
    case 'step': // grass crunch: two tiny noise grains
      noise(t, 0.06, { freq: 600 * r(), q: 0.7, vol: 0.07, type: 'bandpass' });
      noise(t + 0.018, 0.05, { freq: 2600 * r(), q: 1.2, vol: 0.02 });
      break;
    case 'stepRun':
      noise(t, 0.05, { freq: 700 * r(), q: 0.7, vol: 0.09 });
      noise(t + 0.012, 0.04, { freq: 3000 * r(), q: 1.2, vol: 0.025 });
      break;
    case 'splash': noise(t, 0.18, { freq: 1600 * r(), q: 0.8, vol: 0.1, slide: 0.5 }); tone(500 * r(), t, 0.08, { vol: 0.04, slide: 2 }); break;
    case 'swim': noise(t, 0.4, { freq: 900 * r(), q: 0.6, vol: 0.08, slide: 0.6, attack: 0.12 }); tone(300 * r(), t + 0.05, 0.12, { vol: 0.04, slide: 1.8 }); break;
    case 'whoosh': noise(t, 0.35, { freq: 400, q: 1.5, vol: 0.12, slide: 6 }); break;
    case 'start':
      [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.09, 0.25, { type: 'triangle', vol: 0.16 }));
      break;
    case 'dig': // three shovel scoops: metal scrape, earth thump, flying dirt
      for (let i = 0; i < 3; i++) {
        const k = t + i * 0.27;
        noise(k, 0.09, { freq: 3200 * r(), q: 4, vol: 0.05 });
        noise(k + 0.03, 0.16, { freq: 260, q: 0.7, vol: 0.32, type: 'lowpass' });
        tone(110 * r(), k + 0.03, 0.12, { vol: 0.18, slide: 0.6 });
        noise(k + 0.1, 0.12, { freq: 1500, q: 0.5, vol: 0.04, type: 'highpass' });
      }
      break;
    case 'treasure': {
      [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, t + i * 0.07, 0.4, { type: 'triangle', vol: 0.15 }));
      [1047, 1319, 1568].forEach((f) => tone(f, t + 0.5, 1.4, { type: 'sine', vol: 0.09, attack: 0.05 }));
      for (let i = 0; i < 8; i++) tone(2000 + Math.random() * 2500, t + 0.45 + i * 0.09, 0.12, { vol: 0.05, pan: Math.random() * 1.6 - 0.8 });
      break;
    }
    case 'wow': {
      [[150, 0], [185, -0.4], [220, 0.4], [260, -0.2], [300, 0.2], [125, 0.1]].forEach(([f, pan], i) =>
        voice(t + i * 0.015, f * r(), 0.55, pan, WOW));
      [784, 988, 1175, 1568].forEach((f, i) => tone(f, t + 0.5 + i * 0.08, 0.35, { type: 'triangle', vol: 0.09 }));
      tone(1568, t + 0.85, 0.9, { type: 'triangle', vol: 0.08, attack: 0.02 });
      for (let i = 0; i < 10; i++) tone(2200 + Math.random() * 2600, t + 0.6 + i * 0.07, 0.1, { vol: 0.04, pan: Math.random() * 1.6 - 0.8 });
      break;
    }
    case 'decoy': tone(330, t, 0.12, { type: 'square', vol: 0.08 }); tone(247, t + 0.13, 0.28, { type: 'square', vol: 0.08, slide: 0.8 }); break;
    case 'empty': noise(t, 0.25, { freq: 300, vol: 0.12, type: 'lowpass' }); tone(196, t + 0.05, 0.3, { type: 'triangle', vol: 0.1, slide: 0.7 }); break;
    case 'fail': [392, 349, 311, 262].forEach((f, i) => tone(f, t + i * 0.18, 0.32, { type: 'triangle', vol: 0.13 })); break;
    case 'coin': tone(988, t, 0.08, { type: 'square', vol: 0.07 }); tone(1319, t + 0.07, 0.3, { type: 'square', vol: 0.07 }); break;
    case 'sell':
      noise(t, 0.05, { freq: 5000, q: 2, vol: 0.05 });
      tone(1319, t, 0.1, { type: 'square', vol: 0.06 }); tone(1760, t + 0.08, 0.1, { type: 'square', vol: 0.06 });
      tone(2093, t + 0.16, 0.4, { type: 'triangle', vol: 0.1 });
      break;
    case 'potion': [660, 880, 1100].forEach((f, i) => tone(f * r(), t + i * 0.05, 0.12, { vol: 0.1, slide: 1.3 })); break;
    case 'drink':
      for (let i = 0; i < 4; i++) tone(300 + i * 90, t + i * 0.08, 0.09, { vol: 0.12, slide: 1.8 });
      tone(784, t + 0.36, 0.5, { type: 'triangle', vol: 0.1, slide: 1.5 });
      break;
    case 'magic': // shimmering rising sweep, for potion effects kicking in
      for (let i = 0; i < 12; i++) tone(600 * Math.pow(1.12, i), t + i * 0.035, 0.25, { vol: 0.05, type: 'triangle', pan: Math.sin(i) * 0.6 });
      break;
    case 'sparkle': for (let i = 0; i < 6; i++) tone(2400 + Math.random() * 2400, t + i * 0.05, 0.12, { vol: 0.04, pan: Math.random() * 1.4 - 0.7 }); break;
    case 'heal': [523, 784, 1047].forEach((f, i) => tone(f, t + i * 0.1, 0.5, { type: 'sine', vol: 0.12, attack: 0.03 })); break;
    case 'hurt': // "oof": a short low vocal grunt plus impact
      voice(t, 170, 0.45, 0, { dur: 0.22, pitch: [[0, 1.2], [0.22, 0.7]], f1: [[0, 600], [0.22, 400]], f2: [[0, 1000], [0.22, 800]] });
      noise(t, 0.1, { freq: 400, vol: 0.2, type: 'lowpass' });
      break;
    case 'heartbeat': tone(60, t, 0.12, { vol: 0.25, slide: 0.7 }); tone(55, t + 0.2, 0.14, { vol: 0.2, slide: 0.7 }); break;
    case 'witch': // she spots you: a startled magical "ooh!" sting, then a quick giggle
      tone(392, t, 0.18, { type: 'triangle', vol: 0.1 }); tone(466, t + 0.12, 0.18, { type: 'triangle', vol: 0.1 }); tone(587, t + 0.24, 0.35, { type: 'triangle', vol: 0.11 });
      noise(t, 0.4, { freq: 1200, q: 2, vol: 0.05, slide: 3 });
      giggle(t + 0.45, 3, 0.8);
      break;
    case 'witchLaugh': // a playful cartoon "tee-hee-hee~" with magic twinkles, not a scary cackle
      giggle(t, 4, 1);
      for (let i = 0; i < 6; i++) tone(1800 + i * 260, t + 0.55 + i * 0.05, 0.18, { vol: 0.035, type: 'triangle', pan: Math.sin(i * 2) * 0.5 });
      break;
    case 'witchWake': // a cranky yawn
      voice(t, 260, 0.3, 0, { dur: 1.1, pitch: [[0, 1], [0.4, 1.4], [1.1, 0.8]], f1: [[0, 400], [0.4, 800], [1.1, 350]], f2: [[0, 900], [0.4, 1250], [1.1, 700]] });
      break;
    case 'snore': // she sleeps: "zzz" breath in, rumble out
      noise(t, 0.9, { freq: 400, q: 2, vol: 0.05, attack: 0.4 });
      tone(85, t + 0.9, 0.8, { type: 'sawtooth', vol: 0.03, attack: 0.3 });
      break;
    case 'bolt': // the witch's magic bomb: crackling zap whistling through the air
      tone(1400, t, 0.5, { type: 'square', vol: 0.03, slide: 0.35 });
      noise(t, 0.5, { freq: 3000, q: 3, vol: 0.06, slide: 0.4 });
      for (let i = 0; i < 6; i++) noise(t + i * 0.06, 0.03, { freq: 6000, q: 5, vol: 0.04 });
      break;
    case 'boom': // the bomb lands: thump + crackling fizz
      tone(90, t, 0.5, { vol: 0.35, slide: 0.4 });
      noise(t, 0.6, { freq: 1200, q: 0.5, vol: 0.28, slide: 0.15, type: 'lowpass' });
      for (let i = 0; i < 8; i++) noise(t + 0.1 + Math.random() * 0.5, 0.025, { freq: 5000, q: 6, vol: 0.05 });
      break;
    case 'steal': // a sneaky "yoink"
      tone(300, t, 0.18, { type: 'triangle', vol: 0.12, slide: 3 });
      noise(t + 0.05, 0.2, { freq: 2000, vol: 0.05, slide: 3 });
      break;
    case 'defeat': // a low dramatic sting, then she laughs
      [[220, 0], [208, 0.4], [196, 0.8]].forEach(([f, d]) => { tone(f, t + d, 0.6, { type: 'sawtooth', vol: 0.06 }); tone(f / 2, t + d, 0.6, { type: 'triangle', vol: 0.1 }); });
      tone(98, t + 1.2, 1.6, { type: 'triangle', vol: 0.14, attack: 0.05 });
      break;
    case 'poof': // magic teleport
      noise(t, 0.4, { freq: 600, q: 0.8, vol: 0.15, slide: 5 });
      for (let i = 0; i < 5; i++) tone(1200 + i * 300, t + 0.15 + i * 0.04, 0.2, { vol: 0.05, type: 'triangle' });
      break;
    case 'door': // wooden door: creak + knock shut
      tone(180, t, 0.45, { type: 'sawtooth', vol: 0.03, slide: 1.6 });
      noise(t + 0.4, 0.12, { freq: 220, vol: 0.25, type: 'lowpass' });
      tone(110, t + 0.4, 0.15, { vol: 0.15, slide: 0.6 });
      break;
  }
}

// ---------- ambience that follows the day ----------

let wind: { g: GainNode; f: BiquadFilterNode } | null = null;
let buzz: { g: GainNode } | null = null;
let crickets: { g: GainNode } | null = null;
function startAmbient() {
  const c = ctx!;
  // wind: low rumbling noise, slowly gusting
  {
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = 'lowpass'; f.frequency.value = 400; g.gain.value = 0.02;
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 0.012; lfo.connect(lg).connect(g.gain); lfo.start();
    const lfo2 = c.createOscillator(), lg2 = c.createGain(); lfo2.frequency.value = 0.05; lg2.gain.value = 150; lfo2.connect(lg2).connect(f.frequency); lfo2.start();
    s.connect(f).connect(g).connect(ambBus!); s.start();
    wind = { g, f };
  }
  // afternoon heat: cicada-like shimmering buzz
  {
    const o = c.createOscillator(), am = c.createOscillator(), amg = c.createGain(), g = c.createGain(), f = c.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = 4800; f.type = 'bandpass'; f.frequency.value = 5200; f.Q.value = 3;
    am.frequency.value = 38; amg.gain.value = 0.5; am.connect(amg);
    const vca = c.createGain(); vca.gain.value = 0.5; amg.connect(vca.gain);
    const swell = c.createOscillator(), sg = c.createGain(); swell.frequency.value = 0.09; sg.gain.value = 0.006; swell.connect(sg).connect(g.gain);
    g.gain.value = 0;
    o.connect(f).connect(vca).connect(g).connect(ambBus!); o.start(); am.start(); swell.start();
    buzz = { g };
  }
  // night: steady cricket chorus (pulsed high tone)
  {
    const o = c.createOscillator(), g = c.createGain(), pulse = c.createOscillator(), pg = c.createGain(), vca = c.createGain();
    o.frequency.value = 4400; pulse.type = 'square'; pulse.frequency.value = 3.2; pg.gain.value = 0.5; vca.gain.value = 0.5;
    pulse.connect(pg).connect(vca.gain);
    const trem = c.createOscillator(), tg = c.createGain(); trem.frequency.value = 55; tg.gain.value = 0.4; trem.connect(tg).connect(vca.gain);
    g.gain.value = 0;
    o.connect(vca).connect(g).connect(ambBus!); o.start(); pulse.start(); trem.start();
    crickets = { g };
  }
  const levels = () => {
    const tt = c.currentTime;
    const L = { morning: { w: 0.018, b: 0, cr: 0 }, afternoon: { w: 0.02, b: 0.012, cr: 0 }, evening: { w: 0.026, b: 0.003, cr: 0.004 }, night: { w: 0.016, b: 0, cr: 0.01 } }[phase];
    wind!.g.gain.setTargetAtTime(L.w, tt, 3);
    buzz!.g.gain.setTargetAtTime(L.b, tt, 3);
    crickets!.g.gain.setTargetAtTime(L.cr, tt, 3);
  };
  levels();
  setInterval(levels, 2000);

  // occasional creatures, depending on the time of day
  const critter = () => {
    if (!muted && c.state === 'running') {
      out = ambBus;
      const t = c.currentTime, pan = Math.random() * 1.6 - 0.8, roll = Math.random();
      if (phase === 'morning') {
        if (roll < 0.6) songbird(t, pan); else if (roll < 0.85) dove(t, pan); else woodpecker(t, pan);
      } else if (phase === 'afternoon') {
        if (roll < 0.5) songbird(t, pan, 0.7); else if (roll < 0.7) dove(t, pan); else bee(t, pan);
      } else if (phase === 'evening') {
        if (roll < 0.4) songbird(t, pan, 0.5); else if (roll < 0.75) frog(t, pan); else dove(t, pan);
      } else {
        if (roll < 0.35) owl(t, pan); else if (roll < 0.8) frog(t, pan); else nightbird(t, pan);
      }
    }
    const gap = phase === 'morning' ? 1800 + Math.random() * 3000 : phase === 'night' ? 3500 + Math.random() * 6000 : 2500 + Math.random() * 4500;
    setTimeout(critter, gap);
  };
  setTimeout(critter, 1500);
}
function songbird(t: number, pan: number, v = 1) {
  const base = 2400 + Math.random() * 1400, n = 3 + Math.floor(Math.random() * 4);
  for (let i = 0; i < n; i++) tone(base * (1 + ((i * 7) % 3) * 0.12), t + i * 0.1, 0.08, { vol: 0.03 * v, slide: Math.random() < 0.5 ? 1.35 : 0.75, pan });
}
function dove(t: number, pan: number) {
  [[0, 0.45, 520], [0.55, 0.3, 560], [0.9, 0.55, 500]].forEach(([d, l, f]) => tone(f, t + d, l, { vol: 0.03, attack: 0.1, slide: 0.88, pan }));
}
function woodpecker(t: number, pan: number) { for (let i = 0; i < 9; i++) noise(t + i * 0.055, 0.03, { freq: 1800, q: 5, vol: 0.04, pan }); }
function bee(t: number, pan: number) { tone(220, t, 1.4, { type: 'sawtooth', vol: 0.008, attack: 0.4, slide: 1.1, pan }); }
function frog(t: number, pan: number) {
  const n = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < n; i++) { tone(160, t + i * 0.32, 0.14, { type: 'square', vol: 0.02, slide: 0.7, pan }); noise(t + i * 0.32, 0.12, { freq: 500, q: 4, vol: 0.02, pan }); }
}
function owl(t: number, pan: number) {
  [[0, 0.35], [0.5, 0.15], [0.7, 0.6]].forEach(([d, l]) => tone(380, t + d, l, { vol: 0.045, attack: 0.08, slide: 0.9, pan }));
}
function nightbird(t: number, pan: number) { tone(1800, t, 0.5, { vol: 0.02, attack: 0.1, slide: 0.6, pan }); }

// ---------- background music ----------

/**
 * A cosy "forest adventure" loop at 92 bpm: soft pad chords, a plucked harp arpeggio, a light
 * pentatonic flute melody and a gentle kick/shaker. Day uses bright major chords; evening and night
 * swap to a softer minor-flavoured progression. While the witch chases, it turns into a tense
 * minor ostinato with a faster pulse.
 */
const N = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const DAY = [[60, 64, 67, 71], [57, 60, 64, 67], [65, 69, 72, 76], [67, 71, 74, 77]];     // Cmaj7 Am7 Fmaj7 G7
const NIGHT = [[57, 60, 64, 67], [53, 57, 60, 64], [60, 64, 67, 71], [55, 59, 62, 67]];   // Am7 Fmaj7 Cmaj7 G
const TENSE = [[57, 60, 64], [58, 62, 65], [57, 60, 64], [56, 59, 64]];                   // Am Bb Am E
const PENTA = [72, 74, 76, 79, 81, 84, 86, 88];
function startMusic() {
  const c = ctx!;
  const bpm = () => tense ? 132 : 92;
  let step = 0, next = c.currentTime + 0.3, melodyNote = 2;
  // a quiet echo send for the harp and flute
  const delay = c.createDelay(1); delay.delayTime.value = 0.42;
  const fb = c.createGain(); fb.gain.value = 0.32; const wet = c.createGain(); wet.gain.value = 0.35;
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
  delay.connect(lp).connect(fb).connect(delay); lp.connect(wet).connect(musBus!);
  const send = c.createGain(); send.gain.value = 1; send.connect(musBus!); send.connect(delay);

  const pad = (f: number, at: number, dur: number, v: number) => {
    const o1 = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), f1 = c.createBiquadFilter();
    o1.type = 'triangle'; o2.type = 'sawtooth'; o1.frequency.value = f; o2.frequency.value = f * 1.004;
    f1.type = 'lowpass'; f1.frequency.value = 900;
    const g2 = c.createGain(); g2.gain.value = 0.18; o2.connect(g2).connect(f1); o1.connect(f1);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(v, at + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    f1.connect(g).connect(musBus!);
    o1.start(at); o2.start(at); o1.stop(at + dur + 0.1); o2.stop(at + dur + 0.1);
  };
  const pluck = (f: number, at: number, v: number) => { out = send; tone(f, at, 0.7, { type: 'triangle', vol: v, attack: 0.004 }); tone(f * 2, at, 0.25, { type: 'sine', vol: v * 0.3, attack: 0.002 }); };
  const flute = (f: number, at: number, dur: number, v: number) => {
    const o = c.createOscillator(), g = c.createGain(), vib = c.createOscillator(), vg = c.createGain();
    o.type = 'sine'; o.frequency.value = f; vib.frequency.value = 5; vg.gain.value = f * 0.006; vib.connect(vg).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(v, at + 0.06); g.gain.setValueAtTime(v, at + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(send); o.start(at); vib.start(at); o.stop(at + dur + 0.05); vib.stop(at + dur + 0.05);
    out = send; noise(at, 0.06, { freq: 3000, q: 1, vol: v * 0.15 }); // breath
  };
  const kick = (at: number, v: number) => { out = musBus; tone(110, at, 0.22, { vol: v, slide: 0.35 }); };
  const shaker = (at: number, v: number) => { out = musBus; noise(at, 0.05, { freq: 7000, q: 1, vol: v, type: 'highpass' }); };

  const schedule = () => {
    if (!ctx) return;
    while (next < c.currentTime + 0.25) {
      const s16 = 60 / bpm() / 4;               // a 16th note
      const bar = Math.floor(step / 16) % 4, s = step % 16, at = next;
      const isNight = phase === 'evening' || phase === 'night';
      const prog = tense ? TENSE : isNight ? NIGHT : DAY;
      const chord = prog[bar]!;
      const quiet = indoors ? 0.55 : 1;
      if (!muted && c.state === 'running') {
        if (tense) {
          // tense chase: low pulsing ostinato, stabs and a heartbeat kick
          if (s % 2 === 0) { out = musBus; tone(N(chord[0]! - 24), at, s16 * 1.8, { type: 'sawtooth', vol: 0.05 * quiet }); }
          if (s === 0 || s === 8) kick(at, 0.22 * quiet);
          if (s === 3 || s === 11) kick(at, 0.12 * quiet);
          if (s % 4 === 2) pluck(N(chord[(s / 2) % chord.length]! + 12), at, 0.05 * quiet);
          if (s === 0) chord.forEach((m) => pad(N(m), at, s16 * 16, 0.025 * quiet));
          if (s % 2 === 1) shaker(at, 0.02 * quiet);
        } else {
          if (s === 0) chord.forEach((m) => pad(N(m - 12), at, s16 * 16.5, 0.03 * quiet));
          if (s === 0) { out = musBus; tone(N(chord[0]! - 24), at, s16 * 7, { type: 'triangle', vol: 0.09 * quiet, attack: 0.02 }); }
          if (s === 8) { out = musBus; tone(N(chord[0]! - 17), at, s16 * 7, { type: 'triangle', vol: 0.07 * quiet, attack: 0.02 }); }
          // harp: up-and-down arpeggio on 8ths
          if (s % 2 === 0) {
            const order = [0, 1, 2, 3, 2, 1, 2, 3], m = chord[order[s / 2]!]! + (isNight ? 0 : 12);
            pluck(N(m), at, (isNight ? 0.035 : 0.045) * quiet);
          }
          // flute melody: a wandering pentatonic line, with rests (sparser at night)
          if (s % 4 === 0 && Math.random() < (isNight ? 0.35 : 0.55)) {
            melodyNote = Math.max(0, Math.min(PENTA.length - 1, melodyNote + [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)]!));
            flute(N(PENTA[melodyNote]! - (isNight ? 12 : 0)), at, s16 * (Math.random() < 0.4 ? 6 : 3), 0.045 * quiet);
          }
          if (!isNight) {
            if (s === 0 || s === 10) kick(at, 0.09 * quiet);
            if (s % 4 === 2) shaker(at, 0.018 * quiet);
          }
        }
      }
      next += s16; step++;
    }
  };
  setInterval(schedule, 60);
}
