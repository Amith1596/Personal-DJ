'use client';
import { memo, useEffect, useRef } from 'react';
import { peaks, type Player } from '../audio/player';

const PER_SECOND = 40;
const cache = new WeakMap<AudioBuffer, Float32Array>();

type Props = { player: Player; hash: string; layer: string; from: number; to: number; width: number; color: string };

/** Draws the source audio of a clip. The canvas never grows past a safe size. */
export const Waveform = memo(function Waveform({ player, hash, layer, from, to, width, color }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let stale = false;
    player.source(hash, layer).then((buffer) => {
      const canvas = ref.current;
      if (stale || !canvas) return;
      let data = cache.get(buffer);
      if (!data) cache.set(buffer, (data = peaks(buffer, PER_SECOND)));
      const g = canvas.getContext('2d')!;
      const w = (canvas.width = Math.max(1, Math.min(6000, Math.round(width))));
      const h = (canvas.height = 44);
      g.fillStyle = color;
      for (let x = 0; x < w; x += 2) {
        const a = Math.floor((from + ((to - from) * x) / w) * PER_SECOND);
        const b = Math.max(a + 1, Math.floor((from + ((to - from) * (x + 2)) / w) * PER_SECOND));
        let top = 0;
        for (let i = a; i < b && i < data.length; i++) top = Math.max(top, data[i]);
        const size = Math.max(1, Math.sqrt(top) * h);
        g.fillRect(x, (h - size) / 2, 1.4, size);
      }
    }, () => {});
    return () => { stale = true; };
  }, [player, hash, layer, from, to, width, color]);
  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full opacity-70" />;
});
