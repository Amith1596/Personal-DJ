import { del, get, keys, set } from 'idb-keyval';
import type { LayerName } from '../project/types';
import { isDemoHash, stemUrl } from './client';

/** Audio kept in this browser: whole songs, loops and sounds. It never leaves the machine. */
const KEPT: readonly LayerName[] = ['mix', 'loop', 'sound'];
const key = (hash: string) => `studio:audio:${hash}`;

export async function keepAudio(hash: string, audio: Blob): Promise<void> {
  try {
    await set(key(hash), audio);
  } catch {
    throw new Error('This browser is out of space for songs. Remove one and try again.');
  }
}
export const keptFile = async (hash: string): Promise<Blob | undefined> => get<Blob>(key(hash)).catch(() => undefined);

/** Free the space of songs that are no longer in the set. Run when the page opens, so undo still works. */
export async function tidy(used: Set<string>): Promise<void> {
  for (const k of await keys<string>().catch(() => [])) if (String(k).startsWith(key('')) && !used.has(String(k).slice(key('').length))) await del(k);
}

/** Same id the engine gives a file, so a song can be split later. */
export async function hashOf(data: ArrayBuffer): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function loadAudio(hash: string, layer: string): Promise<ArrayBuffer> {
  if (!isDemoHash(hash) && KEPT.includes(layer as LayerName)) {
    const blob = await get<Blob>(key(hash));
    if (!blob) throw new Error('This browser no longer has that song. Add the file again.');
    return blob.arrayBuffer();
  }
  const reply = await fetch(stemUrl(hash, layer)).catch(() => null);
  if (!reply?.ok) throw new Error('A part could not be loaded. Is the engine still running?');
  return reply.arrayBuffer();
}
