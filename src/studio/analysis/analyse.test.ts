import { describe, expect, it } from 'vitest';
import { analyse } from './analyse';

const RATE = 44100;
/** Kick on every beat, snare on 2 and 4, a chord that changes on beat 1. */
function song(bpm: number, seconds: number, first: number, quietUntil = 0): Float32Array {
  const out = new Float32Array(seconds * RATE);
  const roots = [220, 174.6, 261.6, 196]; // A F C G
  let seed = 1;
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; first + (i * 60) / bpm < seconds; i++) {
    const start = Math.round((first + (i * 60) / bpm) * RATE), root = roots[(i >> 2) % 4], minor = (i >> 2) % 4 === 0;
    const loud = start / RATE < quietUntil ? 0.08 : 1;
    for (let k = 0; k < (60 / bpm) * RATE && start + k < out.length; k++) {
      const t = k / RATE;
      let v = 0.8 * Math.sin(2 * Math.PI * 55 * t) * Math.exp(-t * 25);
      if (i % 2) v += 0.3 * noise() * Math.exp(-t * 35);
      for (const r of [1, minor ? 1.189 : 1.26, 1.498]) v += 0.06 * Math.sin(2 * Math.PI * root * r * t);
      out[start + k] += v * loud;
    }
  }
  return out;
}

describe('browser analysis', () => {
  it.each([[128, 0.31], [100, 1.2], [93, 0.05], [140, 0.4]])('finds %i BPM, the beat and beat 1', (bpm, first) => {
    const a = analyse(song(bpm, 40, first), RATE);
    expect(a.bpm).toBeCloseTo(bpm, 1);
    const off = Math.min(...a.beats.map((b) => Math.abs(b - first - (60 / bpm) * 8)));
    expect(off).toBeLessThan(0.015);
    expect(Math.min(...a.downbeats.map((b) => Math.abs(b - first - (240 / bpm) * 2)))).toBeLessThan(0.02);
    expect(a.sure).toBe(true);
  }, 20000);
  it('finds the key and where the song opens up', () => {
    const a = analyse(song(120, 64, 0, 32), RATE);
    expect(['8A', '8B']).toContain(a.key.camelot);
    expect(a.sections[0].startSec).toBe(0);
    expect(a.sections.at(-1)!.endSec).toBe(64);
    expect(a.sections.some((s) => Math.abs(s.startSec - 32) < 0.1)).toBe(true);
  }, 20000);
  it('refuses what it cannot use', () => {
    expect(() => analyse(new Float32Array(RATE * 3), RATE)).toThrow('shorter');
    expect(() => analyse(new Float32Array(RATE * 12), RATE)).toThrow('silent');
  }, 20000);
});
