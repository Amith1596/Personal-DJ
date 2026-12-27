import { readFileSync } from 'node:fs';

/** Read back a 16-bit stereo WAV written by the app. */
export function readWav(path: string) {
  const file = readFileSync(path);
  const rate = file.readUInt32LE(24);
  const frames = file.readUInt32LE(40) / 4;
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    left[i] = file.readInt16LE(44 + i * 4) / 32767;
    right[i] = file.readInt16LE(46 + i * 4) / 32767;
  }
  return { header: file.toString('latin1', 0, 4) + file.toString('latin1', 8, 12), rate, frames, left, right };
}

export const db = (v: number) => 20 * Math.log10(Math.max(v, 1e-6));

export function peak(data: Float32Array): number {
  let top = 0;
  for (const v of data) top = Math.max(top, Math.abs(v));
  return top;
}

/** Loudness of each half second, in dB. */
export function loudness(data: Float32Array, rate: number): number[] {
  const size = rate / 2;
  return Array.from({ length: Math.floor(data.length / size) }, (_, w) => {
    let sum = 0;
    for (let i = w * size; i < (w + 1) * size; i++) sum += data[i] ** 2;
    return +db(Math.sqrt(sum / size)).toFixed(3);
  });
}

/** Times in seconds where a kick starts: low-passed energy that jumps. */
export function kicks(data: Float32Array, rate: number): number[] {
  const hop = Math.round(rate / 1000);
  const k = 1 - Math.exp((-2 * Math.PI * 120) / rate);
  let low = 0;
  const energy: number[] = [];
  for (let i = 0; i + hop <= data.length; i += hop) {
    let top = 0;
    for (let j = i; j < i + hop; j++) { low += k * (data[j] - low); top = Math.max(top, Math.abs(low)); }
    energy.push(top);
  }
  const loud = Math.max(...energy) * 0.25;
  const found: number[] = [];
  for (let i = 0; i < energy.length; i++) {
    const quietBefore = i < 30 || Math.max(...energy.slice(Math.max(0, i - 30), i - 4)) < loud;
    const at = (i * hop) / rate;
    if (energy[i] >= loud && quietBefore && (!found.length || at - found[found.length - 1] > 0.2)) found.push(at);
  }
  return found;
}
