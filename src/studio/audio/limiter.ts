export const CEILING_DB = -1;

/**
 * Look-ahead peak limiter, in place. Every sample ends at or below the ceiling.
 * Runs on the rendered mix, so the exported file can never clip.
 */
export function limit(channels: Float32Array[], sampleRate: number, ceilingDb = CEILING_DB): void {
  const ceiling = 10 ** (ceilingDb / 20);
  const frames = channels[0]?.length ?? 0;
  const ahead = Math.max(1, Math.round(sampleRate * 0.005));
  const release = Math.exp(-1 / (sampleRate * 0.1));

  const need = new Float32Array(frames);
  let hot = false;
  for (let i = 0; i < frames; i++) {
    let peak = 0;
    for (const c of channels) peak = Math.max(peak, Math.abs(c[i]));
    need[i] = peak > ceiling ? ceiling / peak : 1;
    hot ||= peak > ceiling;
  }
  if (!hot) return;

  // Walk backwards so the gain is already down when a peak arrives.
  const slope = 1 / ahead;
  let soon = 1;
  for (let i = frames - 1; i >= 0; i--) {
    soon = Math.min(need[i], soon + slope);
    need[i] = soon;
  }
  let gain = 1;
  for (let i = 0; i < frames; i++) {
    gain = Math.min(need[i], 1 - (1 - gain) * release);
    for (const c of channels) c[i] = Math.max(-ceiling, Math.min(ceiling, c[i] * gain));
  }
}
