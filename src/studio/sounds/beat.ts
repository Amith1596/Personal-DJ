import type { Beat, Track } from '../project/types';
import { BASS, DRUM, hzOf, RATE, TUNE } from './synth';

export const STEPS = 16;
export type Lane = { id: string; label: string; key?: string; group: 'drums' | 'bass' | 'tune' };
const notes = (group: 'bass' | 'tune', ids: string[], keys = '') => ids.map((id, i): Lane => ({ id, label: id.toUpperCase(), key: keys[i], group }));
export const LANES: Lane[] = [
  ...([['bd', 'Kick', 'a'], ['sd', 'Snare', 's'], ['cp', 'Clap', 'd'], ['hh', 'Hat', 'f'], ['oh', 'Open hat', 'j'], ['rim', 'Rim', 'k'], ['dha', 'Dhol low', 'l'], ['tin', 'Dhol high', ';']] as const)
    .map(([id, label, key]): Lane => ({ id, label, key, group: 'drums' })),
  ...notes('tune', ['a3', 'c4', 'd4', 'e4', 'g4', 'a4', 'c5', 'd5'], 'qweruiop'),
  ...notes('bass', ['e1', 'f1', 'g1', 'a1', 'c2', 'd2'], 'zxcvbn'),
];
const IDS = new Set(LANES.map((l) => l.id));

export const emptyBeat = (bpm = 120, bars = 2): Beat => ({ bpm, bars, hits: {}, bass: 'sub', tune: 'pluck', swing: 0, space: 0.2 });
export const isEmpty = (b: Beat) => Object.values(b.hits).every((h) => !h.length);

export function toggle(beat: Beat, lane: string, step: number): Beat {
  const now = beat.hits[lane] ?? [];
  return { ...beat, hits: { ...beat.hits, [lane]: now.includes(step) ? now.filter((s) => s !== step) : [...now, step].sort((a, b) => a - b) } };
}

/** Longer repeats what is there. Shorter drops the end. */
export function setBars(beat: Beat, bars: number): Beat {
  const from = beat.bars * STEPS, to = bars * STEPS;
  const hits = Object.fromEntries(Object.entries(beat.hits).map(([lane, on]) => [lane, to <= from ? on.filter((s) => s < to)
    : Array.from({ length: Math.ceil(to / from) }, (_, i) => on.map((s) => s + i * from)).flat().filter((s) => s < to)]));
  return { ...beat, bars, hits };
}

/** Nearest 16th. A tap just before the end belongs to the start. */
export function quantise(seconds: number, beat: Pick<Beat, 'bpm' | 'bars'>): number {
  const total = beat.bars * STEPS;
  return ((Math.round(seconds / (15 / beat.bpm)) % total) + total) % total;
}

/** Read a beat that Claude, or anyone, wrote as text. Says what is wrong if it cannot. */
export function readBeat(text: string): Beat {
  const json = /\{[\s\S]*\}/.exec(text)?.[0];
  let raw: Partial<Beat>;
  try { raw = JSON.parse(json ?? ''); } catch { throw new Error('That is not a beat. Paste the whole block that starts with { and ends with }.'); }
  const { bpm, bars, hits } = raw;
  if (typeof bpm !== 'number' || bpm < 60 || bpm > 200) throw new Error('The beat needs a bpm from 60 to 200.');
  if (!Number.isInteger(bars) || bars! < 1 || bars! > 16) throw new Error('The beat needs 1 to 16 bars.');
  if (!hits || typeof hits !== 'object') throw new Error('The beat has no hits.');
  const unknown = Object.keys(hits).filter((k) => !IDS.has(k));
  if (unknown.length) throw new Error(`Unknown sounds in the beat: ${unknown.slice(0, 4).join(', ')}.`);
  const clean = Object.fromEntries(Object.entries(hits).map(([lane, on]) => [lane, [...new Set(Array.isArray(on) ? on : [])].filter((s) => Number.isInteger(s) && s >= 0 && s < bars! * STEPS).sort((a, b) => a - b)]));
  const part = (v: unknown, or: number) => (typeof v === 'number' ? Math.min(1, Math.max(0, v)) : or);
  const beat: Beat = { bpm, bars: bars!, hits: clean, bass: raw.bass && raw.bass in BASS ? raw.bass : 'sub', tune: raw.tune && raw.tune in TUNE ? raw.tune : 'pluck', swing: part(raw.swing, 0), space: part(raw.space, 0.2) };
  if (isEmpty(beat)) throw new Error('The beat has no hits inside its bars.');
  return beat;
}

/** What to paste into Claude. It asks for the same shape back. */
export const askClaude = (beat: Beat, wish: string): string => `Develop this beat for me: ${wish.trim() || 'make it more interesting'}.

Reply with only a JSON block in exactly this shape. "hits" lists 16th-note steps counted from 0, 16 per bar.
Sounds you can use: ${LANES.map((l) => `${l.id} (${l.group === 'drums' ? l.label.toLowerCase() : l.group})`).join(', ')}.
bpm 60 to 200, bars 1 to 16, bass is sub, 808 or growl, tune is pluck, synth or bell, swing and space are 0 to 1.
Keep my rhythm recognisable.

${JSON.stringify(beat)}`;

const gridSec = (beat: Beat, step: number) => (step + (step % 2 ? beat.swing / 3 : 0)) * (15 / beat.bpm);

/** The loop as stereo audio. Tails wrap round to the start, so it repeats without a gap. */
export function renderBeat(beat: Beat): [Float32Array, Float32Array] {
  const size = Math.round(((beat.bars * 240) / beat.bpm) * RATE);
  const dry = new Float32Array(size), wet = new Float32Array(size);
  const step = 15 / beat.bpm, cache = new Map<string, Float32Array>();
  const bassSteps = [...new Set(LANES.filter((l) => l.group === 'bass').flatMap((l) => beat.hits[l.id] ?? []))].sort((a, b) => a - b);
  for (const lane of LANES) for (const at of beat.hits[lane.id] ?? []) {
    // A bass note lasts until the next one, up to two beats.
    const gap = bassSteps.length > 1 ? ((bassSteps[(bassSteps.indexOf(at) + 1) % bassSteps.length] - at + beat.bars * STEPS - 1) % (beat.bars * STEPS)) + 1 : 8;
    const hold = Math.min(8, gap) * step * 0.95;
    const id = lane.group === 'bass' ? `${lane.id}${hold.toFixed(3)}` : lane.id;
    let hit = cache.get(id);
    if (!hit) { hit = lane.group === 'drums' ? DRUM[lane.id]() : lane.group === 'bass' ? BASS[beat.bass](hzOf(lane.id), hold) : TUNE[beat.tune](hzOf(lane.id)); cache.set(id, hit); }
    const start = Math.round(gridSec(beat, at) * RATE);
    const accent = lane.id === 'hh' && at % 4 ? 0.6 : 1;
    const send = lane.group === 'tune' ? 0.5 : lane.id === 'cp' || lane.id === 'sd' ? 0.25 : 0;
    for (let i = 0; i < hit.length; i++) { const k = (start + i) % size; dry[k] += hit[i] * accent; wet[k] += hit[i] * send; }
  }
  const left = dry.slice(), right = dry.slice(), lag = Math.round(step * 3 * RATE);
  for (let n = 1, level = beat.space; n <= 5 && level > 0.01; n++, level *= 0.5) {
    const side = n % 2 ? left : right, other = n % 2 ? right : left;
    for (let i = 0; i < size; i++) { const v = wet[i] * level; side[(i + n * lag) % size] += v; other[(i + n * lag) % size] += v * 0.4; }
  }
  let top = 0;
  for (const c of [left, right]) for (const v of c) top = Math.max(top, Math.abs(v));
  if (top > 0.89) for (const c of [left, right]) for (let i = 0; i < size; i++) c[i] *= 0.89 / top;
  return [left, right];
}

/** A loop as something the timeline can place. */
export function beatTrack(beat: Beat, title: string, id: string): Track {
  const durationSec = (beat.bars * 240) / beat.bpm;
  const beats = Array.from({ length: beat.bars * 4 }, (_, i) => (i * 60) / beat.bpm);
  return {
    id, contentHash: id, title, durationSec, bpm: beat.bpm, key: { tonic: 'A', scale: 'minor', camelot: '8A' }, beats, downbeats: beats.filter((_, i) => i % 4 === 0),
    sections: [{ label: 'verse', startSec: 0, endSec: durationSec }], layers: ['loop'], kind: 'loop', beat,
  };
}

const both = (...s: number[]) => [...s, ...s.map((x) => x + 16)];
const every = (gap: number, from = 0) => Array.from({ length: Math.ceil((32 - from) / gap) }, (_, i) => from + i * gap);
const preset = (bpm: number, hits: Beat['hits'], more: Partial<Beat> = {}): Beat => ({ ...emptyBeat(bpm), hits, ...more });
export const PRESETS: Record<string, Beat> = {
  House: preset(124, { bd: every(4), cp: both(4, 12), oh: every(4, 2), hh: both(0, 3, 7, 11, 15), a1: both(2, 6, 10), g1: [30], a3: [0, 19], c4: [6], e4: [11, 26], g4: [22] }),
  'Hip hop': preset(90, { bd: [0, 7, 10, 16, 22, 27], sd: both(4, 12), hh: every(2), oh: [30], a1: [0, 7, 16], f1: [22], g1: [27], a3: [0], e4: [12, 16], c4: [26] }, { bass: '808', swing: 0.5, space: 0.35 }),
  Trap: preset(140, { bd: [0, 7, 10, 16, 22, 27], sd: both(8), hh: [...every(2), 13, 15, 21, 29, 31].sort((a, b) => a - b), a1: [0, 10], f1: [16], e1: [26], a4: [0], g4: [12], e4: [16], c4: [26] }, { bass: '808', tune: 'bell' }),
  Drumstep: preset(172, { bd: [0, 16, 22], sd: both(8), cp: both(8), hh: every(1), a1: [0, 3, 6, 10], f1: [16, 19, 22], g1: [26], a4: [0, 6], c5: [16], g4: [22] }, { bass: 'growl', tune: 'synth', space: 0.4 }),
  Bhangra: preset(100, { dha: both(0, 6, 8, 14), tin: both(2, 3, 5, 7, 10, 11, 13, 15), cp: both(4, 12), bd: both(0, 8), a4: [0, 3], c5: [6], g4: [10, 26], e4: [16, 19], d4: [22] }),
};
