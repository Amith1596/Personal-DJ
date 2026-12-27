import type { Key } from './types';

const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS: Record<string, string> = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#', Cb: 'B', Fb: 'E' };

export function camelot(tonic: string, scale: Key['scale']): string {
  const pitch = NOTES.indexOf(FLATS[tonic] ?? tonic);
  if (pitch < 0) throw new Error(`Unknown note ${tonic}`);
  // Going up a fifth moves one step round the wheel. C major is 8B, A minor 8A.
  const major = scale === 'major' ? pitch : (pitch + 3) % 12;
  return `${((major * 7 + 7) % 12) + 1}${scale === 'major' ? 'B' : 'A'}`;
}

export function transpose(key: Key, semitones: number): Key {
  const from = NOTES.indexOf(FLATS[key.tonic] ?? key.tonic);
  const tonic = NOTES[(((from + semitones) % 12) + 12) % 12];
  return { tonic, scale: key.scale, camelot: camelot(tonic, key.scale) };
}

/** Steps round the Camelot wheel. Swapping major and minor is one step. */
export function keyDistance(a: string, b: string): number {
  const gap = Math.abs(parseInt(a) - parseInt(b));
  return Math.min(gap, 12 - gap) + (a.slice(-1) === b.slice(-1) ? 0 : 1);
}

export type KeyCue = 'good' | 'risky' | 'clash';
export const cueFor = (distance: number): KeyCue => (distance <= 1 ? 'good' : distance === 2 ? 'risky' : 'clash');

/** The smallest shift of up to 2 semitones that brings two keys together, or 0. */
export function resolvingShift(moving: Key, target: Key): number {
  if (keyDistance(moving.camelot, target.camelot) <= 1) return 0;
  return [1, -1, 2, -2].find((s) => keyDistance(transpose(moving, s).camelot, target.camelot) <= 1) ?? 0;
}
