# Personal DJ engine

Runs on your own computer. It finds tempo, beats, key and sections, and
splits songs into vocals, melody, bass and drums. Songs never leave the
machine, and it only answers pages served from it.

## Set up

Needs Python 3.11 or later and `brew install ffmpeg rubberband`.

```bash
cd backend
python3.12 -m venv .venv312
.venv312/bin/pip install -r requirements.txt
.venv312/bin/pip install -r requirements-mlx.txt   # Apple Silicon only, faster
```

Then, from the repo root, `pnpm studio` starts the engine and the web app.

The first song downloads or converts the model weights once. Results are kept
in `backend/.cache/`, about 50 to 80 MB per song. Delete a folder there to
split that song again.

## Settings

| Variable | Meaning |
|---|---|
| `STUDIO_SEPARATOR` | `demucs-mlx` or `demucs-torch`. Default: the first installed |
| `STUDIO_DEMUCS_MODEL` | Default `htdemucs_ft` |

## Tests

```bash
pip install -r requirements-test.txt && python -m pytest tests -q
python tests/perf/time_separators.py demucs-mlx "song.mp3"   # real model, manual
```
