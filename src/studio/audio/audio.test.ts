import { describe, expect, it } from 'vitest';
import { emptyProject, type Clip, type Track } from '../project/types';
import { limit } from './limiter';
import { bakeKey, needsBake, setLength, toParts } from './schedule';
import { encodeWav } from './wav';

const track = { id: 't', contentHash: 'h', bpm: 120 } as Track;
const clip = (c: Partial<Clip>): Clip => ({
  id: 'c', trackId: 't', layer: 'vocals', srcStartSec: 10, srcEndSec: 20, startBeat: 0,
  stretch: 1, pitchSemitones: 0, gainDb: 0, lane: 0, muted: false, ...c,
});

describe('schedule', () => {
  it('places clips in seconds and orders them', () => {
    const project = {
      ...emptyProject('p'), tracks: [track],
      clips: [clip({ id: 'b', startBeat: 8, stretch: 2, gainDb: -6 }), clip({ id: 'a' }), clip({ id: 'm', muted: true }), clip({ id: 'x', trackId: 'gone' })],
    };
    const parts = toParts(project);
    expect(parts.map((p) => p.clipId)).toEqual(['a', 'b']);
    expect(parts[1]).toMatchObject({ startSec: 4, endSec: 9 });
    expect(parts[1].gain).toBeCloseTo(0.501, 3);
    expect(setLength(parts)).toBe(10);
  });
  it('bakes once per source, speed and pitch', () => {
    const [a] = toParts({ ...emptyProject('p'), tracks: [track], clips: [clip({})] });
    expect(bakeKey(a)).toBe(bakeKey({ ...a, layer: 'vocals' }));
    expect(bakeKey(a)).not.toBe(bakeKey({ ...a, stretch: 1.01 }));
    expect(needsBake(clip({}))).toBe(false);
    expect(needsBake(clip({ pitchSemitones: 1 }))).toBe(true);
  });
});

describe('limiter', () => {
  const ceiling = 10 ** (-1 / 20);
  it('leaves a quiet mix untouched', () => {
    const quiet = Float32Array.from({ length: 1000 }, (_, i) => Math.sin(i / 9) * 0.5);
    const copy = quiet.slice();
    limit([quiet], 44100);
    expect(quiet).toEqual(copy);
  });
  it('holds every sample at the ceiling and keeps the stereo balance', () => {
    const left = Float32Array.from({ length: 44100 }, (_, i) => Math.sin(i / 20) * (i > 20000 && i < 21000 ? 3 : 0.4));
    const right = left.map((v) => v / 2);
    limit([left, right], 44100);
    expect(Math.max(...left.map(Math.abs))).toBeLessThanOrEqual(ceiling + 1e-6);
    for (let i = 20100; i < 20900; i += 7) expect(right[i]).toBeCloseTo(left[i] / 2, 2);
    expect(left[100]).toBeCloseTo(Math.sin(5) * 0.4, 5);
  });
});

describe('wav', () => {
  it('writes a valid header and clamps', () => {
    const view = new DataView(encodeWav([new Float32Array([0, 1, 2]), new Float32Array([0, -1, -2])], 44100));
    expect(view.byteLength).toBe(44 + 12);
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint16(22, true)).toBe(2);
    expect([4, 5].map((i) => view.getInt16(44 + i * 2, true))).toEqual([32767, -32767]);
  });
});
