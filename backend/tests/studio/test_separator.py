import subprocess
from pathlib import Path

import pytest

from app.studio import separator as sep
from app.studio.separators import DemucsMlx, DemucsTorch


class Fake:
    name = "fake"
    layers = ("vocals", "drums")

    def __init__(self, writes=("vocals", "drums"), installed=True):
        self.writes, self.installed = writes, installed

    def available(self):
        return self.installed

    def separate(self, src: Path, out_dir: Path):
        for layer in self.writes:
            (out_dir / f"{layer}.flac").write_bytes(b"x")
        return {n: out_dir / f"{n}.flac" for n in self.layers}


@pytest.fixture
def registry(monkeypatch):
    monkeypatch.setattr(sep, "_registry", {})
    monkeypatch.delenv("STUDIO_SEPARATOR", raising=False)


def test_default_is_the_first_installed(registry):
    sep.register("missing", lambda: Fake(installed=False))
    sep.register("fake", Fake)
    assert sep.default().name == "fake"


def test_setting_overrides_the_default(registry, monkeypatch):
    sep.register("a", Fake)
    other = Fake()
    sep.register("b", lambda: other)
    monkeypatch.setenv("STUDIO_SEPARATOR", "b")
    assert sep.default() is other


def test_clear_errors(registry):
    with pytest.raises(sep.SeparationError, match="No separation model"):
        sep.default()
    with pytest.raises(sep.SeparationError, match="Unknown separator"):
        sep.get("nope")
    sep.register("a", Fake)
    with pytest.raises(ValueError):
        sep.register("a", Fake)


def test_run_rejects_a_missing_layer(tmp_path):
    assert set(sep.run(Fake(), tmp_path, tmp_path)) == {"vocals", "drums"}
    empty = tmp_path / "empty"
    empty.mkdir()
    with pytest.raises(sep.SeparationError, match="did not produce: drums"):
        sep.run(Fake(writes=("vocals",)), tmp_path, empty)


@pytest.mark.parametrize("adapter", [DemucsMlx, DemucsTorch])
def test_demucs_runs_in_its_own_process(adapter, monkeypatch, tmp_path):
    seen = {}
    monkeypatch.setattr(subprocess, "run", lambda command, **_: seen.update(command=command))
    stems = adapter().separate(Path("song; rm x.mp3"), tmp_path)
    assert seen["command"][2] == adapter.backend
    assert seen["command"][4] == "song; rm x.mp3"
    assert set(stems) == {"vocals", "melody", "bass", "drums"}


def test_demucs_reports_the_last_error_line(monkeypatch, tmp_path):
    tries = []

    def fail(command, **_):
        tries.append(1)
        raise subprocess.CalledProcessError(1, command, stderr="trace\nout of memory\n")

    monkeypatch.setattr(subprocess, "run", fail)
    with pytest.raises(sep.SeparationError, match="Splitting failed: out of memory"):
        DemucsTorch().separate(Path("a.mp3"), tmp_path)
    assert len(tries) == 2


def test_demucs_survives_one_gpu_timeout(monkeypatch, tmp_path):
    tries = []

    def flaky(command, **_):
        tries.append(1)
        if len(tries) == 1:
            raise subprocess.CalledProcessError(1, command, stderr="GPU Timeout")

    monkeypatch.setattr(subprocess, "run", flaky)
    assert "vocals" in DemucsMlx().separate(Path("a.mp3"), tmp_path)
