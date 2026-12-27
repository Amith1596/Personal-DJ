import { expect, it } from 'vitest';
import { emptyProject, type Clip, type Track } from '../project/types';
import { toRows } from './layout';

it('gives overlapping clips of one layer their own rows', () => {
  const clip = (id: string, layer: Clip['layer'], startBeat: number): Clip => ({
    id, trackId: 't', layer, srcStartSec: 0, srcEndSec: 4, startBeat, stretch: 1, pitchSemitones: 0, gainDb: 0, lane: 0, muted: false,
  });
  const project = {
    ...emptyProject('p'), tracks: [{ id: 't' } as Track],
    clips: [clip('d', 'drums', 0), clip('v3', 'vocals', 8), clip('v1', 'vocals', 0), clip('v2', 'vocals', 4)],
  };
  expect(toRows(project).map((r) => [r.key, r.clips.map((c) => c.id)])).toEqual([
    ['t:vocals:0', ['v1', 'v3']], ['t:vocals:1', ['v2']], ['t:drums:0', ['d']],
  ]);
});
