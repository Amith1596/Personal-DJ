import type { Track } from '../project/types';
import { fall, hzOf, make, RATE } from './synth';

export type Shape = { echo: number; room: number; pitch: number; dark: number };
export const PLAIN: Shape = { echo: 0, room: 0, pitch: 0, dark: 0 };
export type Sound = { id: string; name: string; group: 'Foley' | 'Transitions' | 'Bass' | 'Synths' | 'Hits'; make: () => Float32Array; shape?: Partial<Shape> };

const chord = (notes: string[], s: number, voice: (hz: number, t: number) => number, env: (t: number) => number) => { const hz = notes.map(hzOf); return make(s, (t) => hz.reduce((sum, f) => sum + voice(f, t), 0) * env(t)); };
const saw = (hz: number, t: number) => 2 * ((hz * t) % 1) - 1;
/** Scattered little events, such as drops of rain. */
const scatter = (s: number, count: number, one: (t: number, i: number) => number, length: number, seed = 5) => {
  let r = seed; const next = () => (r = (r * 48271) % 2147483647) / 2147483647;
  const out = new Float32Array(Math.round(s * RATE));
  for (let i = 0; i < count; i++) { const at = Math.floor(next() * (out.length - length * RATE)), level = 0.3 + 0.7 * next(); for (let k = 0; k < length * RATE; k++) out[at + k] += one(k / RATE, i) * level; }
  return out;
};

export const SOUNDS: Sound[] = [
  { id: 'water-drop', name: 'Water drop', group: 'Foley', make: () => make(0.3, (t, { osc }) => 0.7 * osc(420 + 1500 * Math.min(1, t / 0.07) ** 2) * fall(t, 16) * Math.min(1, t * 300)), shape: { echo: 0.4, room: 0.4 } },
  { id: 'rain', name: 'Rain', group: 'Foley', make: () => { const bed = make(6, (t, { bright, low }) => 0.16 * low(bright(), 5000) * Math.min(1, t * 2, (6 - t) * 2), 11); scatter(6, 260, (t, i) => 0.12 * Math.sin(2 * Math.PI * (1800 + (i % 9) * 350) * t) * fall(t, 120), 0.04).forEach((v, i) => { bed[i] += v; }); return bed; } },
  { id: 'wind', name: 'Wind', group: 'Foley', make: () => make(6, (t, { noise, band }) => 0.5 * band(noise(), 450 + 280 * Math.sin(t * 1.3) + 120 * Math.sin(t * 3.1), 4) * Math.min(1, t, 6 - t), 12) },
  { id: 'vinyl', name: 'Vinyl crackle', group: 'Foley', make: () => { const bed = make(6, (_, { noise, low }) => 0.05 * low(noise(), 900), 13); scatter(6, 150, (t) => 0.35 * fall(t, 1800) * (t < 0.0004 ? 1 : -0.6), 0.004, 9).forEach((v, i) => { bed[i] += v; }); return bed; } },
  { id: 'snap', name: 'Finger snap', group: 'Foley', make: () => make(0.18, (t, { noise, band }) => 1.1 * band(noise(), 2300, 5) * fall(t, 45), 14), shape: { room: 0.3 } },
  { id: 'clock', name: 'Clock tick', group: 'Foley', make: () => make(1, (t, { osc }) => 0.6 * osc(t < 0.5 ? 2600 : 2000) * fall(t % 0.5, 160)) },
  { id: 'heartbeat', name: 'Heartbeat', group: 'Foley', make: () => make(1, (t, { osc }) => 0.9 * osc(52) * (fall(t, 18) + (t > 0.28 ? 0.7 * fall(t - 0.28, 18) : 0))) },
  { id: 'riser', name: 'Riser', group: 'Transitions', make: () => make(4, (t, { noise, band, saw: s }) => (0.35 * band(noise(), 300 * 20 ** (t / 4), 3) + 0.1 * s(110 * 4 ** (t / 4))) * (t / 4) ** 1.5, 15) },
  { id: 'downlifter', name: 'Fall', group: 'Transitions', make: () => make(3, (t, { noise, band }) => 0.6 * band(noise(), 5000 * 0.04 ** (t / 3), 3) * (1 - t / 3), 16) },
  { id: 'impact', name: 'Impact', group: 'Transitions', make: () => make(2.5, (t, { osc, noise, low }) => 0.75 * osc(38 + 70 * fall(t, 14)) * fall(t, 2) + 0.4 * low(noise(), 3000 * fall(t, 3) + 100) * fall(t, 4), 17), shape: { room: 0.5 } },
  { id: 'reverse', name: 'Reverse crash', group: 'Transitions', make: () => make(2, (t, { bright }) => 0.6 * bright() * fall(2 - t, 2.5), 18) },
  { id: 'crash', name: 'Crash', group: 'Transitions', make: () => make(2, (t, { bright }) => 0.6 * bright() * fall(t, 2.8), 19) },
  { id: 'sub-drop', name: 'Sub drop', group: 'Bass', make: () => make(2, (t, { osc }) => 0.85 * osc(30 + 70 * fall(t, 1.6)) * Math.min(1, t * 100) * Math.min(1, (2 - t) * 2)) },
  { id: 'deep-808', name: 'Deep 808', group: 'Bass', make: () => make(1.6, (t, { osc }) => 0.8 * Math.tanh(1.8 * osc(41.2 * (1 + fall(t, 40)))) * fall(t, 1.6)) },
  { id: 'wobble', name: 'Wobble bass', group: 'Bass', make: () => make(2, (t, { saw: s, band, osc }) => 0.4 * osc(55) + 0.4 * Math.tanh(2 * band(s(110), 250 + 1400 * (0.5 - 0.5 * Math.cos(2 * Math.PI * 4 * t)), 3))) },
  { id: 'stab', name: 'Synth stab', group: 'Synths', make: () => chord(['a3', 'c4', 'e4', 'g4'], 0.5, (f, t) => 0.13 * (saw(f, t) + saw(f * 1.007, t)), (t) => fall(t, 7)), shape: { echo: 0.4, dark: 0.3 } },
  { id: 'pad', name: 'Dark pad', group: 'Synths', make: () => chord(['a2', 'e3', 'a3', 'c4'], 6, (f, t) => 0.1 * (Math.sin(2 * Math.PI * f * t) + 0.5 * saw(f * 1.004, t)), (t) => Math.min(1, t, (6 - t) / 1.5)), shape: { dark: 0.6, room: 0.6 } },
  { id: 'arp', name: 'Sparkle', group: 'Synths', make: () => { const n = ['a4', 'c5', 'e5', 'g5', 'a5', 'g5', 'e5', 'c5'].map(hzOf); return make(1, (t) => { const i = Math.min(7, Math.floor(t * 8)), k = t - i / 8; return 0.35 * Math.sin(2 * Math.PI * n[i] * k) * fall(k, 14); }); }, shape: { echo: 0.5, room: 0.4 } },
  { id: 'laser', name: 'Laser', group: 'Hits', make: () => make(0.4, (t, { osc }) => 0.6 * osc(180 + 3200 * fall(t, 13)) * fall(t, 6)), shape: { echo: 0.3 } },
  { id: 'horn', name: 'Air horn', group: 'Hits', make: () => chord(['a4', 'c#5'], 0.9, (f, t) => 0.22 * Math.tanh(3 * saw(f * (1 + 0.02 * fall(t, 20)), t)), (t) => Math.min(1, t * 60, (0.9 - t) * 12)), shape: { echo: 0.3, dark: 0.2 } },
  { id: 'siren', name: 'Siren', group: 'Hits', make: () => make(3, (t, { osc }) => 0.45 * osc(700 + 350 * Math.sin(2 * Math.PI * 0.7 * t)) * Math.min(1, t * 10, (3 - t) * 4)), shape: { echo: 0.4 } },
];

/** Pitch, darkness, echo and room, in that order. Works on made sounds and on files. */
export function shapeSound(source: Float32Array, s: Shape): [Float32Array, Float32Array] {
  const speed = 2 ** (s.pitch / 12), body = Math.floor(source.length / speed);
  const tail = Math.round(RATE * Math.max(s.echo ? 1.8 : 0, s.room ? 0.6 + 2 * s.room : 0));
  const dry = new Float32Array(body + tail);
  const k = s.dark ? 1 - Math.exp((-2 * Math.PI * 12000 * 0.025 ** s.dark) / RATE) : 1;
  for (let i = 0, lp = 0; i < body; i++) { const x = i * speed, n = Math.floor(x), f = x - n; lp += k * (source[n] * (1 - f) + (source[n + 1] ?? 0) * f - lp); dry[i] = lp; }
  if (s.echo) { const lag = Math.round(0.28 * RATE); for (let i = lag; i < dry.length; i++) dry[i] += dry[i - lag] * 0.7 * s.echo; }
  const room = (combs: number[]) => {
    const out = new Float32Array(dry.length);
    if (!s.room) return out;
    for (const ms of combs) { const lag = Math.round((ms * RATE) / 1000), back = 0.001 ** (ms / 1000 / (0.5 + 2 * s.room)), line = new Float32Array(dry.length); for (let i = lag; i < dry.length; i++) { line[i] = dry[i - lag] + line[i - lag] * back; out[i] += line[i] * 0.25; } }
    for (const lag of [241, 83]) { const x = out.slice(); for (let i = lag; i < out.length; i++) out[i] = -0.6 * x[i] + x[i - lag] + 0.6 * out[i - lag]; }
    return out;
  };
  const out = [room([29.7, 37.1, 41.1, 43.7]), room([30.9, 35.3, 40.3, 45.1])].map((wet) => wet.map((v, i) => dry[i] + v * s.room * 0.8)) as [Float32Array, Float32Array];
  let top = 0;
  for (const c of out) for (const v of c) top = Math.max(top, Math.abs(v));
  const fade = Math.min(tail, RATE / 5), gain = top > 0.89 ? 0.89 / top : 1;
  for (const c of out) for (let i = 0; i < c.length; i++) c[i] *= gain * (fade ? Math.min(1, (c.length - i) / fade) : 1);
  return out;
}

export function soundTrack(title: string, id: string, durationSec: number): Track {
  return {
    id, contentHash: id, title, durationSec, bpm: 120, key: { tonic: 'A', scale: 'minor', camelot: '8A' }, beats: [], downbeats: [],
    sections: [{ label: 'verse', startSec: 0, endSec: durationSec }], layers: ['sound'], kind: 'sound',
  };
}
