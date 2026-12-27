/** Tempo, beats, bars, key and sections, worked out in the browser. No engine needed. */
import { camelot } from '../project/key';
import type { Key, Section, SectionLabel } from '../project/types';

const HOP = 441; // 10 ms at 44.1 kHz
const SIZE = 2048;
// Notes need finer detail than hits: 8192 samples is 5 Hz, read every 100 ms.
const NOTE_SIZE = 8192;
const NOTE_EVERY = 10;
const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export type Analysis = { durationSec: number; bpm: number; key: Key; beats: number[]; downbeats: number[]; sections: Section[]; sure: boolean };

/** In-place radix-2 FFT. */
export function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len, wr = Math.cos(angle), wi = Math.sin(angle), half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = i; k < i + half; k++) {
        const tr = re[k + half] * cr - im[k + half] * ci, ti = re[k + half] * ci + im[k + half] * cr;
        re[k + half] = re[k] - tr; im[k + half] = im[k] - ti; re[k] += tr; im[k] += ti;
        [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
      }
    }
  }
}

const mean = (a: ArrayLike<number>, from = 0, to = a.length) => {
  let sum = 0;
  for (let i = from; i < to; i++) sum += a[i];
  return to > from ? sum / (to - from) : 0;
};

type Spectra = { low: Float32Array; mid: Float32Array; high: Float32Array; loud: Float32Array; chroma: Float32Array[]; tone: Float32Array[] };

function listen(audio: Float32Array, rate: number): Spectra {
  const frames = Math.floor(audio.length / HOP);
  const make = () => new Float32Array(frames);
  const out: Spectra = { low: make(), mid: make(), high: make(), loud: make(), chroma: [], tone: [] };
  const window = Float32Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE));
  const hz = rate / SIZE;
  const edges = { low: [30, 130], mid: [250, 2500], high: [6000, 16000] } as const;
  const noteHz = rate / NOTE_SIZE;
  const noteWindow = Float32Array.from({ length: NOTE_SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / NOTE_SIZE));
  const pitch = Int8Array.from({ length: NOTE_SIZE / 2 }, (_, b) => (b * noteHz < 110 || b * noteHz > 2000 ? -1 : (((Math.round(12 * Math.log2((b * noteHz) / 440)) + 69) % 12) + 12) % 12));
  const nre = new Float32Array(NOTE_SIZE), nim = new Float32Array(NOTE_SIZE);
  let chroma = new Float32Array(12);
  const re = new Float32Array(SIZE), im = new Float32Array(SIZE), last = { low: 0, mid: 0, high: 0 };
  for (let f = 0; f < frames; f++) {
    im.fill(0);
    for (let i = 0; i < SIZE; i++) re[i] = (audio[f * HOP + i - SIZE / 2] ?? 0) * window[i];
    fft(re, im);
    const tone = new Float32Array(16);
    if (f % NOTE_EVERY === 0) {
      nim.fill(0);
      for (let i = 0; i < NOTE_SIZE; i++) nre[i] = (audio[f * HOP + i - NOTE_SIZE / 2] ?? 0) * noteWindow[i];
      fft(nre, nim);
      chroma = new Float32Array(12);
      for (let b = 1; b < NOTE_SIZE / 2; b++) if (pitch[b] >= 0) chroma[pitch[b]] += Math.hypot(nre[b], nim[b]);
    }
    let total = 0;
    for (let b = 1; b < SIZE / 2; b++) {
      const v = Math.hypot(re[b], im[b]);
      re[b] = v; total += v * v;
      tone[Math.min(15, Math.floor(Math.log2(b) * 1.6))] += v * v;
    }
    for (const band of ['low', 'mid', 'high'] as const) {
      const a = Math.max(1, Math.round(edges[band][0] / hz)), z = Math.round(edges[band][1] / hz);
      let sum = 0;
      for (let b = a; b <= z; b++) sum += Math.log1p(4 * re[b]);
      sum /= z - a + 1;
      out[band][f] = f ? Math.max(0, sum - last[band]) : 0;
      last[band] = sum;
    }
    out.loud[f] = Math.sqrt(total) / SIZE;
    out.chroma.push(chroma); out.tone.push(tone);
  }
  for (const band of ['low', 'mid', 'high'] as const) {
    const top = [...out[band]].sort((x, y) => x - y)[Math.floor(frames * 0.995)] || 1;
    out[band] = out[band].map((v) => Math.min(1.5, v / top));
  }
  return out;
}

/** How strongly the hits repeat at a tempo, and where in the beat they fall. */
function pulse(curve: Float32Array, step: number, bpm: number): { size: number; phase: number } {
  const w = (2 * Math.PI * bpm * step) / 60;
  const cw = Math.cos(w), sw = Math.sin(w);
  let c = 1, s = 0, re = 0, im = 0;
  for (let i = 0; i < curve.length; i++) {
    re += curve[i] * c; im += curve[i] * s;
    [c, s] = [c * cw - s * sw, s * cw + c * sw];
  }
  return { size: Math.hypot(re, im), phase: Math.atan2(im, re) / (2 * Math.PI) };
}

const at = (curve: Float32Array, frame: number) => {
  const i = Math.floor(frame), t = frame - i;
  return (curve[i] ?? 0) * (1 - t) + (curve[i + 1] ?? 0) * t;
};

function findTempo(every: Float32Array, step: number): { bpm: number; sure: boolean } {
  const level = mean(every);
  const flat = every.map((v) => v - level);
  const size = flat.length;
  // How well the song lines up with itself one, two and four beats later.
  const longest = Math.min(size - 1, Math.ceil((4 * 60) / 70 / step) + 1);
  const echo = new Float32Array(longest + 1);
  for (let lag = 0; lag <= longest; lag++) {
    let sum = 0;
    for (let i = lag; i < size; i++) sum += flat[i] * flat[i - lag];
    echo[lag] = sum / (size - lag);
  }
  const all: [number, number][] = [];
  // People feel a beat near 120. This settles half against double time.
  for (let bpm = 70; bpm < 180; bpm += 0.25) {
    const lag = 60 / bpm / step;
    all.push([bpm, (at(echo, lag) + at(echo, 2 * lag) + at(echo, 4 * lag)) * Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.9) ** 2)]);
  }
  const rough = all.reduce((a, b) => (b[1] > a[1] ? b : a));
  const rival = Math.max(...all.filter(([bpm]) => Math.abs(bpm - rough[0]) > 4).map(([, s]) => s));
  const sure = rough[1] > 1.1 * rival;
  // Then the exact speed, from how the hits stay in step over the whole song.
  const score = (bpm: number) => pulse(flat, step, bpm).size + pulse(flat, step, bpm * 2).size;
  const grain = Math.min(0.1, 6 / (size * step));
  let best: [number, number] = [rough[0], score(rough[0])];
  for (let bpm = rough[0] - 1.5; bpm <= rough[0] + 1.5; bpm += grain) { const s = score(bpm); if (s > best[1]) best = [bpm, s]; }
  for (let d = grain / 2; d > 0.002; d /= 2) {
    for (const bpm of [best[0] - d, best[0] + d]) { const s = score(bpm); if (s > best[1]) best = [bpm, s]; }
  }
  // Nearly all produced music sits on a whole number.
  const whole = Math.round(best[0]);
  return { bpm: Math.abs(whole - best[0]) < 0.04 ? whole : best[0], sure };
}

function findKey(chroma: Float32Array[]): Key {
  const total = new Float32Array(12);
  for (const c of chroma) { const top = Math.max(...c) || 1; for (let i = 0; i < 12; i++) total[i] += c[i] / top; }
  const shapes = {
    major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
    minor: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
  };
  let best = { score: -Infinity, tonic: 'C', scale: 'minor' as Key['scale'] };
  const m = mean(total);
  for (const scale of ['major', 'minor'] as const) {
    const sm = mean(shapes[scale]);
    for (let root = 0; root < 12; root++) {
      let dot = 0, a = 0, b = 0;
      for (let i = 0; i < 12; i++) { const x = total[(root + i) % 12] - m, y = shapes[scale][i] - sm; dot += x * y; a += x * x; b += y * y; }
      const score = dot / Math.sqrt(a * b || 1);
      if (score > best.score) best = { score, tonic: NOTES[root], scale };
    }
  }
  return { tonic: best.tonic, scale: best.scale, camelot: camelot(best.tonic, best.scale) };
}

/** Which beat starts the bar: strongest kick, snare on 2 and 4, chords that change. */
function findBarStart(s: Spectra, frames: number[]): number {
  const phases = (value: (i: number) => number) => {
    const out = [0, 1, 2, 3].map((p) => mean(frames.map((_, i) => i).filter((i) => i % 4 === p).map(value)));
    const m = mean(out) || 1;
    return out.map((v) => (v - m) / m);
  };
  const near = (curve: Float32Array, i: number) => Math.max(...[-2, -1, 0, 1, 2].map((d) => curve[Math.round(frames[i]) + d] ?? 0));
  const beatChroma = frames.map((f, i) => {
    const out = new Float32Array(12);
    for (let k = Math.round(f); k < Math.round(frames[i + 1] ?? f + 1); k++) if (s.chroma[k]) for (let n = 0; n < 12; n++) out[n] += s.chroma[k][n];
    const size = Math.hypot(...out) || 1;
    return out.map((v) => v / size);
  });
  const change = phases((i) => (i < 2 ? 0 : 1 - beatChroma[i].reduce((sum, v, n) => sum + v * beatChroma[i - 2][n], 0)));
  const kick = phases((i) => near(s.low, i)), snare = phases((i) => near(s.mid, i));
  const score = [0, 1, 2, 3].map((p) => kick[p] + (snare[(p + 1) % 4] + snare[(p + 3) % 4] - snare[p] - snare[(p + 2) % 4]) / 2 + (change[p] + change[(p + 1) % 4]) / 2);
  return score.indexOf(Math.max(...score));
}

function findSections(s: Spectra, bars: number[], durationSec: number, step: number): Section[] {
  const edges = [...bars, durationSec];
  const feel = bars.map((from, i) => {
    const out = new Float32Array(16);
    for (let f = Math.round(from / step); f < Math.round(edges[i + 1] / step); f++) if (s.tone[f]) for (let n = 0; n < 16; n++) out[n] += s.tone[f][n];
    return out.map((v) => Math.log10(v + 1e-6));
  });
  if (bars.length < 8) return [{ label: 'verse', startSec: 0, endSec: durationSec }];
  const block = (a: number, b: number) => { const o = new Float32Array(16); for (let i = a; i < b; i++) for (let n = 0; n < 16; n++) o[n] += feel[i][n] / (b - a); return o; };
  const novelty = bars.map((_, i) => { if (i < 4 || i > bars.length - 4) return 0; const a = block(i - 4, i), b = block(i, i + 4); return Math.hypot(...a.map((v, n) => v - b[n])); });
  // Squared, so one real change outweighs chords that turn over every bar.
  const phase = [0, 1, 2, 3].map((p) => mean(novelty.filter((_, i) => i % 4 === p).map((v) => v * v)));
  const line = phase.indexOf(Math.max(...phase)), usual = mean(novelty);
  const cuts: number[] = [];
  for (const i of novelty.map((_, i) => i).sort((a, b) => novelty[b] - novelty[a])) {
    if (cuts.length >= Math.max(2, Math.round(durationSec / 25)) || novelty[i] <= usual) break;
    if ((i - line) % 4 === 0) cuts.push(i);
  }
  const all = [0, ...cuts.sort((a, b) => a - b), bars.length];
  const spans = all.slice(0, -1).map((a, i) => [a === 0 ? 0 : bars[a], all[i + 1] === bars.length ? durationSec : bars[all[i + 1]]]);
  const levels = spans.map(([a, b]) => mean(s.loud, Math.round(a / step), Math.min(s.loud.length, Math.round(b / step))));
  const lo = Math.min(...levels), hi = Math.max(...levels);
  return spans.map(([startSec, endSec], i) => {
    const r = hi > lo ? (levels[i] - lo) / (hi - lo) : 0.5;
    const label: SectionLabel = i === 0 && r < 0.6 ? 'intro' : i === spans.length - 1 && r < 0.6 ? 'outro' : r > 0.7 ? 'chorus' : r < 0.25 ? 'bridge' : 'verse';
    return { label, startSec, endSec };
  });
}

export function analyse(audio: Float32Array, rate: number): Analysis {
  const durationSec = audio.length / rate;
  if (durationSec < 10) throw new Error('This file is shorter than 10 seconds. Add it under Sounds instead.');
  const step = HOP / rate;
  const s = listen(audio, rate);
  if (mean(s.loud) < 1e-5) throw new Error('This file is almost silent.');
  const every = s.low.map((v, i) => v + s.mid[i] + 0.5 * s.high[i]);
  const { bpm, sure } = findTempo(every, step);
  const period = 60 / bpm / step;
  const strength = (curve: Float32Array, offset: number) => { let sum = 0, n = 0; for (let f = offset; f < curve.length; f += period) { sum += at(curve, f); n++; } return sum / n; };
  let offset = 0, top = -1;
  for (let o = 0; o < period; o += 0.25) { const v = strength(every, o) + strength(s.low, o); if (v > top) { top = v; offset = o; } }
  if (strength(s.low, (offset + period / 2) % period) > 1.15 * strength(s.low, offset)) offset = (offset + period / 2) % period;
  // A first beat just before the file starts is a beat at zero.
  if (offset > period - 4) offset -= period;
  const frames: number[] = [];
  for (let f = offset; f * step < durationSec; f += period) frames.push(f);
  const first = findBarStart(s, frames);
  const beats = frames.map((f) => Math.max(0, f * step));
  const downbeats = beats.filter((_, i) => i % 4 === first);
  return { durationSec, bpm, key: findKey(s.chroma), beats, downbeats, sections: findSections(s, downbeats, durationSec, step), sure };
}
