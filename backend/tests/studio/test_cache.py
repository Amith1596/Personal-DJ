import pytest

from app.studio.cache import SongCache, content_hash


def add(cache, tmp_path, data=b"song", suffix=".mp3"):
    path = tmp_path / "upload"
    path.write_bytes(data)
    return cache.add_source(path, suffix)


@pytest.fixture
def cache(tmp_path):
    return SongCache(tmp_path / "cache")


def build(folder):
    path = folder / "anything.flac"
    path.write_bytes(b"stem")
    return {"vocals": path}


def test_same_content_is_stored_once(cache, tmp_path):
    first = add(cache, tmp_path)
    assert add(cache, tmp_path, suffix=".wav") == first
    assert cache.source(first).name == "source.mp3"
    assert content_hash(cache.source(first)) == first
    assert add(cache, tmp_path, b"other") != first


def test_odd_suffix_cannot_escape(cache, tmp_path):
    song = add(cache, tmp_path, suffix="./../../x")
    assert cache.source(song).name == "source.audio"


def test_stems_are_built_once(cache, tmp_path):
    song, calls = add(cache, tmp_path), []

    def counted(folder):
        calls.append(1)
        return build(folder)

    assert cache.stems(song, "fake") is None
    for _ in range(2):
        assert cache.make_stems(song, "fake", counted)["vocals"].read_bytes() == b"stem"
    assert len(calls) == 1
    cache.make_stems(song, "other", counted)
    assert len(calls) == 2


def test_failed_build_leaves_nothing(cache, tmp_path):
    song = add(cache, tmp_path)

    def broken(folder):
        build(folder)
        raise RuntimeError("model crashed")

    with pytest.raises(RuntimeError):
        cache.make_stems(song, "fake", broken)
    assert cache.stems(song, "fake") is None
    assert cache.make_stems(song, "fake", build)


def test_json_round_trip_and_damage(cache, tmp_path):
    song = add(cache, tmp_path)
    assert cache.read_json(song, "analysis") is None
    cache.write_json(song, "analysis", {"bpm": 120})
    assert cache.read_json(song, "analysis") == {"bpm": 120}
    (cache.root / song / "analysis.json").write_text("{")
    assert cache.read_json(song, "analysis") is None


@pytest.mark.parametrize("bad", ["../etc", "", "A" * 64, "0" * 63])
def test_rejects_paths_that_are_not_hashes(cache, bad):
    with pytest.raises(ValueError):
        cache.source(bad)
    with pytest.raises(ValueError):
        cache.stems("0" * 64, "../x")
