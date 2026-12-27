import { LAYERS, type LayerName, type Track } from '../project/types';

const BASE = `${process.env.NEXT_PUBLIC_STUDIO_ENGINE ?? 'http://localhost:8000'}/api/studio`;
const DEMO = 'demo-';

export type EngineState = { running: boolean; separator: string | null; problem?: string };
export class EngineError extends Error {}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let reply: Response;
  try {
    reply = await fetch(BASE + path, init);
  } catch {
    throw new EngineError('The engine is not running. Start it and try again.');
  }
  const body = await reply.json().catch(() => ({}));
  if (!reply.ok) throw new EngineError(typeof body.detail === 'string' ? body.detail : 'The engine could not do that.');
  return body as T;
}

/** The engine only serves pages opened on the same computer, so a public page never looks for it. */
export const canHaveEngine = (): boolean => ['localhost', '127.0.0.1'].includes(globalThis.location?.hostname ?? 'localhost');

export async function engineState(): Promise<EngineState> {
  if (!canHaveEngine()) return { running: false, separator: null };
  try {
    const health = await call<{ separator: string | null; problem?: string }>('/health', { signal: AbortSignal.timeout(2500) });
    return { running: true, separator: health.separator, problem: health.problem };
  } catch {
    return { running: false, separator: null };
  }
}

export async function analyze(file: File): Promise<Track> {
  const form = new FormData();
  form.append('file', file);
  const song = await call<Omit<Track, 'id' | 'layers'>>('/analyze', { method: 'POST', body: form });
  const { contentHash, title, durationSec, bpm, key, beats, downbeats, sections } = song;
  return { id: contentHash, contentHash, title, durationSec, bpm, key, beats, downbeats, sections, layers: [] };
}

export type SplitStatus = { state: 'none' | 'queued' | 'splitting' | 'done' | 'ready' | 'failed'; layers?: string[]; error?: string };

/** Split a song and wait for it. Resumes if the page was reloaded meanwhile. */
export async function split(song: string, onState: (s: SplitStatus['state']) => void, everyMs = 1500): Promise<LayerName[]> {
  let status = await call<SplitStatus>(`/separate/${song}`, { method: 'POST' });
  while (status.state !== 'ready') {
    if (status.state === 'failed') throw new EngineError(status.error ?? 'Splitting failed.');
    if (status.state === 'none') throw new EngineError('The engine was restarted. Try splitting again.');
    onState(status.state);
    await new Promise((resolve) => setTimeout(resolve, everyMs));
    status = await call<SplitStatus>(`/separate/${song}`);
  }
  return LAYERS.filter((l) => status.layers?.includes(l));
}

export function stemUrl(contentHash: string, layer: string): string {
  return contentHash.startsWith(DEMO) ? `/studio-demo/${contentHash}-${layer}.flac` : `${BASE}/stems/${contentHash}/${layer}`;
}

export const isDemoHash = (hash: string) => hash.startsWith(DEMO);
export const isDemo = (track: Track) => isDemoHash(track.contentHash);

export async function demoTracks(): Promise<Track[]> {
  return (await fetch('/studio-demo/songs.json')).json();
}
