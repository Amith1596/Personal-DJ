import { get, set } from 'idb-keyval';
import type { Project } from './types';

const KEY = 'studio:project';

/** Turn stored data into a project, or null if it is not one we can read. */
export function migrate(stored: unknown): Project | null {
  const p = stored as Project | undefined;
  if (!p || p.schemaVersion !== 1) return null;
  const complete = [p.tempoMap, p.tracks, p.clips, p.automation, p.transitions, p.overrides].every(Array.isArray);
  return complete && p.tempoMap.length > 0 ? p : null;
}

export const load = async (): Promise<Project | null> => migrate(await get(KEY).catch(() => undefined));
export const save = (project: Project): Promise<void> => set(KEY, project);
