import { describe, expect, it } from 'vitest';
import { levelAt, setLength, toParts } from '../audio/schedule';
import { addSong, addTrack, scaleTempo, tweakClip } from '../project/edit';
import { clipEndBeat } from '../project/tempo';
import { emptyProject, type Track } from '../project/types';
import { beatTrack } from '../sounds/beat';
import { SOUNDS, soundTrack } from '../sounds/catalogue';
import { extrasFor, join, suggest, type RecipeId } from './transitions';

const song = (id: string, bpm: number, camelot: string, first = 0): Track => {
  const beats = Array.from({ length: Math.floor((120 * bpm) / 60) }, (_, i) => first + (i * 60) / bpm).filter((b) => b < 120);
  return { id, contentHash: id, title: id, durationSec: 120, bpm, key: { tonic: 'A', scale: 'minor', camelot }, beats, downbeats: beats.filter((_, i) => i % 4 === 0), sections: [{ label: 'verse', startSec: 0, endSec: 120 }], layers: ['mix'] };
};
const two = (b = song('b', 126, '8A', 0.4)) => addSong([song('a', 120, '8A'), b].reduce(addTrack, emptyProject('p')), 'a');

describe('suggest', () => {
  it('blends songs that fit, and keeps apart songs that do not', () => {
    expect(suggest(song('a', 120, '8A'), song('b', 122, '8A'))[0].id).toBe('overlap');
    expect(suggest(song('a', 120, '8A'), song('b', 121, '2A'))[0].id).not.toBe('overlap');
    expect(suggest(song('a', 120, '8A'), song('b', 85, '8A')).at(-1)!.id).toBe('overlap');
  });
});

describe('join', () => {
  const run = (recipe: RecipeId) => {
    const p = two();
    const need = extrasFor(recipe, 120, 8);
    const beat = need.beat && beatTrack(need.beat, 'Bridge', 'bridge');
    const sounds = Object.fromEntries(need.sounds.map((id) => [id, soundTrack(id, `s-${id}`, SOUNDS.find((s) => s.id === id)!.make().length / 44100)]));
    return join(p, { fromId: 'a', toId: 'b', outSec: 60, inSec: 20, bars: 8, recipe }, beat, sounds);
  };
  it.each([['overlap', 88], ['drums', 152], ['echo', 124], ['breakdown', 152]] as const)('%s starts song two on its bar', (recipe, at) => {
    const p = run(recipe);
    const a = p.clips.find((c) => c.trackId === 'a')!, b = p.clips.filter((c) => c.trackId === 'b');
    expect(clipEndBeat(p.tempoMap, a)).toBeCloseTo(120, 3);
    expect(b).toHaveLength(1);
    expect(b[0].startBeat).toBeCloseTo(at, 3);
    expect(b[0].stretch).toBeCloseTo(120 / 126, 4);
    expect(p.tracks.find((t) => t.id === 'b')!.beats[0]).toBe(0.4);
    // Song two enters on one of its own bar lines.
    expect(p.tracks.find((t) => t.id === 'b')!.downbeats.some((d) => Math.abs(d - b[0].srcStartSec) < 1e-6)).toBe(true);
    const bridge = p.clips.find((c) => c.trackId === 'bridge');
    if (recipe === 'drums') expect(clipEndBeat(p.tempoMap, bridge!)).toBeCloseTo(at, 3);
    const impact = p.clips.find((c) => c.trackId === 's-impact');
    if (impact) expect(impact.startBeat).toBeCloseTo(at, 3);
  });
  it('can be done again without stacking copies', () => {
    const j = { fromId: 'a', toId: 'b', outSec: 60, inSec: 20, bars: 4, recipe: 'overlap' } as const;
    expect(join(join(two(), j), j).clips).toHaveLength(2);
    expect(join(two(), { ...j, toId: 'a' }).clips).toHaveLength(1);
  });
});

describe('fades and corrections', () => {
  it('keeps the loudness level through a blend', () => {
    const p = join(two(), { fromId: 'a', toId: 'b', outSec: 60, inSec: 20, bars: 8, recipe: 'overlap' });
    const [a, b] = toParts(p);
    for (const sec of [45, 50, 55, 59]) expect(levelAt(a, sec) ** 2 + levelAt(b, sec) ** 2).toBeCloseTo(1, 3);
  });
  it('leaves room for an echo to ring out', () => {
    let p = two();
    const { id } = p.clips[0];
    const before = setLength(toParts(p));
    p = tweakClip(p, id, { gainDb: -3, fx: { out: 'echo', fadeOutBeats: 4 } });
    expect(setLength(toParts(p))).toBeCloseTo(before + 3, 5);
    expect(p.clips[0]).toMatchObject({ gainDb: -3, fx: { out: 'echo', fadeInBeats: 0 } });
    expect(tweakClip(p, 'none', { gainDb: 1 })).toBe(p);
  });
  it('halves and doubles the speed a song is read at', () => {
    const p = [song('x', 87, '8A', 0.2)].reduce(addTrack, emptyProject('p'));
    const fast = scaleTempo(p, 'x', 'double');
    expect(fast.tracks[0].bpm).toBe(174);
    expect(fast.tracks[0].beats[1] - fast.tracks[0].beats[0]).toBeCloseTo(60 / 174, 6);
    expect(scaleTempo(fast, 'x', 'half').tracks[0].bpm).toBe(87);
    expect(scaleTempo(fast, 'x', 'double')).toBe(fast);
  });
});
