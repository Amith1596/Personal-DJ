"""Time separators on real songs and leave the stems for listening.

    python tests/perf/time_separators.py demucs-mlx "a.mp3" "b.mp3"

Writes into the normal song cache (git-ignored) and appends to
.cache/timings.jsonl. Run it with nothing else heavy open.
"""

import json
import resource
import shutil
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import soundfile as sf  # noqa: E402

from app.studio import separator as sep  # noqa: E402
from app.studio import separators  # noqa: E402,F401
from app.studio.cache import SongCache  # noqa: E402


def main(name: str, songs: list[str]) -> None:
    cache, model = SongCache(), sep.get(name)
    for song in songs:
        with tempfile.TemporaryDirectory() as work:
            copy = Path(work) / "song"
            shutil.copy(song, copy)
            digest = cache.add_source(copy, Path(song).suffix)
        if cache.stems(digest, name):
            print(f"{Path(song).name}: already split", flush=True)
            continue
        start = time.time()
        try:
            stems = cache.make_stems(digest, name, lambda out: sep.run(model, cache.source(digest), out))
        except sep.SeparationError as error:
            print(f"{Path(song).name}: FAILED {error}", flush=True)
            continue
        took, length = time.time() - start, sf.info(stems["vocals"]).duration
        row = {
            "song": Path(song).stem, "hash": digest, "separator": name, "model": getattr(model, "model", None),
            "seconds": round(took, 1), "songSeconds": round(length, 1), "per4min": round(took / length * 240, 1),
            "peakProcessGb": round(resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss / 1e9, 1),
            "stemMb": round(sum(p.stat().st_size for p in stems.values()) / 1e6),
        }
        with (cache.root / "timings.jsonl").open("a") as log:
            log.write(json.dumps(row) + "\n")
        print(json.dumps(row), flush=True)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
