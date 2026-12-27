/** The project document. The contract between the UI, the audio engine and the coach. */

/** `mix` is a whole song that has not been split. `loop` and `sound` are made or added in Studio. */
export const LAYERS = ['mix', 'vocals', 'melody', 'bass', 'drums', 'kick', 'snare', 'hats', 'loop', 'sound'] as const;
export type LayerName = (typeof LAYERS)[number];
export const TONAL: readonly LayerName[] = ['mix', 'vocals', 'melody', 'bass'];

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
  /** Missing means a song. */
  kind?: 'song' | 'loop' | 'sound';
  /** The steps behind a loop made in Studio, so it can be opened again. */
  beat?: Beat;
};

/** A step pattern. Steps are 16ths, counted from 0. */
export type Beat = {
  bpm: number;
  bars: number;
  hits: Record<string, number[]>;
  bass: 'sub' | '808' | 'growl';
  tune: 'pluck' | 'synth' | 'bell';
  /** 0 is straight, 1 is a full triplet swing. */
  swing: number;
  /** Echo and room, 0 to 1. */
  space: number;
};

export type ClipFx = {
  fadeInBeats: number;
  fadeOutBeats: number;
  in: 'fade' | 'filter' | 'bassSwap';
  out: 'fade' | 'filter' | 'bassSwap' | 'echo';
};
export const NO_FX: ClipFx = { fadeInBeats: 0, fadeOutBeats: 0, in: 'fade', out: 'fade' };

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
  fx?: ClipFx;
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
