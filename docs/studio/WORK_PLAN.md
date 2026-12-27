# Personal DJ Studio: Work Plan

The single task list for the Studio build. It replaces `BACKLOG.md`.
Tick a box in the same PR that completes the item. One milestone is one or
more PRs into `main`. Do not start a milestone until the one before it has
passed its exit check.

Baseline measured on 2026-12-26 at commit `9ae5101` (tag `v1.1.0`):
type check passes, 118 backend tests pass, the live site returns HTTP 200,
and `pnpm lint` fails locally. The cause was third-party scripts inside the
Python virtual environment, which ESLint now skips.

## Status

| Milestone | State |
|---|---|
| M0 Foundations | In review |
| M1 Separation decision | Working, waiting for listening scores |
| M2 Walking skeleton | In review |
| M3 Drag, snap, overlay | In review |
| M4 Squeeze | Not started |
| M5 Transitions and export | Part built: four transitions, clip effects, beat maker, sound catalogue |
| M6 Coach | Not started |
| M7 Public | Not started |

## Added on 2026-12-27, at the owner's request

- `/` has a large song picker with drag and drop. The small browser file
  field was easy to miss, and the box under it did nothing when clicked.
- Studio works without the engine. Songs are analysed in the browser and
  placed whole. The engine adds splitting into parts.
- Beats, sounds, clip effects and transitions were pulled forward from M5.
  All sounds are calculated in code, so there are no samples or licences.
- Still open in M5: tempo changes inside a set, MP3 export and a project file.

## M0 Foundations

Goal: a safety net exists before any product code is written.

- [x] Fix local lint (`pnpm install`, confirm `pnpm lint` passes). If the
      plugin is missing from `package.json`, add it.
- [x] Add Vitest. First tests cover `src/lib/analysis/snapToBeat.ts`.
- [x] Add Playwright. First test is the v1 smoke test: `/` renders the
      uploader and both upload cards are present.
- [x] Add `backend/requirements-test.txt` with only what the mocked tests
      import. Confirm the 118 tests pass in a clean virtual environment.
- [x] Extend `.github/workflows/ci.yml`: jobs `web` (typecheck, lint, unit,
      build), `engine` (pytest), `e2e` (Playwright against a production
      build). All three required on PRs.
- [x] Use `pnpm i --frozen-lockfile` in CI.
- [x] Update `.github/pull_request_template.md` to the checklist in
      `CONTRIBUTING.md`.
- [x] Add `CHANGELOG.md` with entries for `v1.0.0` and `v1.1.0`.
- [x] Add `src/app/studio/page.tsx` as an empty shell with a one-line
      description, plus a Playwright test that it renders.
- [x] Add `docs/studio/decisions/README.md` with the decision record format.

Exit check: CI is green on a PR with all three jobs. The Vercel preview of
that PR shows `/` unchanged and `/studio` reachable.

Owner action, not automatable: turn on branch protection for `main`
(require PR, require the three CI jobs, no force push).

## M1 Separation decision

Goal: choose the default separation models from evidence.

Done: both Demucs adapters. Open: plain htdemucs, RoFormer, SCNet, DrumSep and
beat_this, which all need a download the owner has to approve.

- [x] `backend/app/studio/separator.py`: protocol and registry.
- [ ] Adapters: current htdemucs, an MLX htdemucs build, one RoFormer vocal
      checkpoint, SCNet, one DrumSep model. Each behind an optional install.
- [x] `backend/app/studio/cache.py`: content-hash cache, with tests.
- [x] `backend/tests/perf/time_separators.py`: seconds and peak memory per
      model on a 4-minute song.
- [x] Run on 5 songs chosen by the owner, at least 3 of them dense
      productions. Stems are written to a git-ignored folder for listening.
- [ ] Owner listens and scores each layer 1 to 5.
- [ ] Beat tracking check: current analyser against beat_this, 8
      hand-checked downbeats per song.
- [ ] Decision record `001-separation-and-beats.md`: timings, scores,
      licences, the chosen defaults, and which layers ship as draggable.
- [ ] Fill in the licence table in `DESIGN.md`.

Exit check: the decision record is merged. Separation of a 4-minute song on
the M1 Air is at or under 60 s for 4 stems, or the record states the
fallback from the PRD risk table.

## M2 Walking skeleton

Goal: one song in, layers on screen, sound out, file exported.

- [x] Project document types, store, undo and redo, IndexedDB autosave.
- [x] Engine routes: analyse, separate, serve stems. Pytest for each.
- [x] Engine client in the browser with an "engine not running" state.
- [x] Layers view for one song: lanes, section blocks, solo, mute.
- [x] Audio engine: load, schedule, play, stop, playhead.
- [x] Offline render and WAV export.
- [x] Golden-render test with a synthesised fixture.
- [x] Demo project in `public/studio-demo/` with openly licensed audio, and
      its licence file.

Exit check: on the Vercel preview with no engine, the demo plays with each
layer soloed and exports a WAV that passes the golden-render test.

## M3 Drag, snap, overlay

- [x] Multiple songs on the timeline. Master tempo map.
- [x] Drag clip body with beat snap. Alt for free placement.
- [x] Drag a section block out of a layer to create a clip.
- [x] Trim by edge, snapped.
- [x] Tempo match on drop. Key cue while dragging. Auto shift of 1 or 2
      semitones on drop when it resolves the clash.
- [x] Keyboard paths for select, nudge and trim.
- [x] Unit tests for every reducer. Playwright test using keyboard paths.

Exit check: the vocals of one song play over the drums of another, in time,
in the preview, and in the export.

## M4 Squeeze

- [x] Signalsmith Stretch and bake cache. Moved to M3, see decision 002.
- [ ] Stretch handle on clips with live BPM and percent readout.
- [ ] Tempo line with draggable points.
- [ ] Amber state beyond 8%, hard stop at 20%.
- [ ] Measure re-bake time for a 30-second clip. Record it.
- [ ] One beginner tester session on M3 plus M4. Notes in a decision record.

Exit check: preview equals export on a fixture that includes stretched and
pitch-shifted clips.

## M5 Transitions and export

- [ ] Transition cards with recipes: blend, bass swap, echo out, filter
      sweep, hard cut. Each writes automation.
- [ ] Draggable automation points.
- [ ] Master limiter.
- [ ] MP3 export (decide encoder, record the decision).
- [ ] "Perform it" export with `cue-sheet.md`.
- [ ] Project file export and import.
- [ ] Loop clips: pads, step grid and presets, placed on the timeline as
      clips. Logic comes from the tested `spike/make-a-loop` branch.
- [ ] Bridges: ranked suggestions between two songs, from the same branch.
- [ ] Sound catalogue: synth and bass presets, effect controls, made-in-code
      foley, and the user's own files. Sources and licences recorded.
- [ ] Licence decision: Strudel and `essentia.js` are both AGPL-3.0 and the
      repo has no licence file. Settle this before Strudel ships in the app.

Exit check: a 5-song, 15-minute set is built end to end by the owner,
exported, copied to a USB stick, and played on real equipment or a
controller's USB input. Result noted in a decision record.

## M6 Coach

- [ ] `Finding` type, rule runner, coach panel.
- [ ] The nine rules in `DESIGN.md`, one PR per two or three rules, each
      with trigger fixtures and a clean fixture.
- [ ] Fix actions as single undo steps.
- [ ] Detection overrides silence dependent rules.
- [ ] Lesson sentence on every transition card.

Exit check: zero findings on the clean fixture. Every rule fires on its
trigger fixture. Second tester session with the coach turned on.

## M7 Public

- [ ] Landing section on `/studio` explaining the product in three lines.
- [ ] Small-screen fallback.
- [ ] README rewrite covering v1 and Studio.
- [ ] Three first-time testers run the two-song task. Results recorded.
- [ ] Cutover proposal: whether `/` becomes Studio. Owner decides.
- [ ] Tag `v2.0.0` on release.

Exit check: 3 of 3 testers finish in 10 minutes or less.

## Later, not scheduled

- rekordbox XML export.
- In-browser separation on WebGPU, after an independent benchmark.
- Language-model assistant that reads the project document.

## Mapping from the old backlog

| Old item | Where it went |
|---|---|
| BPM matching and time-stretch | M3 tempo match, M4 squeeze |
| Beat-aligned transitions | M3 snap |
| Stem caching and render speed | M1 |
| Frontend upload flow | M2 engine client |
| Equal-power crossfade | M5 blend recipe |
| Transition FX | M5 sound catalogue |
| Analysis caching | M1 cache |
| UI error handling | M2 engine states |
| Wire auto mode to backend | Dropped. Auto two-song mixing is no longer the product |
| MP3 export | M5 |
| Waveform zoom and scroll | M3 |
| Deploy backend | Dropped. The engine stays local |
| Landing page, mobile | M7 |
| Shareable mix config | M5 project file |
