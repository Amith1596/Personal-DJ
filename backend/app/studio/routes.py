"""Studio routes. Audio arrives from this machine and stays on it."""

import re
import shutil
import tempfile
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse

from . import analysis, separator
from . import separators as _adapters  # noqa: F401  registers the models
from .cache import SongCache

MAX_BYTES = 200 * 1024 * 1024
LOCAL = {"localhost", "127.0.0.1", "::1", "testserver"}

cache = SongCache()
# One at a time. Two models at once would exhaust an 8 GB machine.
worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="separate")
jobs: dict[str, dict] = {}
lock = threading.Lock()


def local_only(request: Request) -> None:
    """Stop other websites from driving the engine through the browser."""
    origin = request.headers.get("origin")
    host = urlsplit(f"//{request.headers.get('host', '')}").hostname
    if host not in LOCAL or (origin and urlsplit(origin).hostname not in LOCAL):
        raise HTTPException(403, "The engine only answers pages served from this computer.")


router = APIRouter(prefix="/api/studio", dependencies=[Depends(local_only)])


def _song(song: str) -> Path:
    try:
        source = cache.source(song)
    except ValueError:
        source = None
    if source is None:
        raise HTTPException(404, "This song is not in the engine's cache. Add it again.")
    return source


def _separator() -> separator.Separator:
    try:
        return separator.default()
    except separator.SeparationError as error:
        raise HTTPException(503, str(error)) from error


def _status(song: str, model: separator.Separator) -> dict:
    stems = cache.stems(song, model.name)
    if stems:
        return {"state": "ready", "layers": [n for n in separator.LAYERS if n in stems]}
    with lock:
        return dict(jobs.get(song, {"state": "none"}))


@router.get("/health")
def health() -> dict:
    try:
        return {"ok": True, "separator": separator.default().name}
    except separator.SeparationError as error:
        return {"ok": True, "separator": None, "problem": str(error)}


@router.post("/analyze")
def analyze(file: UploadFile = File(...)) -> dict:
    """Store the song and return its analysis. Cached after the first time."""
    name = Path(file.filename or "song")
    if file.size and file.size > MAX_BYTES:
        raise HTTPException(413, "This file is larger than 200 MB.")
    with tempfile.NamedTemporaryFile(delete=False) as upload:
        shutil.copyfileobj(file.file, upload)
    path = Path(upload.name)
    try:
        song = cache.add_source(path, name.suffix)
    finally:
        path.unlink(missing_ok=True)
    result = cache.read_json(song, "analysis")
    if result is None:
        try:
            result = analysis.analyse(str(cache.source(song)))
        except analysis.AnalysisError as error:
            raise HTTPException(422, str(error)) from error
        except Exception as error:
            raise HTTPException(422, "This file could not be read as audio.") from error
        cache.write_json(song, "analysis", result)
    title = re.sub(r"[_\s]+", " ", name.stem).strip() or "Untitled"
    return {"contentHash": song, "title": title, **result}


@router.post("/separate/{song}")
def separate(song: str) -> dict:
    """Start splitting a song, unless it is done or already waiting."""
    source, model = _song(song), _separator()
    status = _status(song, model)
    if status["state"] in ("ready", "queued", "splitting"):
        return status
    with lock:
        if jobs.get(song, {}).get("state") not in ("queued", "splitting"):
            jobs[song] = {"state": "queued"}
            worker.submit(_run, song, source, model)
        return dict(jobs[song])


def _run(song: str, source: Path, model: separator.Separator) -> None:
    def note(**status: str) -> None:
        with lock:
            jobs[song] = status

    note(state="splitting")
    try:
        cache.make_stems(song, model.name, lambda out: separator.run(model, source, out))
        note(state="done")
    except separator.SeparationError as error:
        note(state="failed", error=str(error))
    except Exception:
        note(state="failed", error="Splitting this song failed. Try again.")


@router.get("/separate/{song}")
def separation_status(song: str) -> dict:
    _song(song)
    return _status(song, _separator())


@router.get("/stems/{song}/{layer}")
def stem(song: str, layer: str) -> FileResponse:
    _song(song)
    path = (cache.stems(song, _separator().name) or {}).get(layer)
    if path is None:
        raise HTTPException(404, "This layer does not exist yet.")
    return FileResponse(path, media_type="audio/flac", headers={"Cache-Control": "private, max-age=31536000"})
