import { RATE } from '../sounds/synth';

let ctx: AudioContext | null = null;
let last: AudioBufferSourceNode | null = null;

export async function liveContext(): Promise<AudioContext> {
  ctx ??= new AudioContext({ sampleRate: RATE, latencyHint: 'interactive' });
  if (ctx.state !== 'running') await ctx.resume();
  return ctx;
}

export function toBuffer(channels: Float32Array[]): AudioBuffer {
  const buffer = new AudioBuffer({ length: channels[0].length, numberOfChannels: channels.length, sampleRate: RATE });
  channels.forEach((c, i) => buffer.copyToChannel(c as Float32Array<ArrayBuffer>, i));
  return buffer;
}

/** Play a sound once. A new one replaces it, unless it is a pad. */
export async function hear(channels: Float32Array[], pad = false): Promise<void> {
  const live = await liveContext();
  const source = new AudioBufferSourceNode(live, { buffer: toBuffer(channels) });
  if (!pad) { last?.stop(); last = source; }
  source.connect(live.destination);
  source.start();
}
export function hush(): void { last?.stop(); last = null; }
