/** A short synthesised drum-and-tone WAV, so no test needs a music file. */
export function toneWav(seconds: number, bpm: number, hz: number, rate = 22050): Buffer {
  const frames = Math.round(seconds * rate);
  const out = Buffer.alloc(44 + frames * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + frames * 2, 4); out.write('WAVEfmt ', 8);
  out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36); out.writeUInt32LE(frames * 2, 40);
  for (let i = 0; i < frames; i++) {
    const t = i / rate, sinceBeat = t % (60 / bpm);
    const v = 0.5 * Math.sin(2 * Math.PI * 60 * sinceBeat) * Math.exp(-sinceBeat * 12) + 0.2 * Math.sin(2 * Math.PI * hz * t);
    out.writeInt16LE(Math.round(v * 32000), 44 + i * 2);
  }
  return out;
}
