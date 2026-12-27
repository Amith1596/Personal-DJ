"""Runs in its own process: demucs_worker.py <mlx|torch> <model> <src> <out_dir>."""

import subprocess
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf

RATE = 44100
PIECE_SECONDS = 28
LAP_SECONDS = 2


def decode(src: str) -> np.ndarray:
    """Any format ffmpeg reads, as float32 [2, samples] at 44.1 kHz."""
    command = ["ffmpeg", "-nostdin", "-loglevel", "error", "-i", src]
    command += ["-vn", "-ac", "2", "-ar", str(RATE), "-f", "f32le", "-"]
    raw = subprocess.run(command, check=True, stdout=subprocess.PIPE).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).T.copy()


def in_pieces(audio: np.ndarray, separate) -> dict[str, np.ndarray]:
    """Separate about 30 seconds at a time and crossfade the joins.

    A whole song in one go made the GPU driver time out on an 8 GB M1.
    """
    total, step, lap = audio.shape[1], PIECE_SECONDS * RATE, LAP_SECONDS * RATE
    out: dict[str, np.ndarray] = {}
    ramp = np.linspace(0, 1, lap, dtype=np.float32)
    for start in range(0, max(total - lap, 1), step):
        piece = audio[:, start : start + step + lap]
        for name, stem in _with_retry(separate, piece).items():
            whole = out.setdefault(name, np.zeros_like(audio))
            stem = stem[:, : piece.shape[1]].copy()
            if start > 0:
                stem[:, :lap] *= ramp
            if start + step + lap < total:
                stem[:, -lap:] *= 1 - ramp
            whole[:, start : start + stem.shape[1]] += stem
    return out


def _with_retry(separate, piece: np.ndarray) -> dict[str, np.ndarray]:
    for wait in (2, 10, None):
        try:
            return separate(piece)
        except RuntimeError:
            if wait is None:
                raise
            time.sleep(wait)
    raise AssertionError("unreachable")


def with_mlx(model: str, audio: np.ndarray) -> dict[str, np.ndarray]:
    import mlx.core as mx
    from demucs_mlx.api import Separator

    separator = Separator(model=model)

    def separate(piece: np.ndarray) -> dict[str, np.ndarray]:
        try:
            _, stems = separator.separate_tensor(mx.array(piece))
            return {name: np.array(stem).reshape(2, -1) for name, stem in stems.items()}
        finally:
            mx.clear_cache()

    return in_pieces(audio, separate)


def with_torch(model: str, audio: np.ndarray) -> dict[str, np.ndarray]:
    import torch
    from demucs.apply import apply_model
    from demucs.pretrained import get_model

    device = "mps" if torch.backends.mps.is_available() else "cuda" if torch.cuda.is_available() else "cpu"
    net = get_model(model)
    mix = torch.from_numpy(audio)
    mean, std = mix.mean(), mix.mean(0).std() + 1e-8
    with torch.no_grad():
        out = apply_model(net, ((mix - mean) / std)[None], device=device, shifts=0, overlap=0.1)[0]
    return {name: (stem * std + mean).cpu().numpy() for name, stem in zip(net.sources, out)}


def main(backend: str, model: str, src: str, out_dir: str) -> None:
    stems = {"mlx": with_mlx, "torch": with_torch}[backend](model, decode(src))
    for name, stem in stems.items():
        layer = "melody" if name == "other" else name
        sf.write(Path(out_dir) / f"{layer}.flac", np.clip(stem.T, -1, 1), RATE, subtype="PCM_16")


if __name__ == "__main__":
    main(*sys.argv[1:])
