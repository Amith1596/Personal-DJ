'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Player } from '../audio/player';
import { endOfSet, keyCue, offTempo, settle, type PartRef } from '../project/edit';
import { bpmAt, clipEndBeat, fitOf, secToBeat } from '../project/tempo';
import type { Clip, LayerName, Project } from '../project/types';
import { laneKey, toRows } from './layout';
import { CUE, LAYER } from './theme';
import { Waveform } from './Waveform';

const LABEL = 132;
const ROW = 56;
const RULER = 28;

export type Grab = { part: PartRef; x: number; y: number };
type Drag =
  | { kind: 'move'; clip: Clip; x: number; beat: number; free: boolean }
  | { kind: 'start' | 'end'; clip: Clip; x: number; beat: number };

type Props = {
  project: Project;
  player: Player;
  selected: string | null;
  solo: Set<string>;
  pxPerBeat: number;
  playing: boolean;
  headBeat: number;
  grab: Grab | null;
  onSelect: (id: string | null) => void;
  onSeek: (beat: number) => void;
  onMove: (id: string, beat: number, free: boolean) => void;
  onTrim: (id: string, edge: 'start' | 'end', beat: number) => void;
  onRemove: (id: string) => void;
  onMute: (ids: string[], muted: boolean) => void;
  onSolo: (lane: string) => void;
  onGrabPart: (part: PartRef, event: React.PointerEvent) => void;
  onDropPart: (part: PartRef, beat: number, free: boolean) => void;
};

export function Timeline(p: Props) {
  const { project, player, pxPerBeat: px } = p;
  const area = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const rows = useMemo(() => toRows(project), [project]);
  const beats = Math.max(64, Math.ceil(endOfSet(project) / 4) * 4 + 32);
  const every = px < 5 ? 32 : px < 12 ? 16 : 4;

  useEffect(() => {
    const place = (beat: number) => { if (head.current) head.current.style.transform = `translateX(${LABEL + beat * px}px)`; };
    /** Turn the page when the playhead leaves the view. */
    const follow = (beat: number) => {
      const box = area.current;
      if (!box) return;
      const x = beat * px, wide = box.clientWidth - LABEL;
      if (x < box.scrollLeft || x > box.scrollLeft + wide - 40) box.scrollLeft = Math.max(0, x - wide * 0.15);
    };
    place(p.headBeat);
    follow(p.headBeat);
    if (!p.playing) return;
    let frame = requestAnimationFrame(function tick() {
      const beat = secToBeat(project.tempoMap, player.position());
      place(beat);
      if (!area.current?.matches(':active')) follow(beat);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [p.playing, p.headBeat, px, player, project.tempoMap]);

  /** Beat under the pointer, or null when it is outside the lanes. */
  const beatAt = (x: number, y: number): number | null => {
    const box = area.current?.getBoundingClientRect();
    if (!box || x < box.left + LABEL || x > box.right || y < box.top || y > box.bottom) return null;
    return Math.max(0, (x - box.left - LABEL + area.current!.scrollLeft) / px);
  };

  // A part dragged in from the song list, or out of a clip.
  const { grab, onDropPart } = p;
  const over = grab && beatAt(grab.x, grab.y);
  useEffect(() => {
    if (!grab) return;
    const drop = (e: PointerEvent) => {
      const beat = beatAt(e.clientX, e.clientY);
      if (beat !== null) onDropPart(grab.part, beat, e.altKey);
    };
    window.addEventListener('pointerup', drop, { once: true });
    return () => window.removeEventListener('pointerup', drop);
  });
  const ghost = grab && over !== null && over !== undefined
    ? settle(project, { ...grab.part, id: 'ghost', startBeat: 0, stretch: 1, pitchSemitones: 0, gainDb: 0, lane: 0, muted: false }, over)
    : null;

  const begin = (kind: Drag['kind'], clip: Clip) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    p.onSelect(clip.id);
    const beat = kind === 'end' ? clipEndBeat(project.tempoMap, clip) : clip.startBeat;
    setDrag({ kind, clip, x: e.clientX, beat, free: false } as Drag);
  };
  const during = (e: React.PointerEvent) => {
    if (!drag) return;
    const from = drag.kind === 'end' ? clipEndBeat(project.tempoMap, drag.clip) : drag.clip.startBeat;
    setDrag({ ...drag, beat: Math.max(0, from + (e.clientX - drag.x) / px), free: e.altKey } as Drag);
  };
  const finish = () => {
    if (!drag) return;
    if (drag.kind === 'move') p.onMove(drag.clip.id, drag.beat, drag.free);
    else p.onTrim(drag.clip.id, drag.kind, drag.beat);
    setDrag(null);
  };

  const keys = (clip: Clip) => (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 4 : 1;
    const end = clipEndBeat(project.tempoMap, clip);
    const act: Record<string, () => void> = {
      ArrowLeft: () => (e.altKey ? p.onMove(clip.id, clip.startBeat - 0.1, true) : p.onMove(clip.id, clip.startBeat - step, false)),
      ArrowRight: () => (e.altKey ? p.onMove(clip.id, clip.startBeat + 0.1, true) : p.onMove(clip.id, clip.startBeat + step, false)),
      ',': () => p.onTrim(clip.id, 'end', end - 1),
      '.': () => p.onTrim(clip.id, 'end', end + 1),
      '<': () => p.onTrim(clip.id, 'start', clip.startBeat - 1),
      '>': () => p.onTrim(clip.id, 'start', clip.startBeat + 1),
      m: () => p.onMute([clip.id], !clip.muted),
      Delete: () => p.onRemove(clip.id),
      Backspace: () => p.onRemove(clip.id),
    };
    if (!act[e.key] || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    act[e.key]();
  };

  return (
    <div ref={area} className="relative flex-1 overflow-auto" data-testid="timeline">
      <div className="relative" style={{ width: LABEL + beats * px, minHeight: '100%' }}>
        <div
          className="sticky top-0 z-20 cursor-pointer border-b border-[var(--border-strong)] bg-[var(--bg)]"
          style={{ height: RULER }}
          onClick={(e) => { const beat = beatAt(e.clientX, e.clientY); if (beat !== null) p.onSeek(Math.round(beat)); }}
        >
          {Array.from({ length: Math.ceil(beats / every) }, (_, i) => (
            <span key={i} className="absolute border-l border-[var(--border-strong)] pl-1 text-xs text-[var(--text-secondary)]" style={{ left: LABEL + i * every * px, height: RULER }}>
              {(i * every) / 4 + 1}
            </span>
          ))}
          <span className="sticky left-0 inline-block bg-[var(--bg)] px-2 text-xs leading-7 text-[var(--text-muted)]" style={{ width: LABEL }}>Bar</span>
        </div>

        {!rows.length && (
          <p className="p-10 text-[var(--text-secondary)]" style={{ marginLeft: LABEL }}>
            Add a song on the left and press “Add to set”. Beats and sounds can go here too.
          </p>
        )}

        {rows.map((row, i) => {
          const track = project.tracks.find((t) => t.id === row.trackId)!;
          const lane = laneKey(row.trackId, row.layer);
          const laneClips = project.clips.filter((c) => laneKey(c.trackId, c.layer) === lane);
          const muted = laneClips.every((c) => c.muted);
          const first = i === 0 || rows[i - 1].trackId !== row.trackId;
          return (
            <div key={row.key} role="group" aria-label={`${LAYER[row.layer].name} lane of ${track.title}`}
              className={`relative border-b border-[var(--border-subtle)] ${first ? 'border-t-2 border-t-[var(--border-strong)]' : ''}`} style={{ height: ROW }}>
              <div className="sticky left-0 z-10 flex h-full flex-col justify-center gap-1 bg-[var(--bg-card)] px-2" style={{ width: LABEL }}>
                {row.sub === 0 && (
                  <>
                    <span className="truncate text-xs" title={track.title}>
                      <b style={{ color: LAYER[row.layer].color }}>{LAYER[row.layer].name}</b> {first && track.title}
                    </span>
                    <span className="flex gap-1">
                      <Toggle label={`Mute ${row.layer} of ${track.title}`} on={muted} color="var(--error)" onClick={() => p.onMute(laneClips.map((c) => c.id), !muted)}>Mute</Toggle>
                      <Toggle label={`Solo ${row.layer} of ${track.title}`} on={p.solo.has(lane)} color="var(--warning)" onClick={() => p.onSolo(lane)}>Solo</Toggle>
                    </span>
                  </>
                )}
              </div>
              {row.clips.map((clip) => {
                const active = drag?.clip.id === clip.id ? drag : null;
                const shown = active?.kind === 'move' ? settle(project, clip, active.beat, active.free) : clip;
                return (
                  <ClipView key={clip.id} project={project} player={player} clip={shown} title={track.title} hash={track.contentHash} px={px}
                    selected={p.selected === clip.id} trim={active && active.kind !== 'move' ? active : null} dragging={!!active}
                    onBody={begin('move', clip)} onStart={begin('start', clip)} onEnd={begin('end', clip)}
                    onPointerMove={during} onPointerUp={finish} onPointerCancel={() => setDrag(null)}
                    onKeyDown={keys(clip)} onFocus={() => p.onSelect(clip.id)} onGrabPart={p.onGrabPart} />
                );
              })}
            </div>
          );
        })}

        {ghost && <Ghost project={project} clip={ghost} px={px} />}
        <div ref={head} data-testid="playhead" className="pointer-events-none absolute top-0 z-10 h-full w-px bg-white" />
      </div>
    </div>
  );
}

function Toggle(p: { label: string; on: boolean; color: string; onClick: () => void; children: string }) {
  return (
    <button aria-label={p.label} aria-pressed={p.on} onClick={p.onClick}
      className="rounded border border-[var(--border-strong)] px-1.5 text-[11px]" style={p.on ? { background: p.color, color: 'black' } : undefined}>
      {p.children}
    </button>
  );
}

function Ghost({ project, clip, px }: { project: Project; clip: Clip; px: number }) {
  const cue = keyCue(project, clip);
  const color = cue ? CUE[cue].color : LAYER[clip.layer].color;
  const width = (clipEndBeat(project.tempoMap, clip) - clip.startBeat) * px;
  return (
    <div className="pointer-events-none absolute z-10 rounded border-2 border-dashed text-xs" style={{ left: LABEL + clip.startBeat * px, width, top: RULER, bottom: 0, borderColor: color, background: `${color}22` }}>
      <span className="sticky top-8 ml-1 rounded bg-black/70 px-1">{describe(project, clip)}</span>
    </div>
  );
}

/** Speed, pitch and key of a clip in plain words. */
export function describe(project: Project, clip: Clip): string {
  const cue = keyCue(project, clip);
  const words = [`${LAYER[clip.layer as LayerName].name}, bar ${Math.floor(clip.startBeat / 4 + 0.01) + 1}`];
  if (offTempo(project, clip)) words.push('too far from the set tempo to match');
  else if (clip.stretch !== 1) words.push(`${clip.stretch > 1 ? '+' : ''}${((clip.stretch - 1) * 100).toFixed(1)}% speed`);
  if (clip.pitchSemitones) words.push(`${clip.pitchSemitones > 0 ? 'up' : 'down'} ${Math.abs(clip.pitchSemitones)} semitone${Math.abs(clip.pitchSemitones) > 1 ? 's' : ''}`);
  if (cue) words.push(CUE[cue].text.toLowerCase());
  return words.join(' · ');
}

type ClipProps = {
  project: Project; player: Player; clip: Clip; title: string; hash: string; px: number; selected: boolean; dragging: boolean;
  trim: { kind: 'start' | 'end'; beat: number } | null;
  onBody: React.PointerEventHandler; onStart: React.PointerEventHandler; onEnd: React.PointerEventHandler;
  onPointerMove: React.PointerEventHandler; onPointerUp: () => void; onPointerCancel: () => void;
  onKeyDown: React.KeyboardEventHandler; onFocus: () => void;
  onGrabPart: Props['onGrabPart'];
};

function ClipView(p: ClipProps) {
  const { project, clip, px } = p;
  const end = clipEndBeat(project.tempoMap, clip);
  const left = p.trim?.kind === 'start' ? Math.min(Math.round(p.trim.beat), end - 0.25) : clip.startBeat;
  const right = p.trim?.kind === 'end' ? Math.max(Math.round(p.trim.beat), clip.startBeat + 0.25) : end;
  const cue = p.dragging ? keyCue(project, clip) : null;
  const warn = offTempo(project, clip) || fitOf(clip.stretch) !== 'ok';
  const { color } = LAYER[clip.layer];
  const track = project.tracks.find((t) => t.id === clip.trackId)!;
  const perSec = bpmAt(project.tempoMap, clip.startBeat) / 60 / clip.stretch;
  const move = { onPointerMove: p.onPointerMove, onPointerUp: p.onPointerUp, onPointerCancel: p.onPointerCancel };
  return (
    <div
      role="button" tabIndex={0} aria-pressed={p.selected} data-clip={clip.id} data-start-beat={clip.startBeat.toFixed(3)} data-stretch={clip.stretch.toFixed(5)}
      aria-label={`${p.title}, ${describe(project, clip)}`} title={describe(project, clip)}
      onPointerDown={p.onBody} {...move} onKeyDown={p.onKeyDown} onFocus={p.onFocus}
      className={`absolute top-1 touch-none overflow-hidden rounded border-2 outline-none ${p.dragging ? 'z-10 cursor-grabbing' : 'cursor-grab'} ${clip.muted ? 'opacity-30' : ''}`}
      style={{
        left: LABEL + left * px, width: Math.max(6, (right - left) * px), height: ROW - 10, background: `${color}26`,
        borderColor: cue ? CUE[cue].color : p.selected ? 'white' : warn ? 'var(--warning)' : `${color}88`,
      }}
    >
      <Waveform player={p.player} hash={p.hash} layer={clip.layer} from={clip.srcStartSec} to={clip.srcEndSec} width={(end - clip.startBeat) * px} color={color} />
      {(track.kind ?? 'song') === 'song' && track.sections.filter((s) => s.endSec > clip.srcStartSec + 0.05 && s.startSec < clip.srcEndSec - 0.05).map((s, i) => {
        const from = Math.max(s.startSec, clip.srcStartSec);
        const to = Math.min(s.endSec, clip.srcEndSec);
        return (
          <span key={i} title={`Drag to copy the ${s.label}`}
            className="absolute top-0 h-3.5 cursor-copy touch-none overflow-hidden border-l border-black/60 bg-black/50 px-1 text-[10px] leading-3.5"
            style={{ left: (from - clip.srcStartSec) * perSec * px, width: (to - from) * perSec * px }}
            onPointerDown={(e) => { e.stopPropagation(); p.onGrabPart({ trackId: clip.trackId, layer: clip.layer, srcStartSec: from, srcEndSec: to }, e); }}>
            {s.label}
          </span>
        );
      })}
      <span className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize touch-none hover:bg-white/50" onPointerDown={p.onStart} {...move} />
      <span className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize touch-none hover:bg-white/50" onPointerDown={p.onEnd} {...move} />
    </div>
  );
}
