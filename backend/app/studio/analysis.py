"""Tempo, beats, bars, key and sections for a whole song.

Essentia finds rough beats. They are then moved onto the real hits, tracked
through the song so slow drift is followed, and grouped into bars.
"""

import math

import numpy as np

SR = 44100
HOP = 256
BLOCK = 16  # beats per tracking step
STEADY_SECONDS = 0.02  # a song within this of a straight grid gets one


class AnalysisError(RuntimeError):
    """The message is safe to show in the browser."""


def onsets(audio: np.ndarray, low: float, high: float, size: int = 1024) -> np.ndarray:
    """Rise in energy inside one frequency band, per hop, scaled to 0..1."""
    padded = np.pad(audio, size // 2)
    frames = np.lib.stride_tricks.sliding_window_view(padded, size)[::HOP]
    keep = slice(*np.searchsorted(np.fft.rfftfreq(size, 1 / SR), [low, high]))
    window = np.hanning(size).astype(np.float32)
    band = np.concatenate(
        [
            np.log1p(20 * np.abs(np.fft.rfft(frames[i : i + 4096] * window, axis=1)[:, keep])).mean(axis=1)
            for i in range(0, len(frames), 4096)
        ]
    )
    rise = np.maximum(0, np.diff(band, prepend=band[0]))
    return rise / (np.percentile(rise, 99.5) or 1)


def _smooth(curve: np.ndarray) -> np.ndarray:
    kernel = np.hanning(5) / np.hanning(5).sum()
    return np.convolve(curve, kernel, "same")


def _strength(curve: np.ndarray, times: np.ndarray) -> float:
    return float(np.interp(times * SR / HOP, np.arange(len(curve)), curve).mean())


def _anchor(every: np.ndarray, low: np.ndarray, beats: np.ndarray) -> tuple[float, float]:
    """Period and position of the beat inside one well-behaved window."""
    rough = float(np.median(np.diff(beats)))
    start, end = beats[0], beats[-1]
    index = np.round((beats - start) / rough)
    middle = float(np.median(beats - index * rough))

    def grid(period: float, offset: float) -> np.ndarray:
        return np.arange(offset + math.ceil((start - offset) / period) * period, end, period)

    best = (-1.0, rough, middle)
    for span, shift, steps, slots in ((0.012, rough / 2, 49, 73), (0.0008, 0.012, 17, 17), (0.0002, 0.003, 9, 13)):
        _, p0, o0 = best
        for period in p0 * (1 + np.linspace(-span, span, steps)):
            for offset in o0 + np.linspace(-shift, shift, slots):
                score = _strength(every, grid(period, offset))
                if score > best[0]:
                    best = (score, float(period), float(offset))
    _, period, offset = best
    # Trackers often lock onto off-beat hats. The kick decides.
    if _strength(low, grid(period, offset + period / 2)) > 1.3 * _strength(low, grid(period, offset)):
        offset += period / 2
        offset = max(offset + np.linspace(-0.03, 0.03, 25), key=lambda o: _strength(low, grid(period, o)))
    return period, float(offset)


def _track(every: np.ndarray, period: float, anchor: float, duration: float) -> np.ndarray:
    """Follow the beat outwards from the anchor, one block at a time."""
    typical = float(every.mean()) or 1.0
    marks = {0: anchor}
    sure = {0}
    shifts = np.linspace(-0.04, 0.04, 33)
    for direction in (1, -1):
        time, step = anchor, period
        block = 0
        while 0 < time + direction * step * BLOCK / 2 < duration:
            block += direction
            time += direction * step * BLOCK
            hits = time + np.arange(-BLOCK // 2, BLOCK // 2) * step
            hits = hits[(hits > 0.05) & (hits < duration - 0.05)]
            if len(hits) < 4:
                break
            scores = [_strength(every, hits + s) for s in shifts]
            top = int(np.argmax(scores))
            if scores[top] > 1.8 * typical and 0 < top < len(shifts) - 1:
                error = shifts[top]
                time += error * 0.7
                step += direction * error * 0.15 / BLOCK
                sure.add(block)
            marks[block] = time

    blocks = np.array(sorted(marks))
    times = np.array([marks[b] for b in blocks])
    known = np.array([b in sure for b in blocks])
    if known.sum() >= 3:
        slope, start = np.polyfit(blocks[known], times[known], 1)
        if np.percentile(np.abs(times[known] - (start + slope * blocks[known])), 90) < STEADY_SECONDS:
            times = start + slope * blocks
    if len(blocks) < 2:
        blocks, times = np.array([0, 1]), np.array([anchor, anchor + period * BLOCK])

    first_step, last_step = np.diff(times)[0] / BLOCK, np.diff(times)[-1] / BLOCK
    index = np.arange(blocks[0] * BLOCK, blocks[-1] * BLOCK + 1)
    inside = np.interp(index / BLOCK, blocks, times)
    before = np.arange(inside[0] - first_step, -1e-6, -first_step)[::-1]
    after = np.arange(inside[-1] + last_step, duration, last_step)
    beats = np.concatenate([before, inside, after])
    return beats[(beats >= 0) & (beats < duration)]


def _peak_at(curve: np.ndarray, times: np.ndarray) -> np.ndarray:
    centre = np.round(times * SR / HOP).astype(int)[:, None] + np.arange(-4, 5)
    return curve[np.clip(centre, 0, len(curve) - 1)].max(axis=1)


def bar_phase(audio: np.ndarray, low: np.ndarray, mid: np.ndarray, beats: np.ndarray) -> int:
    """Best guess at which beat starts the bar. The user can correct it."""
    size = int(np.median(np.diff(beats)) * SR)
    usable = beats[(beats * SR).astype(int) + size <= len(audio)]
    if len(usable) < 12:
        return 0
    keep = slice(*np.searchsorted(np.fft.rfftfreq(size, 1 / SR), [100, 2000]))
    window = np.hanning(size)
    spectra = np.array(
        [np.sqrt(np.abs(np.fft.rfft(audio[int(t * SR) :][:size] * window))[keep]) for t in usable]
    )
    spectra /= np.linalg.norm(spectra, axis=1, keepdims=True) + 1e-9
    # Compare across two beats, so a snare on every other beat cancels out.
    change = np.zeros(len(usable))
    change[2:] = 1 - np.einsum("ij,ij->i", spectra[2:], spectra[:-2])

    def by_phase(values: np.ndarray) -> np.ndarray:
        out = np.array([values[p::4].mean() for p in range(4)])
        return (out - out.mean()) / (np.abs(values).mean() + 1e-9)

    chords = by_phase(change)
    pair = (chords + np.roll(chords, -1)) / 2  # a chord change shows on beats 1 and 2
    snares = by_phase(_peak_at(mid, usable))
    backbeat = (np.roll(snares, -1) + np.roll(snares, -3) - snares - np.roll(snares, -2)) / 4
    return int(np.argmax(by_phase(_peak_at(low, usable)) + backbeat + pair))


def sections(audio: np.ndarray, downbeats: np.ndarray, duration: float) -> list[dict]:
    """Split where the sound changes, on four-bar lines, and label by energy."""
    edges = np.append(downbeats, duration)
    size = 4096
    keep = np.geomspace(40, 12000, 25)
    bins = np.searchsorted(np.fft.rfftfreq(size, 1 / SR), keep)
    bars = []
    for start, end in zip(edges[:-1], edges[1:]):
        chunk = audio[int(start * SR) : int(end * SR)]
        frames = chunk[: len(chunk) // size * size].reshape(-1, size)
        if not len(frames):
            bars.append(np.full(24, -12.0))
            continue
        power = (np.abs(np.fft.rfft(frames * np.hanning(size), axis=1)) ** 2).mean(axis=0)
        bars.append(np.log10(np.array([power[a : max(b, a + 1)].mean() for a, b in zip(bins, bins[1:])]) + 1e-9))
    bars = np.array(bars)
    count = len(bars)
    if count < 8:
        return [{"label": "verse", "startSec": 0.0, "endSec": round(duration, 3)}]

    novelty = np.zeros(count)
    for i in range(4, count - 3):
        novelty[i] = np.linalg.norm(bars[i : i + 4].mean(axis=0) - bars[i - 4 : i].mean(axis=0))
    # Producers change things every four bars. Use the line that fits best.
    phase = int(np.argmax([novelty[p::4].mean() for p in range(4)]))
    wanted = max(2, round(duration / 25))
    cuts: list[int] = []
    for i in np.argsort(novelty)[::-1]:
        if len(cuts) >= wanted or novelty[i] <= novelty.mean():
            break
        if (i - phase) % 4 == 0 and all(abs(i - c) >= 4 for c in cuts):
            cuts.append(int(i))
    cuts = [0, *sorted(cuts), count]

    loud = 10 ** bars[:, 2:].max(axis=1)
    levels = [float(np.sqrt(loud[a:b].mean())) for a, b in zip(cuts, cuts[1:])]
    low, high = min(levels), max(levels)
    out = []
    for i, (a, b) in enumerate(zip(cuts, cuts[1:])):
        relative = (levels[i] - low) / (high - low) if high > low else 0.5
        if i == 0 and relative < 0.6:
            label = "intro"
        elif i == len(levels) - 1 and relative < 0.6:
            label = "outro"
        elif relative > 0.7:
            label = "chorus"
        elif relative < 0.25:
            label = "bridge"
        else:
            label = "verse"
        start = 0.0 if a == 0 else float(downbeats[a])
        end = duration if b == count else float(downbeats[b])
        out.append({"label": label, "startSec": round(start, 3), "endSec": round(end, 3)})
    return out


def beat_grid(audio: np.ndarray, rough: np.ndarray) -> tuple[np.ndarray, int]:
    """All beats of the song in seconds, and the index of the first downbeat."""
    duration = len(audio) / SR
    low, mid, high = onsets(audio, 30, 130), onsets(audio, 250, 2500), onsets(audio, 6000, 16000)
    every, kick = _smooth(low + mid + 0.5 * high), _smooth(low)
    # Start where the beat is clearest, not in a quiet intro.
    starts = np.arange(0, max(duration - 24, 0) + 1, 8)
    windows = [rough[(rough >= s) & (rough < s + 24)] for s in starts]
    windows = [w for w in windows if len(w) >= 16] or [rough]
    best = max(windows, key=lambda w: _strength(every, w) / (1 + 20 * np.std(np.diff(w))))
    period, offset = _anchor(every, kick, best)
    anchor = offset + round((best[len(best) // 2] - offset) / period) * period
    beats = _track(every, period, anchor, duration)
    # One window can mislead, so let the kicks of the whole song confirm it.
    step = float(np.median(np.diff(beats)))
    if _strength(kick, beats + step / 2) > 1.15 * _strength(kick, beats):
        beats = beats + step / 2 if beats[0] < step / 2 else beats - step / 2
        beats = beats[(beats >= 0) & (beats < duration)]
    return beats, bar_phase(audio, low, mid, beats)


def camelot(tonic: str, scale: str) -> str:
    """Wheel position for any spelling. Up a fifth is one step, C major is 8B."""
    pitch = "C D EF G A B".index(tonic[0]) + {"#": 1, "b": -1}.get(tonic[1:], 0)
    major = pitch if scale == "major" else pitch + 3
    return f"{(major * 7 + 7) % 12 + 1}{'B' if scale == 'major' else 'A'}"


def analyse(path: str) -> dict:
    import essentia

    essentia.log.infoActive = essentia.log.warningActive = False
    import essentia.standard as es

    audio = es.MonoLoader(filename=path, sampleRate=SR)()
    duration = len(audio) / SR
    if duration < 10:
        raise AnalysisError("This file is shorter than 10 seconds.")
    if float(np.sqrt(np.mean(audio**2))) < 0.002:
        raise AnalysisError("This file is almost silent.")
    rough = es.RhythmExtractor2013(method="multifeature")(audio)[1]
    if len(rough) < 16:
        raise AnalysisError("No steady beat was found in this song.")
    beats, phase = beat_grid(audio, rough)
    downbeats = beats[phase::4]
    tonic, scale, strength = es.KeyExtractor()(audio)
    return {
        "durationSec": round(duration, 3),
        "bpm": round(60 / float(np.median(np.diff(beats))), 2),
        "key": {"tonic": tonic, "scale": scale, "camelot": camelot(tonic, scale)},
        "keyStrength": round(float(strength), 2),
        "beats": np.round(beats, 4).tolist(),
        "downbeats": np.round(downbeats, 4).tolist(),
        "sections": sections(audio, downbeats, duration),
    }
