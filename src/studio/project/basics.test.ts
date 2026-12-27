import { describe, expect, it } from 'vitest';
import { commit, redo, start, undo } from './history';
import { camelot, cueFor, keyDistance, resolvingShift, transpose } from './key';
import { beatToSec, bpmAt, fitOf, matchStretch, secToBeat } from './tempo';
import type { Key } from './types';

const key = (tonic: string, scale: Key['scale']): Key => ({ tonic, scale, camelot: camelot(tonic, scale) });

describe('tempo map', () => {
  const map = [{ beat: 0, bpm: 120 }, { beat: 16, bpm: 60 }, { beat: 32, bpm: 120 }];
  it('adds up time across tempo changes', () => {
    expect(beatToSec(map, 16)).toBe(8);
    expect(beatToSec(map, 32)).toBe(24);
    expect(beatToSec(map, 34)).toBe(25);
    expect(bpmAt(map, 15.9)).toBe(120);
    expect(bpmAt(map, 16)).toBe(60);
  });
  it('converts back without loss', () => {
    for (let beat = 0; beat < 50; beat += 0.73) expect(secToBeat(map, beatToSec(map, beat))).toBeCloseTo(beat, 9);
  });
});

describe('speed matching', () => {
  it('matches directly, or through half and double time', () => {
    expect(matchStretch(120, 126)).toBeCloseTo(1.05);
    expect(matchStretch(70, 140)).toBe(1);
    expect(matchStretch(174, 87)).toBe(1);
  });
  it('warns beyond 8% and stops beyond 20%', () => {
    expect([1, 1.08, 0.92, 1.09, 0.8, 1.2, 1.21].map(fitOf)).toEqual(['ok', 'ok', 'ok', 'warn', 'warn', 'warn', 'over']);
  });
});

describe('keys', () => {
  it('knows the Camelot wheel', () => {
    expect(camelot('C', 'major')).toBe('8B');
    expect(camelot('A', 'minor')).toBe('8A');
    expect(camelot('F#', 'major')).toBe('2B');
    expect(camelot('Bb', 'minor')).toBe('3A');
    expect(camelot('B', 'major')).toBe('1B');
    expect(camelot('Ab', 'minor')).toBe('1A');
  });
  it('measures the short way round', () => {
    expect(keyDistance('12A', '1A')).toBe(1);
    expect(keyDistance('8A', '8B')).toBe(1);
    expect(keyDistance('2A', '8A')).toBe(6);
    expect([0, 1, 2, 3].map(cueFor)).toEqual(['good', 'good', 'risky', 'clash']);
  });
  it('shifts only when a small shift fixes the clash', () => {
    expect(resolvingShift(key('A', 'minor'), key('E', 'minor'))).toBe(0);
    const shift = resolvingShift(key('A', 'minor'), key('Bb', 'minor'));
    expect(shift).toBe(1);
    expect(keyDistance(transpose(key('A', 'minor'), shift).camelot, '3A')).toBe(0);
    for (const tonic of ['C', 'D', 'E', 'F#', 'G#', 'A#']) {
      const s = resolvingShift(key(tonic, 'major'), key('C', 'major'));
      expect(Math.abs(s)).toBeLessThanOrEqual(2);
      if (s) expect(keyDistance(transpose(key(tonic, 'major'), s).camelot, '8B')).toBeLessThanOrEqual(1);
    }
  });
});

describe('undo and redo', () => {
  it('walks both ways and forgets the future after a new step', () => {
    let h = commit(commit(start(1), 2), 3);
    h = undo(h);
    expect(h.present).toBe(2);
    expect(redo(h).present).toBe(3);
    h = commit(h, 9);
    expect(redo(h).present).toBe(9);
    expect(undo(undo(undo(h))).present).toBe(1);
  });
  it('ignores a step that changed nothing', () => {
    const h = start({ a: 1 });
    expect(commit(h, h.present)).toBe(h);
  });
});
