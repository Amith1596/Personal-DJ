import { describe, expect, it } from 'vitest';
import { askClaude, beatTrack, emptyBeat, isEmpty, PRESETS, quantise, readBeat, renderBeat, setBars, toggle } from './beat';
import { PLAIN, shapeSound, SOUNDS, soundTrack } from './catalogue';
import { hzOf, RATE } from './synth';

const top = (a: Float32Array) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const ok = (a: Float32Array) => a.every(Number.isFinite);

describe('beats', () => {
  it.each(Object.entries(PRESETS))('%s renders to an exact loop that does not clip', (_, beat) => {
    const [l, r] = renderBeat(beat);
    expect(l.length).toBe(Math.round(((beat.bars * 240) / beat.bpm) * RATE));
    expect(ok(l) && ok(r)).toBe(true);
    expect(top(l)).toBeGreaterThan(0.3);
    expect(Math.max(top(l), top(r))).toBeLessThanOrEqual(0.8901);
    expect(renderBeat(beat)[0]).toEqual(l);
  });
  it.each(['sub', '808', 'growl'] as const)('%s bass has real low end', (bass) => {
    const [l] = renderBeat({ ...emptyBeat(120, 1), bass, hits: { a1: [0] } });
    expect(top(l)).toBeGreaterThan(0.2);
  });
  it('edits, lengthens, shortens and snaps taps', () => {
    let b = toggle(emptyBeat(120, 1), 'bd', 4);
    b = toggle(b, 'bd', 0);
    expect(b.hits.bd).toEqual([0, 4]);
    expect(setBars(b, 2).hits.bd).toEqual([0, 4, 16, 20]);
    expect(setBars(setBars(b, 2), 1).hits.bd).toEqual([0, 4]);
    expect(isEmpty(toggle(toggle(b, 'bd', 0), 'bd', 4))).toBe(true);
    expect(quantise(0.51, b)).toBe(4);
    expect(quantise(1.99, b)).toBe(0);
  });
  it('takes a beat back from Claude and explains a bad one', () => {
    const back = readBeat(`Here you go:\n\`\`\`json\n${JSON.stringify(PRESETS.Trap)}\n\`\`\``);
    expect(back).toEqual(PRESETS.Trap);
    expect(askClaude(PRESETS.House, 'darker')).toContain('darker');
    expect(() => readBeat('hello')).toThrow('not a beat');
    expect(() => readBeat('{"bpm":500,"bars":1,"hits":{}}')).toThrow('bpm');
    expect(() => readBeat('{"bpm":100,"bars":99,"hits":{}}')).toThrow('bars');
    expect(() => readBeat('{"bpm":100,"bars":1}')).toThrow('no hits');
    expect(() => readBeat('{"bpm":100,"bars":1,"hits":{"cowbell":[0]}}')).toThrow('cowbell');
    expect(() => readBeat('{"bpm":100,"bars":1,"hits":{"bd":[99]}}')).toThrow('inside');
  });
  it('becomes a track on the grid', () => {
    const t = beatTrack(PRESETS.House, 'House', 'x');
    expect(t.beats).toHaveLength(8);
    expect(t.layers).toEqual(['loop']);
  });
});

describe('sounds', () => {
  it.each(SOUNDS.map((s) => [s.name, s] as const))('%s makes a clean sound', (_, s) => {
    const raw = s.make();
    expect(ok(raw)).toBe(true);
    expect(top(raw)).toBeGreaterThan(0.08);
    const [l, r] = shapeSound(raw, { ...PLAIN, ...s.shape });
    expect(ok(l) && ok(r)).toBe(true);
    expect(Math.max(top(l), top(r))).toBeLessThanOrEqual(0.8901);
  });
  it('shapes length, pitch and tone', () => {
    const raw = SOUNDS[0].make();
    expect(shapeSound(raw, { ...PLAIN, pitch: 12 })[0].length).toBe(Math.floor(raw.length / 2));
    expect(shapeSound(raw, { ...PLAIN, echo: 0.5 })[0].length).toBeGreaterThan(raw.length);
    const snap = SOUNDS.find((s) => s.id === 'snap')!.make();
    expect(top(shapeSound(snap, { ...PLAIN, dark: 1 })[0])).toBeLessThan(top(snap) / 2);
    expect(soundTrack('a', 'b', 1).kind).toBe('sound');
    expect(hzOf('a4')).toBe(440);
    expect(() => hzOf('h9')).toThrow();
  });
});
