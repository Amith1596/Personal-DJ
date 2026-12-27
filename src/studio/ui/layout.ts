import { clipEndBeat } from '../project/tempo';
import { LAYERS, type Clip, type LayerName, type Project } from '../project/types';

export type Row = { key: string; trackId: string; layer: LayerName; sub: number; clips: Clip[] };

export const laneKey = (trackId: string, layer: LayerName) => `${trackId}:${layer}`;

/** One row per song and layer. Clips that overlap in a layer get rows of their own. */
export function toRows(project: Project): Row[] {
  const rows: Row[] = [];
  for (const track of project.tracks) {
    for (const layer of LAYERS) {
      const clips = project.clips
        .filter((c) => c.trackId === track.id && c.layer === layer)
        .sort((a, b) => a.startBeat - b.startBeat);
      const ends: number[] = [];
      const own: Row[] = [];
      for (const clip of clips) {
        let sub = ends.findIndex((end) => end <= clip.startBeat + 0.01);
        if (sub < 0) sub = ends.length;
        own[sub] ??= { key: `${laneKey(track.id, layer)}:${sub}`, trackId: track.id, layer, sub, clips: [] };
        own[sub].clips.push(clip);
        ends[sub] = clipEndBeat(project.tempoMap, clip);
      }
      rows.push(...own);
    }
  }
  return rows;
}
