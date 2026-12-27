import { cueFor, keyDistance, resolvingShift, transpose, type KeyCue } from './key';
import { beatToSec, bpmAt, clipEndBeat, fitOf, matchStretch, MAX_STRETCH, secToBeat } from './tempo';
import { NO_FX, TONAL, type Clip, type ClipFx, type LayerName, type Project, type Track } from './types';

/** Every edit takes a project and returns a new one. Nothing here touches audio. */

const EPS = 1e-6;
const MIN_CLIP_SEC = 0.1;

const trackOf = (p: Project, id: string): Track | undefined => p.tracks.find((t) => t.id === id);
const replaceClip = (p: Project, clip: Clip): Project => ({ ...p, clips: p.clips.map((c) => (c.id === clip.id ? clip : c)) });

/** Tempo of one stretch of a song, measured from its beats. */
export function localBpm(track: Track, fromSec = 0, toSec = track.durationSec): number {
  const beats = track.beats.filter((b) => b >= fromSec - 0.02 && b <= toSec + 0.02);
  if (beats.length < 5) return track.bpm;
  return (60 * (beats.length - 1)) / (beats[beats.length - 1] - beats[0]);
}

/** Beats between the start of a clip and the first real beat inside it. */
function leadBeats(p: Project, clip: Clip, grid: number[] | undefined): number {
  const first = grid?.find((b) => b >= clip.srcStartSec - 0.005);
  if (first === undefined || first >= clip.srcEndSec) return 0;
  const seconds = Math.max(0, first - clip.srcStartSec) / clip.stretch;
  return (seconds * bpmAt(p.tempoMap, Math.max(0, clip.startBeat))) / 60;
}

/** Nearest start that puts the clip's own beats on the set's beats. */
export function snapStart(p: Project, clip: Clip, wanted: number, every: 1 | 4 = 1): number {
  const track = trackOf(p, clip.trackId);
  const lead = leadBeats(p, { ...clip, startBeat: wanted }, every === 4 ? track?.downbeats : track?.beats);
  let start = Math.round((wanted + lead) / every) * every - lead;
  while (start < -EPS) start += every;
  return Math.max(0, start);
}

function fitTempo(p: Project, clip: Clip): Clip {
  const track = trackOf(p, clip.trackId);
  if (!track || track.kind === 'sound') return { ...clip, stretch: 1 };
  const bpm = localBpm(track, clip.srcStartSec, clip.srcEndSec);
  const stretch = matchStretch(bpm, bpmAt(p.tempoMap, Math.max(0, clip.startBeat)));
  // Below 0.005% nobody can hear it, and skipping it saves a bake.
  if (Math.abs(stretch - 1) < 5e-5 || fitOf(stretch) === 'over') return { ...clip, stretch: 1 };
  return { ...clip, stretch };
}

/** True when a clip could not be brought to the set's tempo within 20%. */
export function offTempo(p: Project, clip: Clip): boolean {
  const track = trackOf(p, clip.trackId);
  if (!track || track.kind === 'sound') return false;
  const wanted = matchStretch(localBpm(track, clip.srcStartSec, clip.srcEndSec), bpmAt(p.tempoMap, clip.startBeat));
  return Math.abs(wanted / clip.stretch - 1) > 0.005;
}

/** Tonal clips of other songs that sound at the same time. */
function tonalOverlaps(p: Project, clip: Clip): Clip[] {
  if (!TONAL.includes(clip.layer)) return [];
  const end = clipEndBeat(p.tempoMap, clip);
  return p.clips.filter(
    (c) => c.id !== clip.id && !c.muted && c.trackId !== clip.trackId && TONAL.includes(c.layer) &&
      c.startBeat < end - EPS && clipEndBeat(p.tempoMap, c) > clip.startBeat + EPS,
  );
}

const keyOf = (p: Project, clip: Clip) => {
  const track = trackOf(p, clip.trackId);
  return track && transpose(track.key, clip.pitchSemitones);
};

/** Worst key distance between a clip and what plays under it, or null if nothing does. */
export function keyCue(p: Project, clip: Clip): KeyCue | null {
  const own = keyOf(p, clip);
  const others = tonalOverlaps(p, clip);
  if (!own || !others.length) return null;
  return cueFor(Math.max(...others.map((c) => keyDistance(own.camelot, keyOf(p, c)!.camelot))));
}

function fitKey(p: Project, clip: Clip): Clip {
  const track = trackOf(p, clip.trackId);
  const other = track && tonalOverlaps(p, clip)[0];
  return { ...clip, pitchSemitones: other ? resolvingShift(track.key, keyOf(p, other)!) : 0 };
}

/** What a clip becomes when let go at a beat: in time, on the grid, in key. */
export function settle(p: Project, clip: Clip, beat: number, free = false, every: 1 | 4 = 1): Clip {
  const timed = fitTempo(p, { ...clip, startBeat: Math.max(0, beat) });
  const placed = { ...timed, startBeat: free ? Math.max(0, beat) : snapStart(p, timed, beat, every) };
  return fitKey(p, placed);
}

export const endOfSet = (p: Project): number => p.clips.reduce((end, c) => Math.max(end, clipEndBeat(p.tempoMap, c)), 0);

export function addTrack(p: Project, track: Track): Project {
  const known = p.tracks.some((t) => t.id === track.id);
  return { ...p, tracks: known ? p.tracks.map((t) => (t.id === track.id ? track : t)) : [...p.tracks, track] };
}

export function setLayers(p: Project, trackId: string, layers: LayerName[]): Project {
  return { ...p, tracks: p.tracks.map((t) => (t.id === trackId ? { ...t, layers } : t)) };
}

export function removeTrack(p: Project, trackId: string): Project {
  return { ...p, tracks: p.tracks.filter((t) => t.id !== trackId), clips: p.clips.filter((c) => c.trackId !== trackId) };
}

/**
 * Correct a song whose beat was heard wrong: by half a beat, or by moving beat 1.
 * Its clips are placed again so they sit on the corrected beat.
 */
export function shiftBeat(p: Project, trackId: string, by: 'half' | 'one'): Project {
  const track = trackOf(p, trackId);
  if (!track || track.beats.length < 8) return p;
  let { beats } = track;
  let first = beats.findIndex((b) => Math.abs(b - track.downbeats[0]) < 0.01);
  if (by === 'half') beats = beats.slice(0, -1).map((b, i) => (b + beats[i + 1]) / 2);
  else first = (first + 1) % 4;
  const fixed = { ...track, beats, downbeats: beats.filter((_, i) => i % 4 === first % 4) };
  const next: Project = {
    ...addTrack(p, fixed),
    overrides: [...p.overrides.filter((o) => o.trackId !== trackId || o.field !== 'downbeat'), { trackId, field: 'downbeat', value: fixed.downbeats[0] }],
  };
  return { ...next, clips: next.clips.map((c) => (c.trackId === trackId ? { ...c, startBeat: snapStart(next, c, c.startBeat, 1) } : c)) };
}

const newClip = (id: string, trackId: string, layer: LayerName, from: number, to: number): Clip => ({
  id, trackId, layer, srcStartSec: from, srcEndSec: to, startBeat: 0,
  stretch: 1, pitchSemitones: 0, gainDb: 0, lane: 0, muted: false,
});

/** The first song on the timeline sets the tempo of the set. */
function withTempoFrom(p: Project, track: Track, from: number, to: number): Project {
  return p.clips.length || track.kind === 'sound' ? p : { ...p, tempoMap: [{ beat: 0, bpm: localBpm(track, from, to) }] };
}

/** Put a whole song on the timeline, all layers together, on a bar line. */
export function addSong(p: Project, trackId: string, beat = endOfSet(p), makeId: () => string = () => crypto.randomUUID()): Project {
  const track = trackOf(p, trackId);
  if (!track?.layers.length) return p;
  const set = withTempoFrom(p, track, 0, track.durationSec);
  // Once a song is split its parts replace the whole.
  const parts = track.layers.filter((l) => l !== 'mix');
  const clips = (parts.length ? parts : track.layers).map((layer) => settle(set, newClip(makeId(), trackId, layer, 0, track.durationSec), beat, false, 4));
  // Layers of one song must move in key together, or the song clashes with itself.
  const shift = clips.find((c) => c.pitchSemitones)?.pitchSemitones ?? 0;
  const together = clips.map((c) => (TONAL.includes(c.layer) ? { ...c, pitchSemitones: shift } : c));
  return { ...set, clips: [...set.clips, ...together] };
}

export type PartRef = { trackId: string; layer: LayerName; srcStartSec: number; srcEndSec: number };

/** Take one part of one layer and place it as its own clip. */
export function addPart(p: Project, part: PartRef, beat: number, id: string = crypto.randomUUID(), free = false): Project {
  const track = trackOf(p, part.trackId);
  if (!track || part.srcEndSec - part.srcStartSec < MIN_CLIP_SEC) return p;
  const set = withTempoFrom(p, track, part.srcStartSec, part.srcEndSec);
  return { ...set, clips: [...set.clips, settle(set, newClip(id, part.trackId, part.layer, part.srcStartSec, part.srcEndSec), beat, free)] };
}

export function moveClip(p: Project, id: string, beat: number, free = false): Project {
  const clip = p.clips.find((c) => c.id === id);
  if (!clip) return p;
  const moved = settle(p, clip, beat, free);
  if (Math.abs(moved.startBeat - clip.startBeat) < EPS && moved.pitchSemitones === clip.pitchSemitones) return p;
  return replaceClip(p, moved);
}

/** Drag one edge to a beat of the set. The audio under the clip stays where it is. */
export function trimClip(p: Project, id: string, edge: 'start' | 'end', beat: number): Project {
  const clip = p.clips.find((c) => c.id === id);
  const track = clip && trackOf(p, clip.trackId);
  if (!clip || !track) return p;
  const map = p.tempoMap;
  const startSec = beatToSec(map, clip.startBeat);
  const at = beatToSec(map, Math.max(0, Math.round(beat)));
  const src = clip.srcStartSec + (at - startSec) * clip.stretch;
  if (edge === 'end') {
    const end = Math.min(track.durationSec, Math.max(clip.srcStartSec + MIN_CLIP_SEC, src));
    return Math.abs(end - clip.srcEndSec) < EPS ? p : replaceClip(p, { ...clip, srcEndSec: end });
  }
  const from = Math.min(clip.srcEndSec - MIN_CLIP_SEC, Math.max(0, src));
  if (Math.abs(from - clip.srcStartSec) < EPS) return p;
  const startBeat = secToBeat(map, startSec + (from - clip.srcStartSec) / clip.stretch);
  return replaceClip(p, { ...clip, srcStartSec: from, startBeat: Math.max(0, startBeat) });
}

/** Volume, pitch and fades of one clip. */
export function tweakClip(p: Project, id: string, change: Partial<Pick<Clip, 'gainDb' | 'pitchSemitones'>> & { fx?: Partial<ClipFx> }): Project {
  const clip = p.clips.find((c) => c.id === id);
  if (!clip) return p;
  const { fx, ...rest } = change;
  return replaceClip(p, { ...clip, ...rest, ...(fx ? { fx: { ...(clip.fx ?? NO_FX), ...fx } } : {}) });
}

/** Put a copy of a clip straight after it. */
export function repeatClip(p: Project, id: string, copyId: string = crypto.randomUUID()): Project {
  const clip = p.clips.find((c) => c.id === id);
  return clip ? { ...p, clips: [...p.clips, { ...clip, id: copyId, startBeat: clipEndBeat(p.tempoMap, clip) }] } : p;
}

/** Cut a clip in two at a beat of the set. */
export function splitClip(p: Project, id: string, beat: number, newId: string = crypto.randomUUID()): Project {
  const clip = p.clips.find((c) => c.id === id);
  if (!clip) return p;
  const src = clip.srcStartSec + (beatToSec(p.tempoMap, beat) - beatToSec(p.tempoMap, clip.startBeat)) * clip.stretch;
  if (src < clip.srcStartSec + MIN_CLIP_SEC || src > clip.srcEndSec - MIN_CLIP_SEC) return p;
  const fx = clip.fx ?? NO_FX;
  const left = { ...clip, srcEndSec: src, ...(clip.fx ? { fx: { ...fx, fadeOutBeats: 0 } } : {}) };
  const right = { ...clip, id: newId, srcStartSec: src, startBeat: beat, ...(clip.fx ? { fx: { ...fx, fadeInBeats: 0 } } : {}) };
  return { ...p, clips: p.clips.flatMap((c) => (c.id === id ? [left, right] : [c])) };
}

/** Swap in a new version of a loop. Every copy on the timeline follows. */
export function replaceLoop(p: Project, loop: Track): Project {
  const next = addTrack(p, loop);
  return { ...next, clips: next.clips.map((c) => (c.trackId === loop.id ? fitTempo(next, { ...c, srcStartSec: 0, srcEndSec: loop.durationSec }) : c)) };
}

/** Read a song as twice or half as fast. Its beats are doubled or thinned to match. */
export function scaleTempo(p: Project, trackId: string, by: 'double' | 'half'): Project {
  const track = trackOf(p, trackId);
  if (!track || track.beats.length < 8 || (by === 'double' ? track.bpm > 110 : track.bpm < 100)) return p;
  const first = Math.max(0, track.beats.findIndex((b) => Math.abs(b - track.downbeats[0]) < 0.01));
  const beats = by === 'half' ? track.beats.filter((_, i) => (i - first) % 2 === 0)
    : track.beats.flatMap((b, i) => (i + 1 < track.beats.length ? [b, (b + track.beats[i + 1]) / 2] : [b]));
  const start = beats.findIndex((b) => Math.abs(b - track.downbeats[0]) < 0.01);
  const fixed = { ...track, bpm: by === 'half' ? track.bpm / 2 : track.bpm * 2, beats, downbeats: beats.filter((_, i) => i >= start && (i - start) % 4 === 0) };
  return { ...addTrack(p, fixed), overrides: [...p.overrides.filter((o) => o.trackId !== trackId || o.field !== 'bpm'), { trackId, field: 'bpm', value: fixed.bpm }] };
}

export const removeClip = (p: Project, id: string): Project =>
  p.clips.some((c) => c.id === id) ? { ...p, clips: p.clips.filter((c) => c.id !== id) } : p;

export function setMuted(p: Project, ids: string[], muted: boolean): Project {
  return { ...p, clips: p.clips.map((c) => (ids.includes(c.id) && c.muted !== muted ? { ...c, muted } : c)) };
}

/** Change the tempo of the whole set, as far as every clip can follow within 20%. */
export function setTempo(p: Project, bpm: number): Project {
  const now = p.tempoMap[0].bpm;
  const following = p.clips.filter((c) => !offTempo(p, c));
  const low = Math.max(60, ...following.map((c) => (now * (1 - MAX_STRETCH)) / c.stretch));
  const high = Math.min(200, ...following.map((c) => (now * (1 + MAX_STRETCH)) / c.stretch));
  const next = Math.min(high, Math.max(low, bpm));
  if (!Number.isFinite(next) || Math.abs(next - now) < EPS) return p;
  const ids = new Set(following.map((c) => c.id));
  return {
    ...p,
    tempoMap: p.tempoMap.map((t) => ({ ...t, bpm: (t.bpm * next) / now })),
    clips: p.clips.map((c) => (ids.has(c.id) ? { ...c, stretch: Math.abs((c.stretch * next) / now - 1) < 5e-5 ? 1 : (c.stretch * next) / now } : c)),
  };
}
