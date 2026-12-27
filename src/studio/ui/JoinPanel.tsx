'use client';
import { useMemo, useState } from 'react';
import type { Project, Track } from '../project/types';
import { suggest, type Join } from '../transitions/transitions';
import { button, primary } from './theme';

const select = 'max-w-56 rounded border border-[var(--border-strong)] bg-[var(--bg-input)] px-2 py-1 text-sm';
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/** Sensible places to leave and enter: late in song one, once song two has got going. */
const leaveAt = (t: Track) => { const ends = t.sections.map((s) => s.endSec); return ends.filter((e) => e >= t.durationSec * 0.6 && e < t.durationSec - 2)[0] ?? ends.at(-1) ?? t.durationSec; };

export function JoinPanel({ project, busy, onJoin }: { project: Project; busy: boolean; onJoin: (join: Join) => void }) {
  const songs = project.tracks.filter((t) => (t.kind ?? 'song') === 'song' && t.layers.length);
  const lastOn = [...project.clips].filter((c) => songs.some((s) => s.id === c.trackId)).sort((a, b) => b.startBeat - a.startBeat)[0]?.trackId;
  const [fromId, setFrom] = useState<string>();
  const [toId, setTo] = useState<string>();
  const [out, setOut] = useState<number>();
  const [into, setInto] = useState<number>();
  const [bars, setBars] = useState<Join['bars']>(8);
  const a = songs.find((s) => s.id === (fromId ?? lastOn)) ?? songs[0];
  const b = songs.find((s) => s.id === toId && s.id !== a?.id) ?? songs.find((s) => s.id !== a?.id);
  const options = useMemo(() => (a && b ? suggest(a, b) : []), [a, b]);
  if (!a || !b) return <p className="py-4 text-sm text-[var(--text-secondary)]">Add two songs and this will suggest how to get from one to the other.</p>;
  const outSec = out ?? leaveAt(a), inSec = into ?? 0;
  const pick = (name: string, value: string, set: (v: string) => void, list: [string, string][]) => (
    <label className="flex flex-col gap-1 text-xs text-[var(--text-secondary)]">{name}
      <select aria-label={name} className={select} value={value} onChange={(e) => set(e.target.value)}>{list.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select>
    </label>
  );
  const names = (skip?: string): [string, string][] => songs.filter((s) => s.id !== skip).map((s) => [s.id, s.title]);
  return (
    <section aria-label="Transitions" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        {pick('From', a.id, (v) => { setFrom(v); setOut(undefined); if (v === b.id) { setTo(a.id); setInto(undefined); } }, names())}
        {pick('Leave after', String(outSec), (v) => setOut(+v), a.sections.map((s) => [String(s.endSec), `${s.label}, ${clock(s.endSec)}`]))}
        {pick('To', b.id, (v) => { setTo(v); setInto(undefined); }, names(a.id))}
        {pick('Enter at', String(inSec), (v) => setInto(+v), b.sections.map((s) => [String(s.startSec), `${s.label}, ${clock(s.startSec)}`]))}
        {pick('Length', String(bars), (v) => setBars(+v as Join['bars']), [['4', '4 bars'], ['8', '8 bars'], ['16', '16 bars']])}
      </div>
      <div className="grid grid-cols-4 gap-2">
        {options.map((o, i) => (
          <div key={o.id} className="flex flex-col gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
            <h3 className="text-sm font-semibold">{o.title}{i === 0 && <span className="ml-2 rounded bg-[var(--primary-soft)] px-1.5 text-[11px]">Best fit</span>}</h3>
            <p className="flex-1 text-xs text-[var(--text-secondary)]">{o.why}</p>
            <button className={i === 0 ? primary : button} disabled={busy} aria-label={`Use ${o.title}`} onClick={() => onJoin({ fromId: a.id, toId: b.id, outSec, inSec, bars, recipe: o.id })}>Use and listen</button>
          </div>
        ))}
      </div>
    </section>
  );
}
