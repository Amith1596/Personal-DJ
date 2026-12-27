import { addSong, trimClip } from '../project/edit';
import { keyDistance } from '../project/key';
import { beatToSec, bpmAt, clipEndBeat, matchStretch, MAX_STRETCH, secToBeat } from '../project/tempo';
import { NO_FX, type Beat, type Clip, type ClipFx, type Project, type Track } from '../project/types';
import { PRESETS, setBars } from '../sounds/beat';

export type RecipeId = 'overlap' | 'drums' | 'echo' | 'breakdown';
export type Option = { id: RecipeId; title: string; why: string; score: number };
/** Extra audio a recipe needs: a beat that fills the gap, or sounds from the catalogue. */
export type Extras = { beat?: Beat; sounds: string[] };
export type Join = { fromId: string; toId: string; outSec: number; inSec: number; bars: 4 | 8 | 16; recipe: RecipeId };

/** Which ways of joining two songs suit them, best first, and why. */
export function suggest(a: Track, b: Track): Option[] {
  const change = matchStretch(b.bpm, a.bpm) - 1, far = Math.abs(change) > MAX_STRETCH;
  const keys = keyDistance(a.key.camelot, b.key.camelot), clash = keys >= 3;
  const pct = `${Math.abs(change * 100).toFixed(0)}%`;
  const speed = far ? `The speeds are ${pct} apart, too far to line up` : Math.abs(change) < 0.005 ? 'The speeds already match' : `${b.title} plays ${pct} ${change > 0 ? 'faster' : 'slower'} to match`;
  const options: Option[] = [
    { id: 'overlap', title: 'Blend with a bass swap', score: (far ? -9 : 2) + (keys <= 1 ? 2 : clash ? -2 : 0) - Math.abs(change) * 10, why: `${speed}, and the keys ${clash ? 'clash, so expect some rub while both play' : 'sit well together'}. Only one bass plays at a time.` },
    { id: 'drums', title: 'Drum bridge', score: 1.5 + (clash ? 1.5 : 0), why: `${clash ? 'The keys clash, so' : 'Works with any keys, because'} only drums play between the two melodies.` },
    { id: 'echo', title: 'Echo out, then drop', score: 1 + (clash ? 1.5 : 0) + (far ? 1.5 : 0), why: `${a.title} dissolves, a riser builds for one bar, then ${b.title} lands on beat 1. The songs never overlap.` },
    { id: 'breakdown', title: 'Breakdown', score: 0.8 + (far ? 3 : 0), why: far ? `${speed}. A sparse half-time beat hides the change.` : 'A slow, dark beat gives the dance floor a breath before the next song.' },
  ];
  return options.sort((x, y) => y.score - x.score);
}

export function extrasFor(recipe: RecipeId, bpm: number, bars: number): Extras {
  const base = { ...PRESETS.House, bpm, tune: 'pluck' as const };
  if (recipe === 'drums') return { beat: setBars({ ...base, space: 0.1, hits: { bd: [0, 4, 8, 12], cp: [4, 12], oh: [2, 6, 10, 14], hh: [3, 7, 11, 15], rim: [5, 14] }, bars: 1 }, bars), sounds: [] };
  if (recipe === 'breakdown') return { beat: setBars({ ...base, space: 0.6, hits: { bd: [0, 22], cp: [8, 24], hh: [18, 26], a1: [0], e1: [16] }, bars: 2 }, bars), sounds: ['impact'] };
  return { sounds: recipe === 'echo' ? ['riser', 'impact'] : [] };
}

const fx = (c: Clip, change: Partial<ClipFx>): Clip => ({ ...c, fx: { ...(c.fx ?? NO_FX), ...change } });
const extra = (track: Track, startBeat: number, stretch = 1): Clip => ({
  id: crypto.randomUUID(), trackId: track.id, layer: track.layers[0], srcStartSec: 0, srcEndSec: track.durationSec, startBeat: Math.max(0, startBeat),
  stretch, pitchSemitones: 0, gainDb: track.kind === 'sound' ? -8 : -4, lane: 0, muted: false,
});

const barNear = (t: Track, sec: number) => t.downbeats.reduce((best, d) => (Math.abs(d - sec) < Math.abs(best - sec) ? d : best), t.downbeats[0] ?? 0);

/**
 * Join two songs. The first is cut at `outSec`, the second starts from `inSec`, both on a bar line.
 * `beat` and `sounds` are the tracks made from `extrasFor`.
 */
export function join(p: Project, j: Join, beat?: Track, sounds: Record<string, Track> = {}): Project {
  const a = p.tracks.find((t) => t.id === j.fromId), b = p.tracks.find((t) => t.id === j.toId);
  if (!a || !b || a === b) return p;
  let next = p.clips.some((c) => c.trackId === a.id) ? p : addSong(p, a.id);
  const mine = next.clips.filter((c) => c.trackId === a.id);
  const lead = mine.reduce((x, c) => (clipEndBeat(next.tempoMap, c) > clipEndBeat(next.tempoMap, x) ? c : x));
  const leadStart = beatToSec(next.tempoMap, lead.startBeat);
  const leave = Math.min(lead.srcEndSec, Math.max(lead.srcStartSec + 4, barNear(a, j.outSec)));
  const out = Math.round(secToBeat(next.tempoMap, leadStart + (leave - lead.srcStartSec) / lead.stretch));
  const length = j.bars * 4;

  for (const c of mine) {
    if (c.startBeat >= out - 0.01) next = { ...next, clips: next.clips.filter((x) => x.id !== c.id) };
    else if (clipEndBeat(next.tempoMap, c) > out + 0.01) next = trimClip(next, c.id, 'end', out);
  }
  const start = j.recipe === 'overlap' ? Math.max(0, out - length) : j.recipe === 'echo' ? out + 4 : out + length;
  const old = new Set(next.clips.map((c) => c.id));
  // The second song is placed afresh, so joining twice does not stack copies.
  next = { ...next, clips: next.clips.filter((c) => c.trackId !== b.id) };
  const from = barNear(b, j.inSec);
  const cut: Track = { ...b, beats: b.beats.map((x) => x - from).filter((x) => x > -0.01), downbeats: b.downbeats.map((x) => x - from).filter((x) => x > -0.01), durationSec: b.durationSec - from };
  const placed = addSong({ ...next, tracks: next.tracks.map((t) => (t.id === b.id ? cut : t)) }, b.id, start);
  next = { ...placed, tracks: next.tracks, clips: placed.clips.map((c) => (c.trackId === b.id && !old.has(c.id) ? { ...c, srcStartSec: from, srcEndSec: b.durationSec } : c)) };

  const inFx: Partial<ClipFx> = j.recipe === 'overlap' ? { in: 'bassSwap', fadeInBeats: length } : j.recipe === 'breakdown' ? { in: 'filter', fadeInBeats: 4 } : {};
  const outFx: Partial<ClipFx> = j.recipe === 'overlap' ? { out: 'bassSwap', fadeOutBeats: length } : j.recipe === 'breakdown' ? { out: 'filter', fadeOutBeats: 8 } : { out: 'echo', fadeOutBeats: 2 };
  const map = next.tempoMap;
  next = { ...next, clips: next.clips.map((c) => (c.trackId === b.id ? fx(c, inFx) : c.trackId === a.id && Math.abs(clipEndBeat(map, c) - out) < 0.1 ? fx(c, outFx) : c)) };

  const more: Clip[] = [];
  if (beat && start > out) more.push(extra(beat, out, bpmAt(map, out) / beat.bpm));
  if (sounds.riser) more.push(extra(sounds.riser, secToBeat(map, beatToSec(map, start) - sounds.riser.durationSec)));
  if (sounds.impact) more.push(extra(sounds.impact, start));
  const kinds = [beat, ...Object.values(sounds)].filter((t): t is Track => !!t);
  const known = new Set(next.tracks.map((t) => t.id));
  return { ...next, tracks: [...next.tracks, ...kinds.filter((t) => !known.has(t.id))], clips: [...next.clips, ...more] };
}
