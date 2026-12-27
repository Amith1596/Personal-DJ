import { beatToSec, clipSeconds } from '../project/tempo';
import type { Clip, LayerName, Project, Track } from '../project/types';

export type Part = {
  clipId: string;
  trackId: string;
  contentHash: string;
  layer: LayerName;
  /** Position in the set, in seconds. */
  startSec: number;
  endSec: number;
  srcStartSec: number;
  srcEndSec: number;
  stretch: number;
  pitchSemitones: number;
  gain: number;
};

/** Clips that make sound, in time order. Preview and export both play this list. */
export function toParts(project: Project): Part[] {
  const tracks = new Map<string, Track>(project.tracks.map((t) => [t.id, t]));
  return project.clips
    .filter((c) => !c.muted && c.srcEndSec > c.srcStartSec && tracks.has(c.trackId))
    .map((c) => {
      const startSec = beatToSec(project.tempoMap, c.startBeat);
      return {
        clipId: c.id, trackId: c.trackId, contentHash: tracks.get(c.trackId)!.contentHash, layer: c.layer,
        startSec, endSec: startSec + clipSeconds(c), srcStartSec: c.srcStartSec, srcEndSec: c.srcEndSec,
        stretch: c.stretch, pitchSemitones: c.pitchSemitones, gain: 10 ** (c.gainDb / 20),
      };
    })
    .sort((a, b) => a.startSec - b.startSec);
}

export const setLength = (parts: Part[]): number => parts.reduce((end, p) => Math.max(end, p.endSec), 0);

/** Same source, speed and pitch means the same baked audio, wherever the clip sits. */
export function bakeKey(p: Pick<Part, 'contentHash' | 'layer' | 'srcStartSec' | 'srcEndSec' | 'stretch' | 'pitchSemitones'>): string {
  const n = (v: number) => v.toFixed(5);
  return [p.contentHash, p.layer, n(p.srcStartSec), n(p.srcEndSec), n(p.stretch), n(p.pitchSemitones)].join('|');
}

export const needsBake = (c: Pick<Clip, 'stretch' | 'pitchSemitones'>): boolean =>
  Math.abs(c.stretch - 1) > 1e-6 || Math.abs(c.pitchSemitones) > 1e-6;
