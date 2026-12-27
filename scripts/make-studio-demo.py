"""Synthesise the two demo songs, already in layers. Needs numpy and soundfile.

    backend/.venv312/bin/python scripts/make-studio-demo.py

Everything is computed here, so there is no recording and no third-party sample.
"""

import json
from pathlib import Path

import numpy as np
import soundfile as sf

SR = 44100
OUT = Path(__file__).resolve().parents[1] / "public" / "studio-demo"
NOTES = {n: i for i, n in enumerate("C C# D D# E F F# G G# A A# B".split())}
SONGS = [
    {"id": "demo-sunrise", "title": "Sunrise (demo)", "bpm": 120.0, "key": ("A", "minor", "8A"),
     "roots": ["A", "F", "C", "G"], "minor": [1, 0, 0, 0], "tune": [0, 7, 12, 10, 7, 3, 5, 7], "swing": 0.0},
    {"id": "demo-midnight", "title": "Midnight (demo)", "bpm": 126.0, "key": ("E", "minor", "9A"),
     "roots": ["E", "C", "G", "D"], "minor": [1, 0, 0, 0], "tune": [12, 10, 7, 5, 3, 5, 7, 3], "swing": 0.08},
]
BARS = 16


def hz(midi: float) -> float:
    return 440 * 2 ** ((midi - 69) / 12)


def tone(freq: float, seconds: float, harmonics: int, decay: float, vibrato: float = 0) -> np.ndarray:
    t = np.arange(int(seconds * SR)) / SR
    phase = 2 * np.pi * freq * t + vibrato * np.sin(2 * np.pi * 5 * t)
    wave = sum(np.sin(h * phase) / h**1.6 for h in range(1, harmonics + 1))
    edge = np.minimum(1, np.minimum(t / 0.008, (seconds - t) / 0.03))
    return wave * np.exp(-t * decay) * np.clip(edge, 0, 1)


def make(song: dict) -> dict:
    beat = 60 / song["bpm"]
    total = int(BARS * 4 * beat * SR)
    layers = {n: np.zeros(total) for n in ("vocals", "melody", "bass", "drums")}
    rng = np.random.default_rng(7)

    def add(layer: str, at_beat: float, sound: np.ndarray, gain: float) -> None:
        i = int(round(at_beat * beat * SR))
        sound = sound[: total - i]
        layers[layer][i : i + len(sound)] += gain * sound

    t = np.arange(int(0.25 * SR)) / SR
    kick = np.sin(2 * np.pi * (48 * t + 6 * (1 - np.exp(-t * 40)))) * np.exp(-t * 16)
    noise = rng.normal(size=len(t))
    snare = (0.5 * np.diff(noise, prepend=0) + 0.6 * np.sin(2 * np.pi * 190 * t)) * np.exp(-t * 28)
    hat = np.diff(noise, n=2, prepend=[0, 0]) * np.exp(-t * 90)

    for bar in range(BARS):
        full = 4 <= bar < 14
        root = 36 + NOTES[song["roots"][bar % 4]]
        third = 3 if song["minor"][bar % 4] else 4
        for b in range(4):
            at = bar * 4 + b
            if bar >= 2:
                add("drums", at, kick, 0.55)
            if full and b % 2:
                add("drums", at, snare, 0.22)
            if bar >= 2:
                add("drums", at + 0.5 + song["swing"], hat, 0.05)
            if full:
                add("bass", at + (0.5 if song["swing"] == 0 else 0), tone(hz(root + 12), beat * 0.45, 5, 3), 0.2)
        for step in (0, 7, 12, 12 + third):
            add("melody", bar * 4, tone(hz(root + 24 + step), beat * 4, 4, 0.5), 0.045 if full else 0.06)
        if 4 <= bar < 14 and bar % 4 != 3:
            for n in range(4):
                note = 60 + NOTES[song["key"][0]] - 12 + song["tune"][(bar * 4 + n) % 8]
                add("vocals", bar * 4 + n, tone(hz(note), beat * 0.9, 7, 0.8, vibrato=0.35), 0.11)

    for name, data in layers.items():
        sf.write(OUT / f"{song['id']}-{name}.flac", np.clip(data, -1, 1), SR, subtype="PCM_16")
    beats = [round(i * beat, 5) for i in range(BARS * 4)]
    edge = lambda bar: round(bar * 4 * beat, 5)  # noqa: E731
    cuts = [("intro", 0, 4), ("verse", 4, 8), ("chorus", 8, 14), ("outro", 14, 16)]
    return {
        "id": song["id"], "contentHash": song["id"], "title": song["title"], "durationSec": round(total / SR, 5),
        "bpm": song["bpm"], "key": dict(zip(("tonic", "scale", "camelot"), song["key"])),
        "beats": beats, "downbeats": beats[::4], "layers": list(layers),
        "sections": [{"label": n, "startSec": edge(a), "endSec": edge(b)} for n, a, b in cuts],
    }


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "songs.json").write_text(json.dumps([make(s) for s in SONGS]) + "\n")
    (OUT / "LICENSE.txt").write_text(
        "The audio in this folder was synthesised by scripts/make-studio-demo.py.\n"
        "It contains no recordings and no third-party samples.\n"
        "It is dedicated to the public domain under CC0 1.0:\n"
        "https://creativecommons.org/publicdomain/zero/1.0/\n"
    )
