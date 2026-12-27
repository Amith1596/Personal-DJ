import { describe, expect, it } from 'vitest';
import { snapToBeat } from './snapToBeat';

const beats = Array.from({ length: 64 }, (_, i) => i * 0.5); // 120 BPM from zero

describe('snapToBeat', () => {
  it('returns the raw time when there is nothing to snap to', () => {
    expect(snapToBeat(3.3, [], 120)).toBe(3.3);
    expect(snapToBeat(3.3, beats, 0)).toBe(3.3);
    expect(snapToBeat(100, beats, 120)).toBe(100);
  });

  it('always lands on a beat that is inside the window', () => {
    for (let t = 0; t < 31; t += 0.37) {
      const snapped = snapToBeat(t, beats, 120);
      expect(beats).toContain(snapped);
      expect(Math.abs(snapped - t)).toBeLessThanOrEqual(2);
    }
  });

  it('prefers a nearby downbeat over a slightly closer weak beat', () => {
    expect(snapToBeat(3.6, beats, 120)).toBe(4);
  });

  it('prefers a phrase start over an equally distant downbeat', () => {
    expect(snapToBeat(7, beats, 120)).toBe(8);
  });

  it('respects a narrow window', () => {
    expect(snapToBeat(3.6, beats, 120, 0.2)).toBe(3.5);
  });
});
