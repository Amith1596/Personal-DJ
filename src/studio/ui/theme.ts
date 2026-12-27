import type { KeyCue } from '../project/key';
import type { LayerName } from '../project/types';

export const LAYER: Record<LayerName, { name: string; color: string }> = {
  mix: { name: 'Full song', color: '#34d399' },
  loop: { name: 'Beat', color: '#fb923c' },
  sound: { name: 'Sound', color: '#e879f9' },
  vocals: { name: 'Vocals', color: '#f472b6' },
  melody: { name: 'Melody', color: '#a78bfa' },
  bass: { name: 'Bass', color: '#38bdf8' },
  drums: { name: 'Drums', color: '#fbbf24' },
  kick: { name: 'Kick', color: '#fbbf24' },
  snare: { name: 'Snare', color: '#fb923c' },
  hats: { name: 'Hats', color: '#facc15' },
};

export const CUE: Record<KeyCue, { color: string; text: string }> = {
  good: { color: '#22c55e', text: 'Keys match' },
  risky: { color: '#fbbf24', text: 'Keys are a little apart' },
  clash: { color: '#ef4444', text: 'Keys clash' },
};

export const button =
  'rounded-md border border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-1.5 text-sm hover:border-[var(--primary)] disabled:opacity-40 disabled:hover:border-[var(--border-strong)]';
export const primary =
  'rounded-md bg-[var(--primary-hover)] px-4 py-1.5 text-sm font-semibold hover:bg-[var(--primary-soft)] disabled:opacity-40';

export const slider = 'w-28 accent-[var(--primary)]';
