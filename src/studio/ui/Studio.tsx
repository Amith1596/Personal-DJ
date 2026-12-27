'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Player } from '../audio/player';
import type { Part } from '../audio/schedule';
import { analyze, demoTracks, EngineError, engineState, isDemo, split, stemUrl } from '../engine/client';
import * as edit from '../project/edit';
import { commit, redo, start, undo, type History } from '../project/history';
import { load, save } from '../project/persist';
import { beatToSec, secToBeat } from '../project/tempo';
import { emptyProject, type Project, type Track } from '../project/types';
import { laneKey } from './layout';
import { SongBin, type Work } from './SongBin';
import { describe, Timeline, type Grab } from './Timeline';
import { button, primary } from './theme';

const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

export function Studio() {
  const [history, setHistory] = useState<History<Project> | null>(null);
  const [engine, setEngine] = useState<boolean | null>(null);
  const [work, setWork] = useState<Record<string, Work>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [solo, setSolo] = useState<Set<string>>(new Set());
  const [px, setPx] = useState(8);
  const [playing, setPlaying] = useState(false);
  const [headBeat, setHeadBeat] = useState(0);
  const [grab, setGrab] = useState<Grab | null>(null);
  const [player] = useState(() => new Player(stemUrl));
  const project = history?.present;
  const latest = useRef(project);
  latest.current = project;

  const change = useCallback((next: (p: Project) => Project) => setHistory((h) => h && commit(h, next(h.present))), []);
  /** For facts about songs, such as finished layers. Not something to undo. */
  const learn = useCallback((next: (p: Project) => Project) => setHistory((h) => h && {
    past: h.past.map(next), present: next(h.present), future: h.future.map(next),
  }), []);

  const splitTrack = useCallback(async (track: Track) => {
    const note = (w?: Work) => setWork((all) => { const next = { ...all }; if (w) next[track.id] = w; else delete next[track.id]; return next; });
    note({ state: 'queued' });
    try {
      const layers = await split(track.contentHash, (state) => note({ state: state === 'queued' ? 'queued' : 'splitting' }));
      learn((p) => edit.setLayers(p, track.id, layers));
      note();
    } catch (e) {
      note({ state: 'failed', error: message(e) });
    }
  }, [learn]);

  // Open the last set, or the demo.
  useEffect(() => {
    let gone = false;
    (async () => {
      const [saved, state] = await Promise.all([load(), engineState()]);
      let first = saved;
      if (!first) {
        const tracks = await demoTracks().catch(() => []);
        first = tracks.reduce(edit.addTrack, emptyProject());
        if (tracks[0]) first = edit.addSong(first, tracks[0].id);
      }
      if (gone) return;
      setHistory(start(first));
      setEngine(state.running);
      if (state.problem) setStatus(state.problem);
      if (state.running) first.tracks.filter((t) => !t.layers.length && !isDemo(t)).forEach((t) => void splitTrack(t));
      else if (first.tracks.some((t) => !isDemo(t))) setStatus('Start the engine to hear your own songs.');
    })();
    return () => { gone = true; };
  }, [splitTrack]);

  // The engine may be started after the page.
  useEffect(() => {
    if (engine !== false) return;
    const timer = setInterval(async () => { if ((await engineState()).running) { setEngine(true); setStatus('The engine is running.'); } }, 5000);
    return () => clearInterval(timer);
  }, [engine]);

  useEffect(() => {
    if (!project) return;
    const timer = setTimeout(() => save(project).catch(() => setStatus('This browser is not saving your set.')), 400);
    return () => clearTimeout(timer);
  }, [project]);

  const audible = useMemo(() => (part: Part) => !solo.size || solo.has(laneKey(part.trackId, part.layer)), [solo]);
  const hear = useRef(audible);
  hear.current = audible;
  useEffect(() => player.setAudible(audible), [audible, player]);

  const progress = (done: number, total: number) => setStatus(done < total ? `Preparing audio, ${done} of ${total}` : '');

  const play = useCallback(async (p: Project, beat: number) => {
    try {
      if (await player.play(p, beatToSec(p.tempoMap, beat), (part) => hear.current(part), progress)) setPlaying(true);
    } catch (e) {
      setStatus(message(e));
      setPlaying(false);
    }
  }, [player]);

  const stop = useCallback(() => {
    const p = latest.current;
    const at = player.stop();
    setPlaying(false);
    if (p) setHeadBeat(secToBeat(p.tempoMap, at));
  }, [player]);

  // An edit during playback is heard as soon as its audio is ready.
  const heard = useRef<Pick<Project, 'clips' | 'tempoMap'> | null>(null);
  useEffect(() => {
    if (!project) return;
    const before = heard.current;
    heard.current = project;
    if (player.playing && before && (before.clips !== project.clips || before.tempoMap !== project.tempoMap)) void play(project, 0);
  }, [project, play, player]);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => { if (player.ended) { player.stop(); setPlaying(false); setHeadBeat(0); } }, 100);
    return () => clearInterval(timer);
  }, [playing, player]);

  const toggle = useCallback(() => {
    if (!latest.current) return;
    if (player.playing) stop();
    else void play(latest.current, headBeat);
  }, [headBeat, play, player, stop]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('input')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        setHistory((h) => h && (e.shiftKey ? redo(h) : undo(h)));
      } else if (e.key === ' ' && !target.closest('button')) {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);

  // Follow a part being dragged, wherever it started.
  const grabbing = grab !== null;
  useEffect(() => {
    if (!grabbing) return;
    const move = (e: PointerEvent) => setGrab((g) => g && { ...g, x: e.clientX, y: e.clientY });
    const end = () => setTimeout(() => setGrab(null));
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); };
  }, [grabbing]);
  const grabPart = (part: edit.PartRef, e: React.PointerEvent) => { if (e.button === 0) setGrab({ part, x: e.clientX, y: e.clientY }); };

  const addPart = (part: edit.PartRef, beat: number, free = false) => {
    if (!project) return;
    const id = crypto.randomUUID();
    const next = edit.addPart(project, part, beat, id, free);
    setHistory((h) => h && commit(h, next));
    setSelected(id);
    const clip = next.clips.find((c) => c.id === id);
    if (clip) setStatus(`Added ${describe(next, clip)}`);
  };

  const addFiles = async (files: File[]) => {
    if (!engine) return setStatus('Start the engine first, so your songs can be split.');
    for (const file of files) {
      setBusy(`Listening to ${file.name}`);
      try {
        const track = await analyze(file);
        learn((p) => edit.addTrack(p, { ...track, layers: p.tracks.find((t) => t.id === track.id)?.layers ?? [] }));
        void splitTrack(track);
      } catch (e) {
        setStatus(`${file.name}: ${message(e)}`);
        if (e instanceof EngineError && !(await engineState()).running) setEngine(false);
      }
    }
    setBusy(null);
  };

  const exportWav = async () => {
    if (!project) return;
    setBusy('Exporting');
    try {
      const url = URL.createObjectURL(await player.exportWav(project, progress));
      const link = Object.assign(document.createElement('a'), { href: url, download: `${project.name.replace(/[^\w -]+/g, '') || 'set'}.wav` });
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setStatus('Exported. Check your downloads.');
    } catch (e) {
      setStatus(message(e));
    }
    setBusy(null);
  };

  if (!project || !history) return <main className="p-10"><h1 className="text-xl font-semibold">Personal DJ Studio</h1><p>Opening your set…</p></main>;
  const bpm = project.tempoMap[0].bpm;
  const clip = project.clips.find((c) => c.id === selected);

  return (
    <main className="flex h-screen min-w-[1100px] flex-col">
      <header className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-4 py-2">
        <h1 className="font-semibold">Personal DJ Studio</h1>
        <input aria-label="Set name" value={project.name} onChange={(e) => learn((p) => ({ ...p, name: e.target.value }))}
          className="w-40 rounded bg-transparent px-2 py-1 text-sm hover:bg-[var(--bg-input)]" />
        <button className={primary} disabled={!project.clips.length} onClick={toggle}>{playing ? 'Stop' : 'Play'}</button>
        <div className="flex items-center gap-1 text-sm" role="group" aria-label="Set tempo">
          <button className={button} aria-label="Slower" onClick={() => change((p) => edit.setTempo(p, Math.ceil(bpm - 1.001)))}>−</button>
          <span className="w-20 text-center" data-testid="tempo">{bpm.toFixed(1)} BPM</span>
          <button className={button} aria-label="Faster" onClick={() => change((p) => edit.setTempo(p, Math.floor(bpm + 1.001)))}>+</button>
        </div>
        <button className={button} disabled={!history.past.length} onClick={() => setHistory(undo(history))}>Undo</button>
        <button className={button} disabled={!history.future.length} onClick={() => setHistory(redo(history))}>Redo</button>
        <label className="flex items-center gap-2 text-sm text-[var(--text-secondary)]">
          Zoom <input type="range" min={2} max={32} value={px} onChange={(e) => setPx(+e.target.value)} />
        </label>
        <span className="ml-auto text-sm text-[var(--text-secondary)]">{clock(beatToSec(project.tempoMap, edit.endOfSet(project)))}</span>
        <button className={primary} disabled={!project.clips.length || busy !== null} onClick={exportWav}>Export WAV</button>
      </header>
      <div className="flex min-h-0 flex-1">
        <SongBin project={project} work={work} busy={busy} engineRunning={engine} onFiles={addFiles}
          onAddSong={(t) => change((p) => edit.addSong(p, t.id))} onAddPart={(part) => addPart(part, headBeat)} onGrabPart={grabPart}
          onShiftBeat={(t, by) => { change((p) => edit.shiftBeat(p, t.id, by)); setStatus(by === 'half' ? `${t.title} moved by half a beat` : `Beat 1 of ${t.title} moved by one beat`); }}
          onRetry={splitTrack} onRemove={(t) => change((p) => edit.removeTrack(p, t.id))} />
        <Timeline project={project} player={player} selected={selected} solo={solo} pxPerBeat={px} playing={playing} headBeat={headBeat} grab={grab}
          onSelect={setSelected}
          onSeek={(beat) => { const again = player.playing; if (again) player.stop(); setHeadBeat(beat); if (again) void play(project, beat); }}
          onMove={(id, beat, free) => change((p) => edit.moveClip(p, id, beat, free))}
          onTrim={(id, edge, beat) => change((p) => edit.trimClip(p, id, edge, beat))}
          onRemove={(id) => change((p) => edit.removeClip(p, id))}
          onMute={(ids, muted) => change((p) => edit.setMuted(p, ids, muted))}
          onSolo={(lane) => setSolo((s) => { const next = new Set(s); if (!next.delete(lane)) next.add(lane); return next; })}
          onGrabPart={grabPart} onDropPart={addPart} />
      </div>
      <footer className="flex justify-between gap-4 border-t border-[var(--border-subtle)] px-4 py-1.5 text-xs text-[var(--text-secondary)]">
        <span role="status">{status || (clip ? describe(project, clip) : 'Select a clip to see its speed and key.')}</span>
        <span>Arrows move a clip · Alt for free placement · , . trim the end · &lt; &gt; trim the start · M mute · Space play</span>
      </footer>
    </main>
  );
}
