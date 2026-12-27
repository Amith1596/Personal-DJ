'use client';
import { useRef } from 'react';
import { AUDIO_FILES } from '../engine/listen';
import type { PartRef } from '../project/edit';
import type { Project, Track } from '../project/types';
import { button, LAYER } from './theme';

export type Work = { state: 'queued' | 'splitting' | 'failed'; error?: string };

type Props = {
  project: Project;
  work: Record<string, Work>;
  busy: string | null;
  engineRunning: boolean | null;
  /** Only a page opened on the owner's computer can reach the engine. */
  canSplit: boolean;
  onFiles: (files: File[]) => void;
  onAddSong: (track: Track) => void;
  onAddPart: (part: PartRef) => void;
  onGrabPart: (part: PartRef, event: React.PointerEvent) => void;
  onScale: (track: Track, by: 'half' | 'double') => void;
  onSplit: (track: Track) => void;
  onShiftBeat: (track: Track, by: 'half' | 'one') => void;
  onRemove: (track: Track) => void;
};

export function SongBin(p: Props) {
  const input = useRef<HTMLInputElement>(null);
  const songs = p.project.tracks.filter((t) => (t.kind ?? 'song') === 'song');
  return (
    <>
      <button className="flex flex-col items-center rounded-xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-input)] px-3 py-4 hover:border-[var(--primary)]" onClick={() => input.current?.click()}>
        <span className="font-semibold">Add songs</span>
        <span className="text-xs text-[var(--text-muted)]">or drop files here</span>
      </button>
      <input
        ref={input} type="file" accept={AUDIO_FILES} multiple hidden aria-label="Song files"
        onChange={(e) => { p.onFiles([...(e.target.files ?? [])]); e.target.value = ''; }}
      />
      <p className="text-xs text-[var(--text-muted)]">Your songs stay on this computer. Nothing is uploaded.</p>
      {p.busy && <p className="text-sm text-[var(--text-secondary)]">{p.busy}</p>}
      {songs.map((track) => <SongCard key={track.id} {...p} track={track} job={p.work[track.id]} />)}
      {p.engineRunning === false && songs.some((t) => t.layers.length === 1) && (
        <p className="rounded-md border border-[var(--border-strong)] p-2 text-xs text-[var(--text-secondary)]">
          {p.canSplit ? 'To split songs into vocals, drums, bass and melody, start the engine with pnpm studio.' : 'Splitting songs into vocals, drums, bass and melody only works when Studio runs on your own computer.'}
        </p>
      )}
    </>
  );
}

const fix = 'rounded border border-[var(--border-strong)] px-1.5 py-0.5 hover:text-white';

function SongCard({ track, job, onAddSong, onAddPart, onGrabPart, onShiftBeat, onScale, onSplit, onRemove, engineRunning }: Props & { track: Track; job?: Work }) {
  const ready = track.layers.length > 0;
  const parts = track.layers.filter((l) => l !== 'mix');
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
          <button className={`${button} mb-2 w-full`} onClick={() => onAddSong(track)}>Add to set</button>
          <p className="mb-1 text-xs text-[var(--text-muted)]">{parts.length ? 'Or drag one part onto the timeline' : 'Or drag one section onto the timeline'}</p>
          {(parts.length ? parts : track.layers).map((layer) => (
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
          <details className="mt-2 text-xs text-[var(--text-secondary)]">
            <summary className="cursor-pointer">Beat sounds off?</summary>
            <div className="mt-1 flex flex-wrap gap-1">
              <button className={fix} aria-label={`Shift ${track.title} by half a beat`} onClick={() => onShiftBeat(track, 'half')}>Half a beat</button>
              <button className={fix} aria-label={`Move beat 1 of ${track.title}`} onClick={() => onShiftBeat(track, 'one')}>Move beat 1</button>
              {track.bpm <= 110 && <button className={fix} aria-label={`Read ${track.title} at double speed`} onClick={() => onScale(track, 'double')}>Double speed</button>}
              {track.bpm >= 100 && <button className={fix} aria-label={`Read ${track.title} at half speed`} onClick={() => onScale(track, 'half')}>Half speed</button>}
            </div>
          </details>
          {job?.state === 'failed' && <p className="mt-2 text-xs text-[var(--error)]">{job.error}</p>}
          {!parts.length && job && job.state !== 'failed' && <p className="mt-2 text-xs text-[var(--text-secondary)]">{job.state === 'queued' ? 'Waiting to be split' : 'Splitting into parts. You can use the song meanwhile.'}</p>}
          {!parts.length && engineRunning && (!job || job.state === 'failed') && <button className={`${button} mt-2 w-full`} onClick={() => onSplit(track)}>Split into parts</button>}
        </>
      ) : job?.state === 'failed' ? (
        <div className="text-xs">
          <p className="mb-2 text-[var(--error)]">{job.error}</p>
          <button className={button} onClick={() => onSplit(track)}>Try again</button>
        </div>
      ) : (
        <p className="text-xs text-[var(--text-secondary)]">
          {job?.state === 'queued' ? 'Waiting to be split' : 'Splitting into parts. This takes a few minutes, once per song.'}
        </p>
      )}
    </section>
  );
}
