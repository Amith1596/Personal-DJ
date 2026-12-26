# Personal DJ: Return Context

**Verdict as of 2026-12-26: REBUILD as Personal DJ Studio.**
~~Verdict: PARK (2026-07-08)~~ [superseded 2026-12-26]

Automatic two-song transitions, which v1 and v2 were built around, became a
standard feature of the major streaming apps in 2025 and 2026. The project
is redirected to a beginner's DJ studio. v1 stays live and untouched.

## Read in this order

1. `docs/studio/PRD.md`: what is being built and why.
2. `docs/studio/DESIGN.md`: how.
3. `docs/studio/WORK_PLAN.md`: what is next. The Status table is the
   current state.
4. `CONTRIBUTING.md`: git workflow and how to go back to an older version.

## State on 2026-12-26

- `main` is at `9ae5101` and is what Vercel serves. It includes the
  transition-point markers (PR #5, merged).
- Tag `v1.1.0` and branch `release/v1` mark that commit as the last v1.
- Live site https://personal-dj-nine.vercel.app returned HTTP 200.
- Type check passes. 118 backend tests pass. Local lint fails on a missing
  ESLint plugin, which is the first item of milestone M0.
- No Studio code exists yet.

## What carries over from v1 and v2

- `backend/app/services/audio_analyzer.py` and its tests become the engine's
  analyser.
- `src/lib/analysis/snapToBeat.ts` is the starting point for timeline snap.
- The `/manual` route's waveform and region code is reference material for
  the timeline.
- The v2 mix planner and transition engine are not reused. Mixing moves to
  the browser.

## History

<details>
<summary>Return notes from 2026-07-08 (superseded)</summary>

v1 is live and is a real portfolio piece. v2 backend has substantive
engineering (118 tests, actual audio output proving it ran). Parked for
lack of bandwidth. First actions at the time: open a PR for
`feat/transition-point-markers` (since merged as PR #5), verify v1 is live,
pick one P0 item from `BACKLOG.md`. The P0 list was BPM matching,
beat-aligned transitions, stem caching, and a working upload flow. Each is
mapped to a Studio milestone at the end of `docs/studio/WORK_PLAN.md`.

</details>
