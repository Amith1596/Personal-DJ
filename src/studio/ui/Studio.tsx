'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Player } from '../audio/player';
import type { Part } from '../audio/schedule';
import { analyze, canHaveEngine, demoTracks, EngineError, engineState, isDemo, split } from '../engine/client';
import { keepAudio, keptFile, loadAudio, tidy } from '../engine/library';
import { AUDIO_FILES, listen } from '../engine/listen';
import SiteNav from '@/components/SiteNav';
import { encodeWav } from '../audio/wav';
import { beatTrack, renderBeat } from '../sounds/beat';
import { PLAIN, shapeSound, SOUNDS, soundTrack, type Shape, type Sound } from '../sounds/catalogue';
import { extrasFor, join, type Join } from '../transitions/transitions';
import { BeatMaker } from './BeatMaker';
import { ClipPanel } from './ClipPanel';
import { JoinPanel } from './JoinPanel';
import { BeatShelf, SoundShelf } from './Shelf';
import { hush } from './hear';
import * as edit from '../project/edit';
import { commit, redo, start, undo, type History } from '../project/history';
import { load, save } from '../project/persist';
import { beatToSec, clipEndBeat, secToBeat } from '../project/tempo';
import { emptyProject, type Beat, type Project, type Track } from '../project/types';
import { laneKey } from './layout';
import { SongBin, type Work } from './SongBin';
import { describe, Timeline, type Grab } from './Timeline';
import { button, primary } from './theme';

const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

type Tab = 'songs' | 'beats' | 'sounds';
type Panel = 'clip' | 'join' | 'beat';
/** Not part of undo, and never stored: which beat is open. */
type Open = { beat: Beat; loop?: Track; key: number };
const wav = (channels: Float32Array[]) => new Blob([encodeWav(channels, 44100)], { type: 'audio/wav' });

export function Studio() {
  const [tab, setTab] = useState<Tab>('songs');
  const [panel, setPanel] = useState<Panel>('clip');
  const [open, setOpen] = useState<Open | null>(null);
  const [over, setOver] = useState(false);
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
  const [player] = useState(() => new Player(loadAudio));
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
      const file = await keptFile(track.contentHash);
      // A song added while the engine was off has to reach it first.
      if (file) await analyze(new File([file], file instanceof File ? file.name : `${track.title}.mp3`));
      const layers = await split(track.contentHash, (state) => note({ state: state === 'queued' ? 'queued' : 'splitting' }));
      learn((p) => edit.setLayers(p, track.id, [...(p.tracks.find((t) => t.id === track.id)?.layers.includes('mix') ? ['mix' as const] : []), ...layers]));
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
      void tidy(new Set(first.tracks.map((t) => t.contentHash)));
      setHistory(start(first));
      setEngine(state.running);
      if (state.problem) setStatus(state.problem);
      if (state.running) first.tracks.filter((t) => !t.layers.length && !isDemo(t)).forEach((t) => void splitTrack(t));
      else if (first.tracks.some((t) => !isDemo(t) && !t.layers.length)) setStatus('Start the engine to hear your own songs.');
    })();
    return () => { gone = true; };
  }, [splitTrack]);

  // The engine may be started after the page.
  useEffect(() => {
    if (engine !== false || !canHaveEngine()) return;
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
      if (target.closest('input:not([type=range]), textarea, select')) return;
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
    for (const [i, file] of files.entries()) {
      setBusy(`Listening to ${file.name}${files.length > 1 ? ` (${i + 1} of ${files.length})` : ''}`);
      try {
        const { track, sure } = await listen(file, !!engine);
        const known = latest.current?.tracks.find((t) => t.id === track.id);
        learn((p) => edit.addTrack(p, { ...track, layers: known ? [...new Set([...track.layers, ...known.layers])] : track.layers }));
        if (track.kind === 'sound') { setTab('sounds'); setStatus(`${track.title} is short, so it was added under Sounds.`); } else {
          setTab('songs');
          setStatus(sure ? `${track.title} is ready at ${track.bpm.toFixed(0)} BPM.` : `${track.title} reads as ${track.bpm.toFixed(0)} BPM, but the beat was hard to hear. Check it by ear.`);
          if (engine) void splitTrack(track);
        }
      } catch (e) {
        setStatus(`${file.name}: ${message(e)}`);
        if (e instanceof EngineError && !(await engineState()).running) setEngine(false);
      }
    }
    setBusy(null);
  };

  /** Place a loop or sound at the playhead and select it. */
  const place = (track: Track, clean = track.kind === 'sound') => {
    const id = crypto.randomUUID();
    change((p) => {
      const known = p.tracks.some((t) => t.id === track.id) ? p : edit.addTrack(p, track);
      const next = edit.addPart(known, { trackId: track.id, layer: track.layers[0], srcStartSec: 0, srcEndSec: track.durationSec }, headBeat, id);
      return edit.tweakClip(next, id, { gainDb: clean ? -6 : -3 });
    });
    setSelected(id);
    setPanel('clip');
    setStatus(`${track.title} added at bar ${Math.floor(headBeat / 4) + 1}.`);
  };

  const saveBeat = async (beat: Beat, title: string) => {
    try {
      const hash = `loop-${crypto.randomUUID()}`;
      await keepAudio(hash, wav(renderBeat(beat)));
      if (open?.loop) {
        change((p) => edit.replaceLoop(p, { ...beatTrack(beat, title, hash), id: open.loop!.id }));
        setStatus(`${title} updated everywhere it is used.`);
      } else place(beatTrack(beat, title, hash));
      setOpen(null);
      setPanel('clip');
    } catch (e) { setStatus(message(e)); }
  };

  const makeSound = async (sound: Sound, shape: Shape): Promise<Track> => {
    const audio = shapeSound(sound.make(), shape);
    const track = soundTrack(sound.name, `sound-${crypto.randomUUID()}`, audio[0].length / 44100);
    await keepAudio(track.contentHash, wav(audio));
    return track;
  };
  const addSound = async (sound: Sound, shape: Shape) => {
    hush();
    try { place(await makeSound(sound, shape)); } catch (e) { setStatus(message(e)); }
  };

  const joinSongs = async (j: Join) => {
    if (!project) return;
    setBusy('Building the transition');
    try {
      const first = project.clips.some((c) => c.trackId === j.fromId) ? project : edit.addSong(project, j.fromId);
      const need = extrasFor(j.recipe, first.tempoMap[0].bpm, j.bars);
      let bridge: Track | undefined;
      if (need.beat) {
        const hash = `loop-${crypto.randomUUID()}`;
        await keepAudio(hash, wav(renderBeat(need.beat)));
        bridge = beatTrack(need.beat, j.recipe === 'drums' ? 'Drum bridge' : 'Breakdown beat', hash);
      }
      const sounds: Record<string, Track> = {};
      for (const id of need.sounds) { const s = SOUNDS.find((x) => x.id === id)!; sounds[id] = await makeSound(s, { ...PLAIN, ...s.shape }); }
      const next = join(first, j, bridge, sounds);
      setHistory((h) => h && commit(h, next));
      const enter = Math.min(...next.clips.filter((c) => c.trackId === j.toId).map((c) => c.startBeat));
      const leave = Math.max(...next.clips.filter((c) => c.trackId === j.fromId).map((c) => clipEndBeat(next.tempoMap, c)));
      const from = Math.max(0, Math.round(Math.min(enter, leave)) - 8);
      if (player.playing) player.stop();
      setHeadBeat(from);
      setStatus('Playing from two bars before the change. Undo brings back what you had.');
      setBusy(null);
      heard.current = next;
      await play(next, from);
    } catch (e) { setStatus(message(e)); }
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
        <SiteNav here="/studio" />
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
        <aside
          className={`flex w-72 shrink-0 flex-col gap-3 overflow-y-auto border-r p-3 ${over ? 'border-[var(--primary)] bg-[var(--bg-input)]' : 'border-[var(--border-subtle)]'}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void addFiles([...e.dataTransfer.files]); }}
        >
          <div role="tablist" aria-label="Library" className="grid grid-cols-3 gap-1 rounded-lg bg-[var(--bg-input)] p-1 text-sm">
            {(['songs', 'beats', 'sounds'] as const).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-md py-1 ${tab === t ? 'bg-[var(--primary-hover)] font-semibold' : 'text-[var(--text-secondary)] hover:text-white'}`}>{t[0].toUpperCase() + t.slice(1)}</button>
            ))}
          </div>
          {tab === 'songs' && <SongBin project={project} work={work} busy={busy} engineRunning={engine} canSplit={canHaveEngine()} onFiles={addFiles}
            onAddSong={(t) => change((p) => edit.addSong(p, t.id))} onAddPart={(part) => addPart(part, headBeat)} onGrabPart={grabPart}
            onShiftBeat={(t, by) => { change((p) => edit.shiftBeat(p, t.id, by)); setStatus(by === 'half' ? `${t.title} moved by half a beat` : `Beat 1 of ${t.title} moved by one beat`); }}
            onScale={(t, by) => { change((p) => edit.scaleTempo(p, t.id, by)); setStatus(`${t.title} is now read at ${by} speed.`); }}
            onSplit={splitTrack} onRemove={(t) => change((p) => edit.removeTrack(p, t.id))} />}
          {tab === 'beats' && <BeatShelf loops={project.tracks.filter((t) => t.kind === 'loop')} onAdd={(t) => place(t)} onRemove={(t) => change((p) => edit.removeTrack(p, t.id))}
            onOpen={(beat, loop) => { if (player.playing) stop(); setOpen({ beat, loop, key: Date.now() }); setPanel('beat'); }} />}
          {tab === 'sounds' && <SoundShelf own={project.tracks.filter((t) => t.kind === 'sound')} accept={AUDIO_FILES} onAdd={addSound} onAddOwn={(t) => place(t)} onFiles={addFiles} onRemove={(t) => change((p) => edit.removeTrack(p, t.id))} />}
        </aside>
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
      <div className="max-h-[45vh] shrink-0 overflow-y-auto border-t border-[var(--border-strong)] px-4 py-2">
        <div role="tablist" aria-label="Tools" className="mb-2 flex gap-1 text-sm">
          {([['clip', 'Clip'], ['join', 'Transitions'], ...(open ? [['beat', 'Beat maker']] : [])] as [Panel, string][]).map(([id, name]) => (
            <button key={id} role="tab" aria-selected={panel === id} onClick={() => setPanel(id)} className={`rounded-md px-3 py-1 ${panel === id ? 'bg-[var(--bg-input)] font-semibold' : 'text-[var(--text-secondary)] hover:text-white'}`}>{name}</button>
          ))}
        </div>
        {panel === 'clip' && <ClipPanel project={project} clip={clip} onChange={(id, c) => change((p) => edit.tweakClip(p, id, c))}
          onRepeat={(id) => change((p) => edit.repeatClip(p, id))} onCut={(id) => change((p) => edit.splitClip(p, id, headBeat))} onRemove={(id) => change((p) => edit.removeClip(p, id))} />}
        {panel === 'join' && <JoinPanel project={project} busy={busy !== null} onJoin={joinSongs} />}
        {panel === 'beat' && open && <BeatMaker key={open.key} start={open.beat} title={open.loop?.title ?? 'My beat'} editing={!!open.loop} onSave={saveBeat} onClose={() => { setOpen(null); setPanel('clip'); }} />}
      </div>
      <footer className="flex justify-between gap-4 border-t border-[var(--border-subtle)] px-4 py-1.5 text-xs text-[var(--text-secondary)]">
        <span role="status">{status || (clip ? describe(project, clip) : 'Select a clip to see its speed and key.')}</span>
        <span>Arrows move a clip · Alt for free placement · , . trim the end · &lt; &gt; trim the start · M mute · Space play</span>
      </footer>
    </main>
  );
}
