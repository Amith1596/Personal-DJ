# 002: Stretching moves to M3, golden renders are stored as measurements

Date: 2026-12-27
Status: proposed

## Question

M3 asks for tempo match and key shift on drop, but the plan schedules the
stretcher for M4. How should golden renders be stored?

## Evidence

Signalsmith Stretch 1.3.2 (MIT), Chrome, Apple M1, a song splitting in the
background. 30 seconds of clicks:

| Speed | Pitch | Time | Error of each click |
|---|---|---|---|
| 1.05 | 0 | 1.0 s | 0.2 to 2.7 ms |
| 0.95 | +2 | 1.7 s | -0.7 to 2.8 ms |
| 1.18 | 0 | 1.0 s | -0.1 to 2.8 ms |

Without a run-up of 0.3 s the first click is up to 7 ms off. In the browser
test, 24 kicks stretched from 126 to 120 BPM land within 2 ms of the beat.

A re-bake of a 30 second clip takes about 1 s here, against the 300 ms
hypothesis in `DESIGN.md`. M4 measures it on an idle machine.

## Decision

- Baking ships with M3. M4 keeps the handle, the tempo line and the limits.
- It runs on an `OfflineAudioContext`, which is already off the main thread,
  because the library is an audio worklet and does not run in a Web Worker.
- The golden file stores length and loudness per half second, not audio. The
  test applies the same limits: 0.1 dB, 1 ms, peak at or below -1 dBFS.

## What would reopen this

Audible artefacts in the owner's listening test, or a bake over 3 s.
