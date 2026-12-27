import { beatToSec, clipSeconds } from '../project/tempo';
import { NO_FX, type Clip, type ClipFx, type LayerName, type Project, type Track } from '../project/types';
import { bpmAt } from '../project/tempo';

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
  /** Fades in seconds, never longer than the clip. */
  fadeIn: number;
  fadeOut: number;
  in: ClipFx['in'];
  out: ClipFx['out'];
  beatSec: number;
};

/** How long an echo rings on after its clip has stopped. */
export const ECHO_TAIL = 3;

/** Clips that make sound, in time order. Preview and export both play this list. */
export function toParts(project: Project): Part[] {
  const tracks = new Map<string, Track>(project.tracks.map((t) => [t.id, t]));
  return project.clips
    .filter((c) => !c.muted && c.srcEndSec > c.srcStartSec && tracks.has(c.trackId))
    .map((c) => {
      const startSec = beatToSec(project.tempoMap, c.startBeat);
      const fx = c.fx ?? NO_FX;
      const beatSec = 60 / bpmAt(project.tempoMap, c.startBeat);
      const seconds = clipSeconds(c);
      return {
        clipId: c.id, trackId: c.trackId, contentHash: tracks.get(c.trackId)!.contentHash, layer: c.layer,
        startSec, endSec: startSec + clipSeconds(c), srcStartSec: c.srcStartSec, srcEndSec: c.srcEndSec,
        stretch: c.stretch, pitchSemitones: c.pitchSemitones, gain: 10 ** (c.gainDb / 20),
        fadeIn: Math.min(seconds / 2, fx.fadeInBeats * beatSec), fadeOut: Math.min(seconds / 2, fx.fadeOutBeats * beatSec),
        in: fx.in, out: fx.out, beatSec,
      };
    })
    .sort((a, b) => a.startSec - b.startSec);
}

export const setLength = (parts: Part[]): number => parts.reduce((end, p) => Math.max(end, p.endSec + (p.out === 'echo' && p.fadeOut ? ECHO_TAIL : 0)), 0);

/** Level of a clip at a moment, with fades that keep the loudness even when two clips cross. */
export function levelAt(p: Pick<Part, 'startSec' | 'endSec' | 'fadeIn' | 'fadeOut' | 'gain' | 'out'>, sec: number): number {
  const inTurn = p.fadeIn ? Math.min(1, Math.max(0, (sec - p.startSec) / p.fadeIn)) : 1;
  // An echo keeps the song at full level and lets the repeats carry it out.
  const outTurn = p.fadeOut && p.out !== 'echo' ? Math.min(1, Math.max(0, (p.endSec - sec) / p.fadeOut)) : 1;
  return p.gain * Math.sin((inTurn * Math.PI) / 2) * Math.sin((outTurn * Math.PI) / 2);
}

/** Same source, speed and pitch means the same baked audio, wherever the clip sits. */
export function bakeKey(p: Pick<Part, 'contentHash' | 'layer' | 'srcStartSec' | 'srcEndSec' | 'stretch' | 'pitchSemitones'>): string {
  const n = (v: number) => v.toFixed(5);
  return [p.contentHash, p.layer, n(p.srcStartSec), n(p.srcEndSec), n(p.stretch), n(p.pitchSemitones)].join('|');
}

export const needsBake = (c: Pick<Clip, 'stretch' | 'pitchSemitones'>): boolean =>
  Math.abs(c.stretch - 1) > 1e-6 || Math.abs(c.pitchSemitones) > 1e-6;
