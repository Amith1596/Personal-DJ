import { clipSeconds } from '../project/tempo';
import type { Part } from './schedule';

export const RATE = 44100;
/** The stretcher needs a run-up, or the first beat comes out soft. */
const LEAD = 0.3;

/** Stretch and pitch-shift one part, off the main thread. */
export async function bake(source: AudioBuffer, part: Part): Promise<AudioBuffer> {
  const { default: SignalsmithStretch } = await import('signalsmith-stretch');
  const seconds = clipSeconds(part);
  const ctx = new OfflineAudioContext(2, Math.ceil((seconds + LEAD) * RATE), RATE);
  const node = await SignalsmithStretch(ctx, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });

  // Include the run-up from the song itself where there is one.
  const before = Math.min(part.srcStartSec, LEAD * part.stretch);
  const from = Math.round((part.srcStartSec - before) * RATE);
  const to = Math.min(source.length, Math.ceil((part.srcEndSec + 0.2) * RATE));
  const channels = [0, 1].map((c) => source.getChannelData(Math.min(c, source.numberOfChannels - 1)).slice(from, to));
  await node.addBuffers(channels);
  node.connect(ctx.destination);
  await node.schedule({
    output: LEAD - before / part.stretch, active: true, input: 0, rate: part.stretch, semitones: part.pitchSemitones,
  });
  const rendered = await ctx.startRendering();

  const start = Math.round(LEAD * RATE);
  const out = new AudioBuffer({ length: rendered.length - start, numberOfChannels: 2, sampleRate: RATE });
  for (const c of [0, 1]) out.copyToChannel(rendered.getChannelData(c).subarray(start), c);
  return out;
}
