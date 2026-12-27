import type { Clip, TempoPoint } from './types';

/** Seconds from the start of the set to a beat. */
export function beatToSec(map: TempoPoint[], beat: number): number {
  let seconds = 0;
  for (let i = 0; i < map.length; i++) {
    const from = i === 0 ? 0 : map[i].beat;
    const to = map[i + 1]?.beat ?? Infinity;
    if (beat <= to) return seconds + ((beat - from) * 60) / map[i].bpm;
    seconds += ((to - from) * 60) / map[i].bpm;
  }
  return seconds;
}

export function secToBeat(map: TempoPoint[], sec: number): number {
  let seconds = 0;
  for (let i = 0; i < map.length; i++) {
    const from = i === 0 ? 0 : map[i].beat;
    const to = map[i + 1]?.beat ?? Infinity;
    const length = ((to - from) * 60) / map[i].bpm;
    if (sec <= seconds + length) return from + ((sec - seconds) * map[i].bpm) / 60;
    seconds += length;
  }
  return 0;
}

export function bpmAt(map: TempoPoint[], beat: number): number {
  return map.reduce((bpm, p) => (p.beat <= beat ? p.bpm : bpm), map[0].bpm);
}

/** How long a clip sounds on the timeline. */
export const clipSeconds = (c: Pick<Clip, 'srcStartSec' | 'srcEndSec' | 'stretch'>) => (c.srcEndSec - c.srcStartSec) / c.stretch;

export function clipEndBeat(map: TempoPoint[], c: Clip): number {
  return secToBeat(map, beatToSec(map, c.startBeat) + clipSeconds(c));
}

/**
 * Speed that makes a song fit the set's tempo. Half and double time count as
 * a match, so a 70 BPM song sits on a 140 BPM set without being stretched.
 */
export function matchStretch(songBpm: number, setBpm: number): number {
  const options = [setBpm / songBpm, setBpm / 2 / songBpm, (setBpm * 2) / songBpm];
  return options.reduce((a, b) => (Math.abs(Math.log(b)) < Math.abs(Math.log(a)) ? b : a));
}

/** Largest speed change the product allows, and where it starts to warn. */
export const MAX_STRETCH = 0.2;
export const WARN_STRETCH = 0.08;

export type Fit = 'ok' | 'warn' | 'over';
export function fitOf(stretch: number): Fit {
  const change = Math.abs(stretch - 1);
  if (change > MAX_STRETCH + 1e-9) return 'over';
  return change > WARN_STRETCH + 1e-9 ? 'warn' : 'ok';
}
