"""Content-addressed store, so a song is analysed and separated only once.

    <root>/<sha256>/source<ext>
    <root>/<sha256>/analysis.json
    <root>/<sha256>/stems/<separator>/<layer>.flac
"""

import hashlib
import json
import os
import re
import shutil
import tempfile
from collections.abc import Callable
from pathlib import Path
from typing import Any

DEFAULT_ROOT = Path(__file__).resolve().parents[2] / ".cache"
_HASH = re.compile(r"[0-9a-f]{64}")
_NAME = re.compile(r"[a-z0-9][a-z0-9_-]*")


def content_hash(path: Path) -> str:
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


class SongCache:
    def __init__(self, root: Path = DEFAULT_ROOT):
        self.root = root

    def _dir(self, song: str) -> Path:
        if not _HASH.fullmatch(song):
            raise ValueError("Not a content hash")
        return self.root / song

    def _stem_dir(self, song: str, separator: str) -> Path:
        if not _NAME.fullmatch(separator):
            raise ValueError("Not a separator name")
        return self._dir(song) / "stems" / separator

    def add_source(self, path: Path, suffix: str) -> str:
        """Move an uploaded file into the cache and return its hash."""
        song = content_hash(path)
        folder = self._dir(song)
        folder.mkdir(parents=True, exist_ok=True)
        if self.source(song):
            path.unlink()
        else:
            safe = suffix.lower() if re.fullmatch(r"\.[A-Za-z0-9]{1,5}", suffix) else ".audio"
            shutil.move(path, folder / f"source{safe}")
        return song

    def source(self, song: str) -> Path | None:
        return next(iter(sorted(self._dir(song).glob("source.*"))), None)

    def read_json(self, song: str, name: str) -> Any | None:
        try:
            return json.loads((self._dir(song) / f"{name}.json").read_text())
        except (FileNotFoundError, json.JSONDecodeError):
            return None

    def write_json(self, song: str, name: str, value: Any) -> None:
        folder = self._dir(song)
        folder.mkdir(parents=True, exist_ok=True)
        handle, temporary = tempfile.mkstemp(dir=folder, suffix=".part")
        with os.fdopen(handle, "w") as out:
            json.dump(value, out)
        os.replace(temporary, folder / f"{name}.json")

    def stems(self, song: str, separator: str) -> dict[str, Path] | None:
        folder = self._stem_dir(song, separator)
        return {p.stem: p for p in sorted(folder.glob("*.flac"))} or None

    def make_stems(
        self, song: str, separator: str, build: Callable[[Path], dict[str, Path]]
    ) -> dict[str, Path]:
        """Return cached stems, or build them. A failed build leaves nothing."""
        cached = self.stems(song, separator)
        if cached:
            return cached
        final = self._stem_dir(song, separator)
        final.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=final.parent, prefix=".building-") as work:
            built = build(Path(work))
            ready = Path(work) / "ready"
            ready.mkdir()
            for layer, path in built.items():
                path.rename(ready / f"{layer}.flac")
            ready.rename(final)
        return self.stems(song, separator) or {}
