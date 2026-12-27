"""The swappable separator. Model names live in separators/, never here."""

import os
from collections.abc import Callable
from pathlib import Path
from typing import Protocol

LAYERS = ("vocals", "melody", "bass", "drums", "kick", "snare", "hats")


class SeparationError(RuntimeError):
    """Separation failed. The message is safe to show in the browser."""


class Separator(Protocol):
    name: str
    layers: tuple[str, ...]

    def available(self) -> bool: ...

    def separate(self, src: Path, out_dir: Path) -> dict[str, Path]: ...


_registry: dict[str, Callable[[], Separator]] = {}


def register(name: str, factory: Callable[[], Separator]) -> None:
    if name in _registry:
        raise ValueError(f"Separator {name!r} is already registered")
    _registry[name] = factory


def names() -> list[str]:
    return list(_registry)


def get(name: str) -> Separator:
    try:
        return _registry[name]()
    except KeyError:
        raise SeparationError(f"Unknown separator {name!r}. Known: {', '.join(_registry)}") from None


def default() -> Separator:
    """STUDIO_SEPARATOR if set, otherwise the first installed one registered."""
    chosen = os.environ.get("STUDIO_SEPARATOR", "").strip()
    if chosen:
        return get(chosen)
    for name in _registry:
        separator = get(name)
        if separator.available():
            return separator
    raise SeparationError("No separation model is installed. See backend/README.md.")


def run(separator: Separator, src: Path, out_dir: Path) -> dict[str, Path]:
    """Separate and check that every promised layer was really written."""
    stems = separator.separate(src, out_dir)
    missing = [n for n in separator.layers if n not in stems or not stems[n].is_file()]
    if missing:
        raise SeparationError(f"{separator.name} did not produce: {', '.join(missing)}")
    return {name: stems[name] for name in separator.layers}
