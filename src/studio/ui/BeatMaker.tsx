'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Beat } from '../project/types';
import { askClaude, isEmpty, LANES, quantise, readBeat, renderBeat, setBars, STEPS, toggle, type Lane } from '../sounds/beat';
import { BASS, DRUM, hzOf, TUNE } from '../sounds/synth';
import { hear, liveContext, toBuffer } from './hear';
import { button, primary, slider } from './theme';

const COLOR = { drums: '#fbbf24', tune: '#a78bfa', bass: '#38bdf8' } as const;
const lit = 'border-[var(--primary)] bg-[var(--primary-soft)]';

type Props = { start: Beat; title: string; editing: boolean; onSave: (beat: Beat, title: string) => void; onClose: () => void };

export function BeatMaker(p: Props) {
  const [beat, setBeat] = useState(p.start);
  const [title, setTitle] = useState(p.title);
  const [group, setGroup] = useState<Lane['group']>('drums');
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [wish, setWish] = useState('');
  const [reply, setReply] = useState('');
  const [note, setNote] = useState('');
  const [now, setNow] = useState(-1);
  const loop = useRef<{ source: AudioBufferSourceNode; from: number } | null>(null);
  const live = useRef({ beat, recording });
  live.current = { beat, recording };
  const seconds = (beat.bars * 240) / beat.bpm;

  const silence = useCallback(() => { loop.current?.source.stop(); loop.current = null; }, []);
  useEffect(() => silence, [silence]);

  // Keep the loop in step while it is being changed.
  useEffect(() => {
    if (!playing) return;
    let gone = false;
    const timer = setTimeout(async () => {
      const ctx = await liveContext();
      if (gone) return;
      const buffer = toBuffer(renderBeat(beat));
      const from = loop.current?.from ?? ctx.currentTime + 0.05;
      const at = Math.max(ctx.currentTime + 0.02, from);
      const source = new AudioBufferSourceNode(ctx, { buffer, loop: true });
      source.connect(ctx.destination);
      source.start(at, (at - from) % buffer.duration);
      loop.current?.source.stop(at);
      loop.current = { source, from };
    }, loop.current ? 60 : 0);
    return () => { gone = true; clearTimeout(timer); };
  }, [beat, playing]);

  useEffect(() => {
    if (!playing) { setNow(-1); return; }
    const timer = setInterval(async () => { const ctx = await liveContext(); if (loop.current) setNow(Math.floor((((ctx.currentTime - loop.current.from) % seconds) / seconds) * beat.bars * STEPS)); }, 40);
    return () => clearInterval(timer);
  }, [playing, seconds, beat.bars]);

  const stop = useCallback(() => { silence(); setPlaying(false); setRecording(false); }, [silence]);

  const tap = useCallback(async (lane: Lane) => {
    const { beat: b, recording: on } = live.current;
    const hit = lane.group === 'drums' ? DRUM[lane.id]() : lane.group === 'bass' ? BASS[b.bass](hzOf(lane.id), 0.4) : TUNE[b.tune](hzOf(lane.id));
    void hear([hit], true);
    if (!on || !loop.current) return;
    const ctx = await liveContext();
    // What the player hears is a little behind the clock.
    const step = quantise(ctx.currentTime - (ctx.outputLatency || 0) - loop.current.from, b);
    setBeat((x) => ((x.hits[lane.id] ?? []).includes(step) ? x : toggle(x, lane.id, step)));
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('input:not([type=range]), textarea, select')) return;
      const lane = LANES.find((l) => l.key === e.key.toLowerCase());
      if (!lane) return;
      e.preventDefault(); e.stopPropagation();
      void tap(lane);
    };
    window.addEventListener('keydown', down, true);
    return () => window.removeEventListener('keydown', down, true);
  }, [tap]);

  const midi = async () => {
    try {
      const access = await navigator.requestMIDIAccess();
      access.inputs.forEach((input) => { input.onmidimessage = (e) => { const [kind, key, force] = e.data ?? []; if ((kind & 0xf0) === 0x90 && force) void tap(LANES[(key - 36 + 120) % 16]); }; });
      setNote(access.inputs.size ? `Listening to ${[...access.inputs.values()].map((i) => i.name).join(', ')}` : 'No MIDI pads found. Plug them in and try again.');
    } catch { setNote('This browser did not allow MIDI pads.'); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(askClaude(beat, wish)); setNote('Copied. Paste it into Claude, then paste the reply below.'); }
    catch { setNote('Copying was blocked by the browser.'); }
  };
  const use = (text: string) => { setReply(text); if (!text.trim()) return; try { setBeat(readBeat(text)); setReply(''); setNote('Claude’s version is loaded. Press Play to hear it.'); } catch (e) { setNote((e as Error).message); } };

  const lanes = LANES.filter((l) => l.group === group);
  const choice = (name: string, value: string, options: string[], set: (v: string) => void) => (
    <label className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">{name}
      <select aria-label={name} value={value} onChange={(e) => set(e.target.value)} className="rounded border border-[var(--border-strong)] bg-[var(--bg-input)] px-1 py-1 text-white">{options.map((o) => <option key={o}>{o}</option>)}</select>
    </label>
  );
  return (
    <section aria-label="Beat maker" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label="Beat name" value={title} onChange={(e) => setTitle(e.target.value)} className="w-40 rounded bg-[var(--bg-input)] px-2 py-1 text-sm" />
        <button className={button} disabled={!playing && isEmpty(beat)} onClick={() => (playing ? stop() : setPlaying(true))}>{playing ? 'Stop beat' : 'Play beat'}</button>
        <button className={`${button} ${recording ? '!border-[var(--error)] text-[var(--error)]' : ''}`} aria-pressed={recording} onClick={() => { if (!recording) setPlaying(true); setRecording(!recording); }}>{recording ? 'Recording taps' : 'Record taps'}</button>
        <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">{beat.bpm.toFixed(0)} BPM
          <input type="range" aria-label="Beat speed" className={slider} min={60} max={200} value={beat.bpm} onChange={(e) => { loop.current?.source.stop(); loop.current = null; setBeat({ ...beat, bpm: +e.target.value }); }} />
        </label>
        {choice('Bars', String(beat.bars), ['1', '2', '4', '8'].concat([1, 2, 4, 8].includes(beat.bars) ? [] : [String(beat.bars)]), (v) => { loop.current?.source.stop(); loop.current = null; setBeat(setBars(beat, +v)); })}
        {choice('Bass', beat.bass, Object.keys(BASS), (v) => setBeat({ ...beat, bass: v as Beat['bass'] }))}
        {choice('Tune', beat.tune, Object.keys(TUNE), (v) => setBeat({ ...beat, tune: v as Beat['tune'] }))}
        {([['swing', 'Swing'], ['space', 'Echo']] as const).map(([id, name]) => (
          <label key={id} className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">{name}<input type="range" aria-label={name} className={`${slider} !w-20`} min={0} max={1} step={0.05} value={beat[id]} onChange={(e) => setBeat({ ...beat, [id]: +e.target.value })} /></label>
        ))}
        <button className={button} onClick={midi}>MIDI pads</button>
        <span className="ml-auto flex gap-2">
          <button className={primary} disabled={isEmpty(beat)} onClick={() => { stop(); p.onSave(beat, title.trim() || 'My beat'); }}>{p.editing ? 'Update beat' : 'Add beat to set'}</button>
          <button className={button} onClick={() => { stop(); p.onClose(); }}>Close</button>
        </span>
      </div>
      <div className="flex gap-4">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex gap-1" role="group" aria-label="Which sounds to edit">
            {(['drums', 'bass', 'tune'] as const).map((g) => <button key={g} aria-pressed={group === g} className={`${button} ${group === g ? lit : ''}`} onClick={() => setGroup(g)}>{g[0].toUpperCase() + g.slice(1)}</button>)}
            <span className="self-center pl-2 text-xs text-[var(--text-muted)]">Tap a pad or its key. Click squares to add or remove hits.</span>
          </div>
          <div className="overflow-x-auto">
            {lanes.map((lane) => (
              <div key={lane.id} className="mb-1 flex items-center gap-2">
                <button className="flex h-6 w-24 shrink-0 items-center justify-between rounded bg-[var(--bg-input)] px-2 text-xs hover:brightness-150" style={{ color: COLOR[group] }} aria-label={`Tap ${lane.label}`} onPointerDown={() => void tap(lane)}>
                  {lane.label}<kbd className="text-[10px] text-[var(--text-muted)]">{lane.key?.toUpperCase()}</kbd>
                </button>
                <div className="flex flex-1 gap-0.5">
                  {Array.from({ length: beat.bars * STEPS }, (_, s) => {
                    const on = (beat.hits[lane.id] ?? []).includes(s);
                    return <button key={s} aria-label={`${lane.label} step ${s + 1}`} aria-pressed={on} onClick={() => setBeat(toggle(beat, lane.id, s))}
                      className={`h-6 min-w-2.5 flex-1 rounded-sm ${s % 4 === 0 && s ? 'ml-0.5' : ''}`} style={{ background: on ? COLOR[group] : s === now ? 'var(--text-muted)' : Math.floor(s / 4) % 2 ? 'var(--bg-input)' : 'var(--border-subtle)' }} />;
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="flex w-72 shrink-0 flex-col gap-2">
          <h3 className="text-sm font-semibold">Develop it with Claude</h3>
          <input aria-label="What should Claude do?" placeholder="Darker, heavier bass, 8 bars" value={wish} onChange={(e) => setWish(e.target.value)} className="rounded bg-[var(--bg-input)] px-2 py-1.5 text-sm" />
          <button className={button} disabled={isEmpty(beat)} onClick={copy}>Copy for Claude</button>
          <textarea aria-label="Paste Claude’s reply" rows={2} placeholder="Paste Claude’s reply here" value={reply} onChange={(e) => use(e.target.value)} className="rounded bg-[var(--bg-input)] px-2 py-1.5 text-xs" />
          <p role="status" className="text-xs text-[var(--text-secondary)]">{note}</p>
        </div>
      </div>
    </section>
  );
}
