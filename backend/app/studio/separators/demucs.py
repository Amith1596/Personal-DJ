"""Demucs, on MLX (Apple Silicon) or PyTorch.

Each run is a separate process. A model holds gigabytes, and on an 8 GB
machine that memory has to go back to the browser as soon as it finishes.
"""

import importlib.util
import os
import platform
import subprocess
import sys
from pathlib import Path

from ..cache import DEFAULT_ROOT
from ..separator import SeparationError

WORKER = Path(__file__).with_name("demucs_worker.py")
TIMEOUT_SECONDS = 30 * 60
# The GPU driver can time out when the machine is short on memory. Seen on
# 2026-12-27 on an 8 GB M1. A second run normally succeeds.
ATTEMPTS = 2


class _Demucs:
    name = ""
    backend = ""
    package = ""
    layers = ("vocals", "melody", "bass", "drums")

    def __init__(self) -> None:
        self.model = os.environ.get("STUDIO_DEMUCS_MODEL", "htdemucs_ft")

    def available(self) -> bool:
        return importlib.util.find_spec(self.package) is not None

    def separate(self, src: Path, out_dir: Path) -> dict[str, Path]:
        command = [sys.executable, str(WORKER), self.backend, self.model, str(src), str(out_dir)]
        env = {"DEMUCS_MLX_CACHE_DIR": str(DEFAULT_ROOT / "models"), **os.environ}
        for attempt in range(ATTEMPTS):
            try:
                subprocess.run(
                    command, check=True, capture_output=True, text=True, timeout=TIMEOUT_SECONDS, env=env
                )
                break
            except subprocess.TimeoutExpired:
                raise SeparationError("Splitting this song took too long and was stopped.") from None
            except subprocess.CalledProcessError as error:
                if attempt + 1 < ATTEMPTS:
                    continue
                last = (error.stderr or "").strip().splitlines()[-1:] or ["no details"]
                raise SeparationError(f"Splitting failed: {last[0]}") from error
        return {layer: out_dir / f"{layer}.flac" for layer in self.layers}


class DemucsMlx(_Demucs):
    name = "demucs-mlx"
    backend = "mlx"
    package = "demucs_mlx"

    def available(self) -> bool:
        return platform.machine() == "arm64" and sys.platform == "darwin" and super().available()


class DemucsTorch(_Demucs):
    name = "demucs-torch"
    backend = "torch"
    package = "demucs"
