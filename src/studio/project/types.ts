/** The project document. The contract between the UI, the audio engine and the coach. */

export const LAYERS = ['vocals', 'melody', 'bass', 'drums', 'kick', 'snare', 'hats'] as const;
export type LayerName = (typeof LAYERS)[number];
export const TONAL: readonly LayerName[] = ['vocals', 'melody', 'bass'];

export type SectionLabel = 'intro' | 'verse' | 'chorus' | 'drop' | 'bridge' | 'outro';
export type Section = { label: SectionLabel; startSec: number; endSec: number };
export type Key = { tonic: string; scale: 'major' | 'minor'; camelot: string };

export type Track = {
  id: string;
  contentHash: string;
  title: string;
  durationSec: number;
  bpm: number;
  key: Key;
  beats: number[];
  downbeats: number[];
  sections: Section[];
  layers: LayerName[];
};

export type Clip = {
  id: string;
  trackId: string;
  layer: LayerName;
  srcStartSec: number;
  srcEndSec: number;
  startBeat: number;
  /** Playback speed. 1 is the original, 1.05 is 5% faster. */
  stretch: number;
  pitchSemitones: number;
  gainDb: number;
  lane: number;
  muted: boolean;
};

/** The set plays at `bpm` from `beat` until the next point. */
export type TempoPoint = { beat: number; bpm: number };

export type AutomationLane = {
  clipId: string;
  target: 'gain' | 'eqLow' | 'eqMid' | 'eqHigh' | 'lowpass' | 'highpass';
  points: { beat: number; value: number }[];
};

export type Transition = {
  id: string;
  recipe: 'bassSwap' | 'echoOut' | 'filterSweep' | 'hardCut' | 'blend';
  fromClipIds: string[];
  toClipIds: string[];
  startBeat: number;
  lengthBars: 4 | 8 | 16 | 32;
};

export type DetectionOverride = { trackId: string; field: 'key' | 'bpm' | 'downbeat'; value: string | number };

export type Project = {
  schemaVersion: 1;
  id: string;
  name: string;
  tempoMap: TempoPoint[];
  tracks: Track[];
  clips: Clip[];
  automation: AutomationLane[];
  transitions: Transition[];
  overrides: DetectionOverride[];
};

export function emptyProject(id: string = crypto.randomUUID()): Project {
  return {
    schemaVersion: 1, id, name: 'My set', tempoMap: [{ beat: 0, bpm: 120 }],
    tracks: [], clips: [], automation: [], transitions: [], overrides: [],
  };
}
