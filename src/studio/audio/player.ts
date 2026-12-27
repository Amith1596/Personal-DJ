import type { Project } from '../project/types';
import { bake, RATE } from './bake';
import { limit } from './limiter';
import { bakeKey, needsBake, setLength, toParts, type Part } from './schedule';
import { encodeWav } from './wav';

export type StemUrl = (contentHash: string, layer: string) => string;
export type Ready = { buffer: AudioBuffer; offset: number };
export type Audible = (part: Part) => boolean;

const EDGE = 0.003; // a fade this short stops clicks and keeps the attack

/** Connect parts to a context. Live playback and export both use this. */
export function buildGraph(
  ctx: BaseAudioContext, parts: Part[], ready: Map<string, Ready>, at: number, fromSec: number, audible: Audible,
): { sources: AudioBufferSourceNode[]; levels: Map<Part, GainNode> } {
  const sources: AudioBufferSourceNode[] = [];
  const levels = new Map<Part, GainNode>();
  for (const part of parts) {
    const audio = ready.get(bakeKey(part));
    if (!audio || part.endSec <= fromSec) continue;
    const skip = Math.max(0, fromSec - part.startSec);
    const begin = at + Math.max(0, part.startSec - fromSec);
    const length = part.endSec - part.startSec - skip;
    const edge = Math.min(EDGE, length / 2);

    const source = new AudioBufferSourceNode(ctx, { buffer: audio.buffer });
    const envelope = new GainNode(ctx, { gain: 0 });
    envelope.gain.setValueAtTime(0, begin);
    envelope.gain.linearRampToValueAtTime(part.gain, begin + edge);
    envelope.gain.setValueAtTime(part.gain, begin + length - edge);
    envelope.gain.linearRampToValueAtTime(0, begin + length);
    const level = new GainNode(ctx, { gain: audible(part) ? 1 : 0 });
    source.connect(envelope).connect(level).connect(ctx.destination);
    source.start(begin, audio.offset + skip, length);
    sources.push(source);
    levels.set(part, level);
  }
  return { sources, levels };
}

export class Player {
  private ctx: AudioContext | null = null;
  private decoded = new Map<string, Promise<AudioBuffer>>();
  private baked = new Map<string, Promise<AudioBuffer>>();
  private live: ReturnType<typeof buildGraph> | null = null;
  private startedAt = 0;
  private fromSec = 0;
  private lengthSec = 0;
  private turn = 0;

  constructor(private stemUrl: StemUrl) {}

  /** The unstretched audio of one layer, decoded once. */
  source(contentHash: string, layer: string): Promise<AudioBuffer> {
    const url = this.stemUrl(contentHash, layer);
    let audio = this.decoded.get(url);
    if (!audio) {
      audio = fetch(url).then(async (reply) => {
        if (!reply.ok) throw new Error('A layer could not be loaded. Is the engine still running?');
        return new OfflineAudioContext(2, 1, RATE).decodeAudioData(await reply.arrayBuffer());
      });
      audio.catch(() => this.decoded.delete(url));
      this.decoded.set(url, audio);
    }
    return audio;
  }

  private async load(part: Part): Promise<Ready> {
    const source = await this.source(part.contentHash, part.layer);
    if (!needsBake(part)) return { buffer: source, offset: part.srcStartSec };
    const key = bakeKey(part);
    let audio = this.baked.get(key);
    if (!audio) {
      audio = bake(source, part);
      audio.catch(() => this.baked.delete(key));
      this.baked.set(key, audio);
    }
    return { buffer: await audio, offset: 0 };
  }

  /** Load and bake everything the project needs. Drops audio it no longer uses. */
  async prepare(project: Project, onProgress: (done: number, total: number) => void = () => {}): Promise<Map<string, Ready>> {
    const parts = toParts({ ...project, clips: project.clips.map((c) => ({ ...c, muted: false })) });
    const keys = new Set(parts.map(bakeKey));
    for (const key of this.baked.keys()) if (!keys.has(key)) this.baked.delete(key);
    const unique = [...new Map(parts.map((p) => [bakeKey(p), p])).values()];
    const ready = new Map<string, Ready>();
    let done = 0;
    onProgress(0, unique.length);
    const queue = [...unique];
    // Three at a time keeps memory in check.
    await Promise.all([0, 1, 2].map(async () => {
      for (let part = queue.shift(); part; part = queue.shift()) {
        ready.set(bakeKey(part), await this.load(part));
        onProgress(++done, unique.length);
      }
    }));
    return ready;
  }

  /** Resolves true if this call is the one now playing. */
  async play(project: Project, fromSec: number, audible: Audible, onProgress?: (done: number, total: number) => void): Promise<boolean> {
    const turn = ++this.turn;
    this.ctx ??= new AudioContext({ sampleRate: RATE });
    await this.ctx.resume();
    const ready = await this.prepare(project, onProgress);
    if (turn !== this.turn) return false;
    // Keep time moving if something was already playing while this was baking.
    const from = this.live ? this.position() : fromSec;
    this.silence();
    const parts = toParts(project);
    this.lengthSec = setLength(parts);
    this.fromSec = from >= this.lengthSec ? 0 : from;
    this.startedAt = this.ctx.currentTime + 0.05;
    this.live = buildGraph(this.ctx, parts, ready, this.startedAt, this.fromSec, audible);
    return true;
  }

  setAudible(audible: Audible): void {
    this.live?.levels.forEach((level, part) => level.gain.setTargetAtTime(audible(part) ? 1 : 0, this.ctx!.currentTime, 0.01));
  }

  private silence(): void {
    this.live?.sources.forEach((s) => { s.stop(); s.disconnect(); });
    this.live = null;
  }

  stop(): number {
    const at = this.position();
    this.turn++;
    this.silence();
    this.fromSec = at;
    return at;
  }

  get playing(): boolean { return this.live !== null; }
  get ended(): boolean { return this.live !== null && this.position() >= this.lengthSec; }

  position(): number {
    if (!this.live || !this.ctx) return this.fromSec;
    return Math.min(this.lengthSec, this.fromSec + Math.max(0, this.ctx.currentTime - this.startedAt));
  }

  /** Render the whole set. Mutes count. Solo does not, it is only for listening. */
  async render(project: Project, onProgress?: (done: number, total: number) => void): Promise<Float32Array[]> {
    const ready = await this.prepare(project, onProgress);
    const parts = toParts(project);
    const seconds = setLength(parts);
    if (!seconds) throw new Error('There is nothing on the timeline to export.');
    const ctx = new OfflineAudioContext(2, Math.round(seconds * RATE), RATE);
    buildGraph(ctx, parts, ready, 0, 0, () => true);
    const mix = await ctx.startRendering();
    const channels = [mix.getChannelData(0), mix.getChannelData(1)];
    limit(channels, RATE);
    return channels;
  }

  async exportWav(project: Project, onProgress?: (done: number, total: number) => void): Promise<Blob> {
    return new Blob([encodeWav(await this.render(project, onProgress), RATE)], { type: 'audio/wav' });
  }
}

/** Loudest sample in each of `count` slices, for drawing. */
export function peaks(buffer: AudioBuffer, perSecond = 40): Float32Array {
  const data = buffer.getChannelData(0);
  const size = Math.round(buffer.sampleRate / perSecond);
  const out = new Float32Array(Math.ceil(data.length / size));
  for (let i = 0; i < data.length; i++) {
    const v = Math.abs(data[i]);
    const slot = Math.floor(i / size);
    if (v > out[slot]) out[slot] = v;
  }
  return out;
}
