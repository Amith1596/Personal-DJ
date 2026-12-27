'use client';
import { useRef, useState } from 'react';
import { PRESETS } from '../sounds/beat';
import { PLAIN, shapeSound, SOUNDS, type Shape, type Sound } from '../sounds/catalogue';
import type { Beat, Track } from '../project/types';
import { hear } from './hear';
import { button, slider } from './theme';

const row = 'flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2';

export function BeatShelf(p: { loops: Track[]; onOpen: (beat: Beat, loop?: Track) => void; onAdd: (loop: Track) => void; onRemove: (loop: Track) => void }) {
  return (
    <>
      <p className="text-xs text-[var(--text-secondary)]">Start from a preset, or tap your own. Beats follow the tempo of your set.</p>
      <div className="grid grid-cols-2 gap-2">
        {Object.entries(PRESETS).map(([name, beat]) => (
          <button key={name} className={button} onClick={() => p.onOpen(beat)}>{name}<span className="block text-[11px] text-[var(--text-muted)]">{beat.bpm} BPM</span></button>
        ))}
        <button className={button} onClick={() => p.onOpen({ ...PRESETS.House, hits: {} })}>Empty<span className="block text-[11px] text-[var(--text-muted)]">Tap your own</span></button>
      </div>
      {p.loops.length > 0 && <h3 className="mt-2 text-sm font-semibold">Your beats</h3>}
      {p.loops.map((loop) => (
        <section key={loop.id} aria-label={loop.title} className={row}>
          <span className="min-w-0 flex-1 truncate text-sm">{loop.title}</span>
          <button className={button} aria-label={`Add ${loop.title} to the set`} onClick={() => p.onAdd(loop)}>Add</button>
          {loop.beat && <button className={button} aria-label={`Edit ${loop.title}`} onClick={() => p.onOpen(loop.beat!, loop)}>Edit</button>}
          <button aria-label={`Remove ${loop.title}`} className="text-[var(--text-muted)] hover:text-white" onClick={() => p.onRemove(loop)}>×</button>
        </section>
      ))}
    </>
  );
}

const KNOBS: [keyof Shape, string, number, number, number][] = [['echo', 'Echo', 0, 1, 0.05], ['room', 'Reverb', 0, 1, 0.05], ['dark', 'Darker', 0, 1, 0.05], ['pitch', 'Pitch', -12, 12, 1]];

export function SoundShelf(p: { own: Track[]; onAdd: (sound: Sound, shape: Shape) => void; onAddOwn: (sound: Track) => void; onFiles: (files: File[]) => void; onRemove: (sound: Track) => void; accept: string }) {
  const [find, setFind] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [shape, setShape] = useState<Shape>(PLAIN);
  const input = useRef<HTMLInputElement>(null);
  const shown = SOUNDS.filter((s) => `${s.name} ${s.group}`.toLowerCase().includes(find.trim().toLowerCase()));
  const play = (s: Sound, with_: Shape) => void hear(shapeSound(s.make(), with_));
  const pick = (s: Sound) => { const next = { ...PLAIN, ...s.shape }; if (open !== s.id) { setOpen(s.id); setShape(next); play(s, next); } else play(s, shape); };
  return (
    <>
      <input type="search" aria-label="Find a sound" placeholder="Find a sound: water, bass, riser…" value={find} onChange={(e) => setFind(e.target.value)}
        className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-input)] px-2 py-1.5 text-sm" />
      <button className={button} onClick={() => input.current?.click()}>Add your own sounds</button>
      <input ref={input} type="file" accept={p.accept} multiple hidden aria-label="Sound files" onChange={(e) => { p.onFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
      {p.own.map((t) => (
        <section key={t.id} aria-label={t.title} className={row}>
          <span className="min-w-0 flex-1 truncate text-sm">{t.title}</span>
          <button className={button} aria-label={`Add ${t.title} to the set`} onClick={() => p.onAddOwn(t)}>Add</button>
          <button aria-label={`Remove ${t.title}`} className="text-[var(--text-muted)] hover:text-white" onClick={() => p.onRemove(t)}>×</button>
        </section>
      ))}
      {[...new Set(shown.map((s) => s.group))].map((group) => (
        <div key={group} className="flex flex-col gap-1">
          <h3 className="mt-1 text-xs font-semibold text-[var(--text-secondary)]">{group}</h3>
          {shown.filter((s) => s.group === group).map((s) => (
            <section key={s.id} aria-label={s.name} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2">
              <div className="flex items-center gap-2">
                <button className="flex-1 text-left text-sm hover:text-white" aria-label={`Hear ${s.name}`} onClick={() => pick(s)}>▶ {s.name}</button>
                <button className={button} aria-label={`Add ${s.name} to the set`} onClick={() => p.onAdd(s, open === s.id ? shape : { ...PLAIN, ...s.shape })}>Add</button>
              </div>
              {open === s.id && KNOBS.map(([id, name, min, max, step]) => (
                <label key={id} className="mt-1 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <span className="w-12">{name}</span>
                  <input type="range" className={slider} aria-label={`${name} of ${s.name}`} min={min} max={max} step={step} value={shape[id]}
                    onChange={(e) => setShape({ ...shape, [id]: +e.target.value })} onPointerUp={(e) => play(s, { ...shape, [id]: +e.currentTarget.value })} />
                </label>
              ))}
            </section>
          ))}
        </div>
      ))}
      {!shown.length && <p className="text-sm text-[var(--text-secondary)]">No sound matches. You can add your own file instead.</p>}
    </>
  );
}
