/** Every sound here is calculated. No samples, so nothing to license. */
export const RATE = 44100;
type Tools = { osc: (hz: number) => number; saw: (hz: number) => number; noise: () => number; bright: () => number; low: (v: number, hz: number) => number; band: (v: number, hz: number, q: number) => number };

export const fall = (t: number, rate: number) => Math.exp(-t * rate);
export const hzOf = (note: string): number => {
  const m = /^([a-g])(#?)(\d)$/.exec(note);
  if (!m) throw new Error(`Unknown note ${note}`);
  const step = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[1]]! + (m[2] ? 1 : 0);
  return 440 * 2 ** ((step + 12 * (+m[3] + 1) - 69) / 12);
};

/** Same seed, same sound, so an export always matches what was heard. */
export function make(seconds: number, sample: (t: number, tools: Tools) => number, seed = 1): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  let a = 0, b = 0, last = 0, lp = 0, s1 = 0, s2 = 0, state = seed * 7919 + 1;
  const noise = () => ((state = (state * 48271) % 2147483647) / 2147483647) * 2 - 1;
  const tools: Tools = {
    osc: (hz) => Math.sin((a += (2 * Math.PI * hz) / RATE)),
    saw: (hz) => { b = (b + hz / RATE) % 1; return 2 * b - 1; },
    noise,
    bright: () => { const n = noise(), d = n - last; last = n; return d / 2; },
    low: (v, hz) => (lp += (1 - Math.exp((-2 * Math.PI * hz) / RATE)) * (v - lp)),
    band: (v, hz, q) => {
      const f = 2 * Math.sin((Math.PI * Math.min(hz, 7000)) / RATE);
      s2 += f * s1; s1 += f * (v - s2 - s1 / q);
      return s1;
    },
  };
  const end = Math.min(out.length / 2, 220);
  for (let i = 0; i < out.length; i++) out[i] = sample(i / RATE, tools) * Math.min(1, (out.length - i) / end);
  return out;
}

export const DRUM: Record<string, () => Float32Array> = {
  bd: () => make(0.45, (t, { osc }) => Math.tanh(1.8 * osc(46 + 130 * fall(t, 32)) * fall(t, 8)) * 0.95),
  sd: () => make(0.25, (t, { osc, noise }) => 0.45 * osc(185) * fall(t, 22) + 0.5 * noise() * fall(t, 18), 2),
  cp: () => make(0.25, (t, { bright }) => bright() * (t < 0.03 ? fall(t % 0.01, 180) : fall(t - 0.03, 20)) * 1.1, 3),
  hh: () => make(0.07, (t, { bright }) => 0.5 * bright() * fall(t, 70), 4),
  oh: () => make(0.3, (t, { bright }) => 0.45 * bright() * fall(t, 11), 5),
  rim: () => make(0.06, (t, { osc }) => 0.6 * osc(1700) * fall(t, 90)),
  dha: () => make(0.4, (t, { osc, noise }) => 0.85 * osc(78 + 60 * fall(t, 25)) * fall(t, 9) + 0.2 * noise() * fall(t, 120), 6),
  tin: () => make(0.16, (t, { osc, bright }) => 0.5 * osc(390 + 90 * fall(t, 60)) * fall(t, 26) + 0.3 * bright() * fall(t, 80), 7),
};

export const BASS = {
  sub: (hz: number, s: number) => make(s, (t, { osc }) => 0.6 * osc(hz) * Math.min(1, t * 200)),
  '808': (hz: number, s: number) => make(Math.max(s, 0.5), (t, { osc }) => 0.6 * Math.tanh(1.7 * osc(hz * (1 + 0.6 * fall(t, 45)))) * fall(t, 1.8) * Math.min(1, t * 400)),
  growl: (hz: number, s: number) => make(s, (t, { saw, band, osc }) => 0.45 * osc(hz) + 0.32 * Math.tanh(2.2 * band(saw(hz * 2), 300 + 1500 * (0.5 - 0.5 * Math.cos(2 * Math.PI * t * 6)), 3)) * Math.min(1, t * 300)),
} as const;

export const TUNE = {
  pluck: (hz: number) => make(0.35, (t, { saw, low }) => 0.32 * low(saw(hz), 300 + 3500 * fall(t, 14)) * fall(t, 7) * Math.min(1, t * 600)),
  synth: (hz: number) => make(0.4, (t, { saw, low }) => 0.26 * low(saw(hz) + 0.6 * Math.sign(Math.sin(2 * Math.PI * hz * 1.005 * t)), 2200) * Math.min(1, t * 120) * Math.min(1, (0.4 - t) * 12)),
  bell: (hz: number) => make(0.9, (t) => 0.2 * (Math.sin(2 * Math.PI * hz * t + 2 * fall(t, 6) * Math.sin(2 * Math.PI * hz * 3.5 * t))) * fall(t, 5)),
} as const;
