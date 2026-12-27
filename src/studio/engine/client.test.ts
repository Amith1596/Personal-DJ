import { afterEach, describe, expect, it, vi } from 'vitest';
import { analyze, engineState, isDemo, split, stemUrl } from './client';
import { migrate } from '../project/persist';
import { emptyProject } from '../project/types';

const replies = (...bodies: [number, unknown][]) => {
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    calls.push(url);
    const [status, body] = bodies.length > 1 ? bodies.shift()! : bodies[0];
    return new Response(JSON.stringify(body), { status });
  }));
  return calls;
};
afterEach(() => vi.unstubAllGlobals());

describe('engine client', () => {
  it('says so when the engine is not running', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('refused'); }));
    expect(await engineState()).toEqual({ running: false, separator: null });
    await expect(analyze(new File([], 'a.mp3'))).rejects.toThrow('not running');
  });
  it('turns an analysed file into a track without layers', async () => {
    replies([200, { contentHash: 'h', title: 'Song', bpm: 120, beats: [], keyStrength: 0.9 }]);
    const track = await analyze(new File(['x'], 'a.mp3'));
    expect(track).toMatchObject({ id: 'h', title: 'Song', layers: [] });
    expect(track).not.toHaveProperty('keyStrength');
  });
  it('waits for the split and orders the layers', async () => {
    replies([200, { state: 'queued' }], [200, { state: 'splitting' }], [200, { state: 'ready', layers: ['drums', 'vocals', 'x'] }]);
    const seen: string[] = [];
    expect(await split('h', (s) => seen.push(s), 1)).toEqual(['vocals', 'drums']);
    expect(seen).toEqual(['queued', 'splitting']);
  });
  it('passes on the reason a split failed', async () => {
    replies([200, { state: 'failed', error: 'Out of memory' }]);
    await expect(split('h', () => {}, 1)).rejects.toThrow('Out of memory');
    replies([200, { state: 'none' }]);
    await expect(split('h', () => {}, 1)).rejects.toThrow('restarted');
    replies([503, { detail: 'No model' }]);
    await expect(split('h', () => {}, 1)).rejects.toThrow('No model');
  });
  it('serves demo layers without the engine', () => {
    expect(stemUrl('demo-x', 'bass')).toBe('/studio-demo/demo-x-bass.flac');
    expect(stemUrl('abc', 'bass')).toContain('/api/studio/stems/abc/bass');
    expect(isDemo({ contentHash: 'demo-x' } as never)).toBe(true);
  });
});

describe('stored projects', () => {
  it('reads version 1 and refuses anything else', () => {
    const p = emptyProject('p');
    expect(migrate(JSON.parse(JSON.stringify(p)))).toEqual(p);
    for (const bad of [undefined, {}, { ...p, schemaVersion: 2 }, { ...p, clips: null }, { ...p, tempoMap: [] }]) expect(migrate(bad)).toBeNull();
  });
});
