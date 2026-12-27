'use client';
import type { Clip, ClipFx, Project } from '../project/types';
import { NO_FX } from '../project/types';
import { describe } from './Timeline';
import { button, slider } from './theme';

type Change = { gainDb?: number; pitchSemitones?: number; fx?: Partial<ClipFx> };
type Props = { project: Project; clip?: Clip; onChange: (id: string, change: Change) => void; onRepeat: (id: string) => void; onCut: (id: string) => void; onRemove: (id: string) => void };
const select = 'rounded border border-[var(--border-strong)] bg-[var(--bg-input)] px-2 py-1 text-sm';
const LENGTHS = [[0, 'None'], [2, '2 beats'], [4, '1 bar'], [8, '2 bars'], [16, '4 bars'], [32, '8 bars'], [64, '16 bars']] as const;

export function ClipPanel({ project, clip, onChange, onRepeat, onCut, onRemove }: Props) {
  if (!clip) return <p className="py-4 text-sm text-[var(--text-secondary)]">Click a clip on the timeline to change its volume, pitch, fades and echo.</p>;
  const fx = clip.fx ?? NO_FX, track = project.tracks.find((t) => t.id === clip.trackId);
  const fade = (side: 'in' | 'out', beats: number, styles: [string, string][]) => (
    <fieldset className="flex flex-col gap-1 text-xs text-[var(--text-secondary)]">
      <legend className="mb-1">{side === 'in' ? 'Start' : 'End'}</legend>
      <select aria-label={`Length of the ${side === 'in' ? 'start' : 'end'}`} className={select} value={beats} onChange={(e) => onChange(clip.id, { fx: { [side === 'in' ? 'fadeInBeats' : 'fadeOutBeats']: +e.target.value } })}>
        {LENGTHS.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
      </select>
      <select aria-label={`Style of the ${side === 'in' ? 'start' : 'end'}`} className={select} value={fx[side]} disabled={!beats} onChange={(e) => onChange(clip.id, { fx: { [side]: e.target.value } as Partial<ClipFx> })}>
        {styles.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
      </select>
    </fieldset>
  );
  return (
    <section aria-label="Selected clip" className="flex flex-wrap items-start gap-6">
      <div className="w-56">
        <h3 className="truncate text-sm font-semibold">{track?.title}</h3>
        <p className="text-xs text-[var(--text-secondary)]">{describe(project, clip)}</p>
        <div className="mt-2 flex flex-wrap gap-1">
          <button className={button} onClick={() => onRepeat(clip.id)}>Repeat</button>
          <button className={button} onClick={() => onCut(clip.id)}>Cut at playhead</button>
          <button className={button} onClick={() => onRemove(clip.id)}>Delete</button>
        </div>
      </div>
      <label className="flex flex-col gap-2 text-xs text-[var(--text-secondary)]">Volume {clip.gainDb > 0 ? '+' : ''}{clip.gainDb} dB
        <input type="range" className={slider} aria-label="Volume" min={-24} max={6} step={1} value={clip.gainDb} onChange={(e) => onChange(clip.id, { gainDb: +e.target.value })} />
      </label>
      <label className="flex flex-col gap-2 text-xs text-[var(--text-secondary)]">Pitch {clip.pitchSemitones > 0 ? '+' : ''}{clip.pitchSemitones} semitones
        <input type="range" className={slider} aria-label="Pitch" min={-6} max={6} step={1} value={clip.pitchSemitones} onChange={(e) => onChange(clip.id, { pitchSemitones: +e.target.value })} />
      </label>
      {fade('in', fx.fadeInBeats, [['fade', 'Fade in'], ['filter', 'Filter opens'], ['bassSwap', 'Bass comes in halfway']])}
      {fade('out', fx.fadeOutBeats, [['fade', 'Fade out'], ['filter', 'Filter closes'], ['bassSwap', 'Bass leaves halfway'], ['echo', 'Echo out']])}
    </section>
  );
}
