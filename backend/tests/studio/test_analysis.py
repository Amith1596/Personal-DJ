import numpy as np
import pytest

from app.studio import analysis
from app.studio.analysis import SR, beat_grid, sections


def song(bpm: float, seconds: float, first: float, drift: float = 0.0) -> tuple[np.ndarray, np.ndarray]:
    """Kick on every beat, snare on 2 and 4, chords that change on beat 1."""
    rng = np.random.default_rng(1)
    out = np.zeros(int(seconds * SR))
    beats, time, period = [], first, 60 / bpm
    while time < seconds - 0.3:
        beats.append(time)
        time += period * (1 + drift * time / seconds)

    def add(at: float, sound: np.ndarray) -> None:
        i = int(at * SR)
        out[i : i + len(sound)] += sound[: len(out) - i]

    t = np.arange(int(0.2 * SR)) / SR
    kick = np.sin(2 * np.pi * 55 * t) * np.exp(-t * 25)
    snare = rng.normal(size=len(t)) * np.exp(-t * 35) * 0.4
    roots = [220, 262, 294, 196]
    for i, at in enumerate(beats):
        add(at, kick * (1.2 if i % 4 == 0 else 1))
        if i % 2:
            add(at, snare)
        n = np.arange(int(period * SR)) / SR
        root = roots[(i // 4) % 4]
        add(at, 0.15 * (np.sin(2 * np.pi * root * n) + np.sin(2 * np.pi * root * 1.5 * n)))
    return out.astype(np.float32), np.array(beats)


def rough_from(beats: np.ndarray, offset: float) -> np.ndarray:
    return beats + offset + np.random.default_rng(2).normal(0, 0.012, len(beats))


@pytest.mark.parametrize("bpm,first,offset", [(128, 0.31, 0.02), (100, 1.2, -0.02), (174, 0.05, 0.0)])
def test_grid_lands_on_the_real_beats(bpm, first, offset):
    audio, truth = song(bpm, 60, first)
    beats, phase = beat_grid(audio, rough_from(truth, offset))
    nearest = np.array([np.abs(beats - t).min() for t in truth])
    assert np.percentile(nearest, 95) < 0.010
    assert np.abs(beats[phase::4] - truth[0]).min() < 0.02


def test_off_beat_lock_is_corrected():
    audio, truth = song(124, 60, 0.4)
    beats, _ = beat_grid(audio, rough_from(truth, 60 / 124 / 2))
    assert np.median([np.abs(beats - t).min() for t in truth]) < 0.010


def test_the_whole_song_outvotes_a_misleading_window(monkeypatch):
    audio, truth = song(120, 60, 0.4)
    real = analysis._anchor
    monkeypatch.setattr(analysis, "_anchor", lambda *a: (real(*a)[0], real(*a)[1] + 0.25))
    beats, _ = beat_grid(audio, rough_from(truth, 0))
    assert np.median([np.abs(beats - t).min() for t in truth]) < 0.010


def test_a_song_that_drifts_is_followed():
    audio, truth = song(110, 90, 0.2, drift=0.01)
    beats, _ = beat_grid(audio, rough_from(truth, 0))
    assert np.percentile([np.abs(beats - t).min() for t in truth], 95) < 0.025


def test_sections_cover_the_song_and_sit_on_bars():
    audio, truth = song(120, 96, 0.0)
    quiet = int(32 * SR)
    audio[:quiet] *= 0.1
    found = sections(audio, truth[::4], 96.0)
    assert found[0]["startSec"] == 0 and found[-1]["endSec"] == 96
    assert all(a["endSec"] == b["startSec"] for a, b in zip(found, found[1:]))
    assert any(abs(s["startSec"] - 32) < 0.05 for s in found)
    assert found[0]["label"] == "intro"


def test_camelot_knows_every_spelling():
    from app.services.mix_planner import CAMELOT_MAP

    for (tonic, scale), code in CAMELOT_MAP.items():
        assert analysis.camelot(tonic, scale) == code
    assert analysis.camelot("C#", "minor") == analysis.camelot("Db", "minor") == "12A"
    assert analysis.camelot("Cb", "major") == "1B"
