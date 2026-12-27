/** Interleave to a 16-bit PCM WAV. Values beyond full scale are clamped. */
export function encodeWav(channels: Float32Array[], sampleRate: number): ArrayBuffer {
  const frames = channels[0]?.length ?? 0;
  const count = channels.length;
  const out = new ArrayBuffer(44 + frames * count * 2);
  const view = new DataView(out);
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, out.byteLength - 8, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, count, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * count * 2, true);
  view.setUint16(32, count * 2, true); view.setUint16(34, 16, true);
  text(36, 'data'); view.setUint32(40, frames * count * 2, true);
  const samples = new Int16Array(out, 44);
  for (let c = 0; c < count; c++) {
    const data = channels[c];
    for (let i = 0, at = c; i < frames; i++, at += count) {
      samples[at] = Math.round(Math.max(-1, Math.min(1, data[i])) * 32767);
    }
  }
  return out;
}
