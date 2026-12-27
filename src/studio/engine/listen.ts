import type { Analysis } from '../analysis/analyse';
import { soundTrack } from '../sounds/catalogue';
import type { Track } from '../project/types';
import { analyze } from './client';
import { hashOf, keepAudio } from './library';

export const AUDIO_FILES = 'audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.aif,.aiff';
const SHORT = 10;
const titleOf = (name: string) => name.replace(/\.[^.]+$/, '');

function analyseOffThread(audio: Float32Array, rate: number): Promise<Analysis> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../analysis/worker.ts', import.meta.url), { type: 'module' });
    const done = (act: () => void) => { worker.terminate(); act(); };
    worker.onmessage = (e: MessageEvent<{ ok?: Analysis; error?: string }>) => done(() => (e.data.ok ? resolve(e.data.ok) : reject(new Error(e.data.error))));
    worker.onerror = () => done(() => reject(new Error('This file could not be analysed.')));
    worker.postMessage({ audio, rate }, [audio.buffer]);
  });
}

/** Turn a file into a track. Nothing is uploaded: the audio stays in this browser. */
export async function listen(file: File, engine: boolean): Promise<{ track: Track; sure: boolean }> {
  const data = await file.arrayBuffer();
  const id = await hashOf(data);
  const audio = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(data).catch(() => { throw new Error('This browser cannot read that file. Try an MP3, WAV or M4A.'); });
  const title = titleOf(file.name);
  if (audio.duration < SHORT) {
    await keepAudio(id, file);
    return { track: soundTrack(title, id, audio.duration), sure: true };
  }
  if (engine) {
    const track = await analyze(file);
    await keepAudio(track.contentHash, file);
    return { track: { ...track, layers: ['mix'] }, sure: true };
  }
  const mono = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) { const x = audio.getChannelData(c); for (let i = 0; i < mono.length; i++) mono[i] += x[i] / audio.numberOfChannels; }
  const { sure, ...facts } = await analyseOffThread(mono, audio.sampleRate);
  await keepAudio(id, file);
  return { track: { id, contentHash: id, title, ...facts, layers: ['mix'] }, sure };
}
