'use client';
import { useId, useState } from 'react';

const ACCEPT = 'audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.aif,.aiff';

/** One large target to click or drop a song on. The label opens the picker without any script. */
export default function SongPicker({ label, file, onFile }: { label: string; file: File | null; onFile: (file: File) => void }) {
  const id = useId();
  const [over, setOver] = useState(false);
  const [problem, setProblem] = useState('');
  const take = (next?: File) => {
    if (!next) return;
    const audio = next.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|flac|ogg|aiff?)$/i.test(next.name);
    setProblem(audio ? '' : `${next.name} is not a song this page can read.`);
    if (audio) onFile(next);
  };
  return (
    <div>
      <input id={id} type="file" accept={ACCEPT} aria-label={label} className="peer sr-only" onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }} />
      <label
        htmlFor={id}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}
        className={`flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-4 text-center transition-colors hover:border-[var(--primary)] peer-focus-visible:border-[var(--primary)] ${over ? 'border-[var(--primary)] bg-[var(--primary-soft)]' : 'border-[var(--border-strong)] bg-[var(--bg-input)]'}`}
      >
        <span className="font-semibold text-[var(--text-primary)]">{file ? 'Choose a different song' : 'Choose a song'}</span>
        <span className="max-w-full truncate text-xs text-[var(--text-muted)]">{file ? file.name : 'or drop an MP3, WAV or M4A here'}</span>
      </label>
      {problem && <p role="alert" className="mt-1 text-xs text-[var(--error)]">{problem}</p>}
    </div>
  );
}
