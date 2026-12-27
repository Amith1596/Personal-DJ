import { analyse } from './analyse';

self.onmessage = (e: MessageEvent<{ audio: Float32Array; rate: number }>) => {
  try { self.postMessage({ ok: analyse(e.data.audio, e.data.rate) }); }
  catch (error) { self.postMessage({ error: error instanceof Error ? error.message : 'This file could not be read.' }); }
};
