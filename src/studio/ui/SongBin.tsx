'use client';
import { useRef, useState } from 'react';
import type { PartRef } from '../project/edit';
import type { Project, Track } from '../project/types';
import { button, LAYER } from './theme';

export type Work = { state: 'queued' | 'splitting' | 'failed'; error?: string };

type Props = {
  project: Project;
  work: Record<string, Work>;
  busy: string | null;
  engineRunning: boolean | null;
  onFiles: (files: File[]) => void;
  onAddSong: (track: Track) => void;
  onAddPart: (part: PartRef) => void;
  onGrabPart: (part: PartRef, event: React.PointerEvent) => void;
  onShiftBeat: (track: Track, by: 'half' | 'one') => void;
  onRetry: (track: Track) => void;
  onRemove: (track: Track) => void;
};

export function SongBin(p: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <aside
      className={`flex w-72 shrink-0 flex-col gap-3 overflow-y-auto border-r p-3 ${over ? 'border-[var(--primary)] bg-[var(--bg-input)]' : 'border-[var(--border-subtle)]'}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); p.onFiles([...e.dataTransfer.files]); }}
    >
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Songs</h2>
        <button className={button} disabled={!p.engineRunning} onClick={() => input.current?.click()}>Add songs</button>
        <input
          ref={input} type="file" accept="audio/*" multiple hidden aria-label="Song files"
          onChange={(e) => { p.onFiles([...(e.target.files ?? [])]); e.target.value = ''; }}
        />
      </div>
      {p.engineRunning === false && (
        <p className="rounded-md border border-[var(--warning)] p-2 text-xs">
          The engine is not running, so your own songs cannot be split. The demo songs still work.
        </p>
      )}
      {p.busy && <p className="text-sm text-[var(--text-secondary)]">{p.busy}</p>}
      {p.project.tracks.map((track) => (
        <SongCard key={track.id} {...p} track={track} job={p.work[track.id]} />
      ))}
    </aside>
  );
}

function SongCard({ track, job, onAddSong, onAddPart, onGrabPart, onShiftBeat, onRetry, onRemove }: Props & { track: Track; job?: Work }) {
  const ready = track.layers.length > 0;
  return (
    <section aria-label={track.title} className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] p-3">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold">{track.title}</h3>
        <button aria-label={`Remove ${track.title}`} className="text-[var(--text-muted)] hover:text-white" onClick={() => onRemove(track)}>×</button>
      </div>
      <p className="mb-2 text-xs text-[var(--text-secondary)]">
        {track.bpm.toFixed(1)} BPM · {track.key.tonic} {track.key.scale} ({track.key.camelot})
      </p>
      {ready ? (
        <>
          <button className={`${button} mb-2 w-full`} onClick={() => onAddSong(track)}>Add whole song</button>
          <p className="mb-1 text-xs text-[var(--text-muted)]">Or drag one part onto the timeline</p>
          {track.layers.map((layer) => (
            <div key={layer} className="mb-1 flex items-center gap-1">
              <span className="w-12 text-xs" style={{ color: LAYER[layer].color }}>{LAYER[layer].name}</span>
              <div className="flex flex-1 gap-px">
                {track.sections.map((s, i) => {
                  const part = { trackId: track.id, layer, srcStartSec: s.startSec, srcEndSec: s.endSec };
                  return (
                    <button
                      key={i}
                      title={`${LAYER[layer].name}, ${s.label}, ${Math.round(s.endSec - s.startSec)} s`}
                      aria-label={`Add ${layer} ${s.label} ${i + 1} of ${track.title} at the playhead`}
                      className="h-6 min-w-1.5 cursor-grab touch-none overflow-hidden rounded-sm text-[10px] text-black hover:brightness-125"
                      style={{ flexGrow: s.endSec - s.startSec, flexBasis: 0, background: LAYER[layer].color, opacity: s.label === 'chorus' ? 1 : 0.6 }}
                      onPointerDown={(e) => onGrabPart(part, e)}
                      onClick={() => onAddPart(part)}
                    >
                      {s.label[0].toUpperCase()}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="mt-2 flex items-center gap-1 text-xs text-[var(--text-muted)]">
            Beat off?
            <button className="rounded border border-[var(--border-strong)] px-1.5 hover:text-white" aria-label={`Shift ${track.title} by half a beat`} onClick={() => onShiftBeat(track, 'half')}>Half a beat</button>
            <button className="rounded border border-[var(--border-strong)] px-1.5 hover:text-white" aria-label={`Move beat 1 of ${track.title}`} onClick={() => onShiftBeat(track, 'one')}>Move beat 1</button>
          </div>
        </>
      ) : job?.state === 'failed' ? (
        <div className="text-xs">
          <p className="mb-2 text-[var(--error)]">{job.error}</p>
          <button className={button} onClick={() => onRetry(track)}>Try again</button>
        </div>
      ) : (
        <p className="text-xs text-[var(--text-secondary)]">
          {job?.state === 'queued' ? 'Waiting to be split' : 'Splitting into parts. This takes a few minutes, once per song.'}
        </p>
      )}
    </section>
  );
}
