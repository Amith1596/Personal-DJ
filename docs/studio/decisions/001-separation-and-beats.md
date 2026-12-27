# 001: Separation model and beat tracking

Date: 2026-12-27
Status: proposed. Listening scores and the hand check of beat 1 are open.

## Question

Which model splits songs by default, and is the current beat tracker good
enough to snap clips to?

## Options considered

| Option | Result |
|---|---|
| `htdemucs_ft` on PyTorch, GPU | Works. 447 s per 4 minutes, from a 40 s excerpt |
| `htdemucs_ft` on MLX | Works. 122 to 182 s per 4 minutes, whole songs |
| `htdemucs` on MLX | Not run, needs a 168 MB download. One network instead of four, so 30 to 46 s is expected |
| RoFormer vocals, SCNet, DrumSep | Not run. Weights need a download and a licence check |
| beat_this | Not run, needs a 78 MB download. Code and weights are MIT |

## Evidence

MacBook with Apple M1, 8 GB, 2026-12-27, other apps open and swap in use.
Model `htdemucs_ft`, adapter `demucs-mlx`, through the real cache.

| Song | Length | Split in | Per 4 minutes | Stems on disk |
|---|---|---|---|---|
| Song 1 | 285 s | 217 s | 182 s | 83 MB |
| Song 2 | 187 s | 105 s | 135 s | 52 MB |
| Song 3 | 196 s | 100 s | 122 s | 49 MB |
| Song 4 | 200 s | 108 s | 129 s | 50 MB |
| Song 5 | 235 s | 174 s | 178 s | 57 MB |

- MLX and PyTorch stems agree: correlation 0.995 vocals, 0.998 drums, 0.995
  bass, 0.975 melody.
- A whole song in one go made the GPU driver time out, twice. Songs are now
  split 30 seconds at a time with a 2 second crossfade and a retry per piece.
- Peak GPU memory 3.9 GB.

Beats, with the new grid in `backend/app/studio/analysis.py`:

- Tempo on all five songs (93 to 125 BPM) is the strongest tempo in a
  full scan of the split drums.
- On four songs the kicks peak on the beats. On song 4 the kicks sit between
  the beats, so its grid may be half a beat out.
- Analysis takes 3 to 5 s per song. The old tracker always called the first
  beat it heard beat 1.
- Beat 1 has not been checked by ear on any song.

## Decision

- Default: `htdemucs_ft` on MLX, PyTorch as the fallback. It misses the 60 s
  target by two to three times.
- Keep Essentia for rough beats, refined by our own grid. The page has buttons
  to shift a song by half a beat or move beat 1.
- Drums ship as one layer until a drum model with a clear licence is tested.

## What would reopen this

- `htdemucs` scoring within one point of `htdemucs_ft`. It should meet 60 s.
- Any layer with a median listening score below 3 of 5.
- beat_this finding beat 1 on a song where this grid does not.
