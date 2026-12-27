import { describe, expect, it } from 'vitest';
import {
  addPart, addSong, addTrack, endOfSet, keyCue, localBpm, moveClip, offTempo, removeClip, removeTrack,
  setLayers, setMuted, shiftBeat, setTempo, trimClip,
} from './edit';
import { camelot } from './key';
import { beatToSec, clipSeconds } from './tempo';
import { emptyProject, type Clip, type LayerName, type Project, type Track } from './types';

function track(id: string, bpm: number, tonic = 'A', first = 0.37, durationSec = 60): Track {
  const step = 60 / bpm;
  const beats = Array.from({ length: Math.floor((durationSec - first) / step) }, (_, i) => first + i * step);
  return {
    id, contentHash: id, title: id, durationSec, bpm: Math.round(bpm * 100) / 100, beats,
    key: { tonic, scale: 'minor', camelot: camelot(tonic, 'minor') },
    downbeats: beats.filter((_, i) => i % 4 === 0), sections: [], layers: ['vocals', 'melody', 'bass', 'drums'],
  };
}
let n = 0;
const id = () => `c${n++}`;
const set = (...tracks: Track[]): Project => tracks.reduce(addTrack, emptyProject('p'));
const last = (p: Project) => p.clips[p.clips.length - 1];
const part = (t: Track, layer: LayerName, bar = 4, bars = 4) => ({
  trackId: t.id, layer, srcStartSec: t.downbeats[bar], srcEndSec: t.downbeats[bar + bars],
});

/** Distance in ms from each beat inside a clip to the nearest beat of the set. */
function gridErrors(p: Project, c: Clip): number[] {
  const t = p.tracks.find((x) => x.id === c.trackId)!;
  const start = beatToSec(p.tempoMap, c.startBeat);
  // A double-time song has a beat on every half beat of the set.
  const double = (localBpm(t) * c.stretch) / p.tempoMap[0].bpm > 1.5;
  const beat = 60 / p.tempoMap[0].bpm / (double ? 2 : 1);
  return t.beats.filter((b) => b >= c.srcStartSec && b < c.srcEndSec).map((b) => {
    const at = start + (b - c.srcStartSec) / c.stretch;
    return Math.abs(at / beat - Math.round(at / beat)) * beat * 1000;
  });
}

describe('placing songs', () => {
  const a = track('a', 120), b = track('b', 126.3, 'E', 0.11);
  it('takes the set tempo from the first song and does not stretch it', () => {
    const p = addSong(set(a, b), 'a', undefined, id);
    expect(p.clips).toHaveLength(4);
    expect(p.tempoMap[0].bpm).toBeCloseTo(120, 6);
    expect(p.clips.every((c) => c.stretch === 1)).toBe(true);
  });
  it('puts the second song after the first, in time, on a bar', () => {
    const one = addSong(set(a, b), 'a', undefined, id);
    const p = addSong(one, 'b', undefined, id);
    const c = last(p);
    expect(c.stretch).toBeCloseTo(120 / 126.3, 4);
    expect(c.startBeat).toBeGreaterThan(endOfSet(one) - 4);
    const down = beatToSec(p.tempoMap, c.startBeat) + b.downbeats[0] / c.stretch;
    expect((down / 0.5) % 4).toBeCloseTo(0, 3);
    expect(Math.max(...gridErrors(p, c))).toBeLessThan(5);
  });
  it('does nothing for a song that is not split yet', () => {
    const p = setLayers(set(a), 'a', []);
    expect(addSong(p, 'a')).toBe(p);
  });
});

describe('snap accuracy', () => {
  it('lands every beat within 20 ms, wherever the clip is dropped', () => {
    for (const bpm of [100, 104.7, 118, 126.31, 128, 140, 64, 236]) {
      const a = track('a', 118), b = track('b', bpm, 'A', 0.29);
      const base = addSong(set(a, b), 'a', undefined, id);
      for (const drop of [0, 0.3, 7.49, 33.51, 61.9]) {
        const p = addPart(base, part(b, 'vocals'), drop, id());
        expect(offTempo(p, last(p))).toBe(false);
        expect(Math.max(...gridErrors(p, last(p)))).toBeLessThan(20);
        expect(Math.abs(last(p).startBeat - drop)).toBeLessThanOrEqual(1);
      }
    }
  });
  it('leaves the clip where it is put when snapping is off', () => {
    const a = track('a', 120);
    const p = addPart(addSong(set(a), 'a', undefined, id), part(a, 'vocals'), 0, 'x');
    expect(last(moveClip(p, 'x', 5.37, true)).startBeat).toBeCloseTo(5.37);
    expect(last(moveClip(p, 'x', -3)).startBeat).toBeGreaterThanOrEqual(0);
  });
  it('keeps a song that is too far off at its own speed and says so', () => {
    const a = track('a', 120), b = track('b', 90);
    const p = addPart(addSong(set(a, b), 'a', undefined, id), part(b, 'drums'), 8, id());
    expect(last(p).stretch).toBe(1);
    expect(offTempo(p, last(p))).toBe(true);
  });
});

describe('keys', () => {
  const a = track('a', 120, 'A');
  const over = (tonic: string, layer: LayerName) => {
    const b = track('b', 120, tonic);
    return addPart(addSong(set(a, b), 'a', undefined, id), part(b, layer), 16, id());
  };
  it('shifts a clashing vocal by one semitone when that fixes it', () => {
    const p = over('A#', 'vocals');
    expect(last(p).pitchSemitones).toBe(-1);
    expect(keyCue(p, last(p))).toBe('good');
  });
  it('leaves matching keys and drums alone', () => {
    expect(last(over('E', 'vocals')).pitchSemitones).toBe(0);
    expect(last(over('A#', 'drums')).pitchSemitones).toBe(0);
    const p = over('A#', 'drums');
    expect(keyCue(p, last(p))).toBeNull();
  });
  it('shifts all tonal layers of a song together', () => {
    const b = track('b', 120, 'A#');
    const p = addSong(addSong(set(a, b), 'a', undefined, id), 'b', 8, id);
    expect(p.clips.slice(4).map((c) => c.pitchSemitones)).toEqual([-1, -1, -1, 0]);
  });
});

describe('trim', () => {
  const a = track('a', 120, 'A', 0);
  const base = addPart(set(a), part(a, 'vocals', 4, 4), 8, 'x');
  it('cuts either edge on a beat without moving the audio', () => {
    const p = trimClip(base, 'x', 'start', 12.2);
    expect(last(p).startBeat).toBeCloseTo(12);
    expect(last(p).srcStartSec - last(base).srcStartSec).toBeCloseTo(2);
    const q = trimClip(p, 'x', 'end', 16);
    expect(clipSeconds(last(q))).toBeCloseTo(2);
  });
  it('can open a clip back up, but not past the song', () => {
    const p = trimClip(trimClip(base, 'x', 'start', 0), 'x', 'end', 9999);
    expect(last(p).srcStartSec).toBeCloseTo(4);
    expect(last(p).srcEndSec).toBe(60);
    expect(clipSeconds(last(trimClip(base, 'x', 'end', 0)))).toBeCloseTo(0.1);
  });
});

describe('tempo of the set', () => {
  it('moves every clip and stays in time', () => {
    const a = track('a', 120), b = track('b', 126, 'A');
    const p = setTempo(addSong(addSong(set(a, b), 'a', undefined, id), 'b', undefined, id), 124);
    expect(p.tempoMap[0].bpm).toBe(124);
    for (const c of p.clips) expect(Math.max(...gridErrors(p, c))).toBeLessThan(5);
  });
  it('stops at 20% for the clip that is stretched the most', () => {
    const a = track('a', 100);
    const p = setTempo(addSong(set(a), 'a', undefined, id), 180);
    expect(p.tempoMap[0].bpm).toBeCloseTo(120);
    expect(last(p).stretch).toBeCloseTo(1.2);
  });
});

describe('correcting the beat', () => {
  const a = track('a', 120), b = track('b', 126);
  const p = addSong(addSong(set(a, b), 'a', undefined, id), 'b', undefined, id);
  it('moves half a beat and puts the clips back on the grid', () => {
    const q = shiftBeat(p, 'b', 'half');
    const fixed = q.tracks[1];
    expect(fixed.beats[0] - b.beats[0]).toBeCloseTo(30 / 126);
    expect(Math.max(...gridErrors(q, last(q)))).toBeLessThan(5);
    expect(q.clips.slice(0, 4)).toEqual(p.clips.slice(0, 4));
    expect(q.overrides).toHaveLength(1);
  });
  it('moves beat 1 round the bar and back in four steps', () => {
    const one = shiftBeat(p, 'b', 'one');
    expect(one.tracks[1].downbeats[0]).toBeCloseTo(b.beats[1]);
    const four = [0, 0, 0].reduce((x) => shiftBeat(x, 'b', 'one'), one);
    expect(four.tracks[1].downbeats).toEqual(b.downbeats);
    expect(shiftBeat(p, 'nope', 'one')).toBe(p);
  });
});

describe('housekeeping', () => {
  const a = track('a', 120);
  const p = addSong(set(a), 'a', undefined, id);
  it('mutes, removes and measures', () => {
    const first = p.clips[0].id;
    expect(setMuted(p, [first], true).clips.filter((c) => c.muted)).toHaveLength(1);
    expect(removeClip(p, first).clips).toHaveLength(3);
    expect(removeClip(p, 'nope')).toBe(p);
    expect(moveClip(p, 'nope', 3)).toBe(p);
    expect(removeTrack(p, 'a')).toMatchObject({ tracks: [], clips: [] });
    expect(localBpm({ ...a, beats: [] })).toBe(120);
  });
});
