import time

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.studio import routes, separator
from app.studio.analysis import AnalysisError
from app.studio.cache import SongCache

RESULT = {"durationSec": 10.0, "bpm": 120.0, "beats": [0.0, 0.5], "downbeats": [0.0], "sections": []}


class Fake:
    name = "fake"
    layers = ("vocals", "drums")
    fail = False

    def available(self):
        return True

    def separate(self, src, out_dir):
        if self.fail:
            raise separator.SeparationError("Splitting failed: test")
        for layer in self.layers:
            (out_dir / f"{layer}.flac").write_bytes(layer.encode())
        return {n: out_dir / f"{n}.flac" for n in self.layers}


@pytest.fixture
def client(monkeypatch, tmp_path):
    model, calls = Fake(), []
    monkeypatch.setattr(routes, "cache", SongCache(tmp_path))
    monkeypatch.setattr(routes, "jobs", {})
    monkeypatch.setattr(separator, "default", lambda: model)
    monkeypatch.setattr(routes.analysis, "analyse", lambda path: calls.append(path) or RESULT)
    client = TestClient(app)
    client.model, client.calls = model, calls
    return client


def add(client, name="My_Song.mp3", data=b"audio"):
    return client.post("/api/studio/analyze", files={"file": (name, data)})


def finish(client, song):
    for _ in range(200):
        status = client.get(f"/api/studio/separate/{song}").json()
        if status["state"] in ("ready", "failed"):
            return status
        time.sleep(0.01)
    raise AssertionError(status)


def test_analyse_split_and_fetch(client):
    body = add(client).json()
    assert body["title"] == "My Song" and body["bpm"] == 120
    song = body["contentHash"]
    assert client.get(f"/api/studio/separate/{song}").json() == {"state": "none"}
    assert client.get(f"/api/studio/stems/{song}/vocals").status_code == 404
    client.post(f"/api/studio/separate/{song}")
    assert finish(client, song) == {"state": "ready", "layers": ["vocals", "drums"]}
    assert client.get(f"/api/studio/stems/{song}/vocals").content == b"vocals"
    assert client.get(f"/api/studio/stems/{song}/kick").status_code == 404


def test_the_same_song_is_analysed_once(client):
    assert add(client).json()["contentHash"] == add(client, "again.wav").json()["contentHash"]
    assert len(client.calls) == 1


def test_a_failed_split_reports_why_and_can_be_retried(client):
    song = add(client).json()["contentHash"]
    client.model.fail = True
    client.post(f"/api/studio/separate/{song}")
    assert finish(client, song) == {"state": "failed", "error": "Splitting failed: test"}
    client.model.fail = False
    client.post(f"/api/studio/separate/{song}")
    assert finish(client, song)["state"] == "ready"


def test_bad_songs_get_a_plain_message(client, monkeypatch):
    def silent(path):
        raise AnalysisError("This file is almost silent.")

    def broken(path):
        raise RuntimeError("internal detail")

    monkeypatch.setattr(routes.analysis, "analyse", silent)
    assert add(client).json()["detail"] == "This file is almost silent."
    monkeypatch.setattr(routes.analysis, "analyse", broken)
    reply = add(client)
    assert reply.status_code == 422 and "internal" not in reply.text


@pytest.mark.parametrize("song", ["0" * 64, "..%2F..%2Fetc", "nope"])
def test_unknown_songs_are_404(client, song):
    assert client.get(f"/api/studio/separate/{song}").status_code == 404
    assert client.get(f"/api/studio/stems/{song}/vocals").status_code == 404


def test_other_websites_are_refused(client):
    assert client.get("/api/studio/health", headers={"origin": "https://evil.example"}).status_code == 403
    assert client.get("/api/studio/health", headers={"host": "evil.example"}).status_code == 403
    ok = client.get("/api/studio/health", headers={"origin": "http://localhost:3000"})
    assert ok.json() == {"ok": True, "separator": "fake"}


def test_no_model_installed(client, monkeypatch):
    def none():
        raise separator.SeparationError("No separation model is installed.")

    song = add(client).json()["contentHash"]
    monkeypatch.setattr(separator, "default", none)
    assert client.get("/api/studio/health").json()["separator"] is None
    assert client.post(f"/api/studio/separate/{song}").status_code == 503
