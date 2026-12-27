# Personal DJ Studio: Design

How the product in `PRD.md` is built. Decisions marked **Decided** are fixed
unless a decision record in `docs/studio/decisions/` overturns them.
Decisions marked **Open** are settled by the milestone named beside them.

## 1. System shape

```
Browser (Next.js, route /studio)
  Project store ........ one JSON document, the only source of truth
  Timeline UI .......... lanes, clips, handles, transition cards
  Audio engine ......... decode, stretch (WASM), schedule, render
  Coach ................ pure functions over the project document
        |
        | HTTP, localhost only
        v
Local engine (FastAPI, backend/)
  /analyze ............. tempo, key, beats, downbeats, sections
  /separate ............ stems, cached on disk by content hash
  /stems/{hash}/{name} . serves cached stem audio
```

- **Decided: audio never leaves the machine.** The engine binds to
  localhost. No upload endpoint is deployed publicly.
- **Decided: the browser renders both preview and export** through one code
  path. The engine analyses and separates. It does not mix.
- **Decided: v1 files are not edited.** Studio code lives in `src/app/studio`,
  `src/studio/` and `backend/app/studio/`. Shared helpers are imported, not
  changed. Changing a v1 file requires its own PR and a passing v1 smoke test.
- **Decided: demo mode.** If the engine is unreachable, `/studio` loads a
  bundled project with pre-separated, openly licensed audio from
  `public/studio-demo/`.

## 2. Project document

The timeline is data. Every user action is a pure transformation of this
document, which is what makes undo, autosave, the coach and golden-render
tests simple.

```ts
type Project = {
  schemaVersion: 1;
  id: string;
  name: string;
  tempoMap: TempoPoint[];        // master tempo over time, in beats
  tracks: Track[];               // source songs
  clips: Clip[];                 // pieces placed on the timeline
  automation: AutomationLane[];  // gain, EQ, filter curves
  transitions: Transition[];     // named recipes between clips
  overrides: DetectionOverride[];// user corrections to key, tempo, sections
};

type Track = {
  id: string;
  contentHash: string;           // sha256 of the source file
  title: string;
  durationSec: number;
  bpm: number;
  key: { tonic: string; scale: "major" | "minor"; camelot: string };
  beats: number[];               // seconds
  downbeats: number[];           // seconds
  sections: { label: SectionLabel; startSec: number; endSec: number }[];
  layers: LayerName[];           // layers that exist for this track
};

type LayerName =
  | "vocals" | "melody" | "bass" | "drums"
  | "kick" | "snare" | "hats";   // drum parts replace "drums" when available

type Clip = {
  id: string;
  trackId: string;
  layer: LayerName;
  srcStartSec: number;
  srcEndSec: number;
  startBeat: number;             // position on the master timeline
  stretch: number;               // 1.0 = original speed
  pitchSemitones: number;
  gainDb: number;
  lane: number;
  muted: boolean;
};

type TempoPoint = { beat: number; bpm: number };
type AutomationLane = {
  clipId: string;
  target: "gain" | "eqLow" | "eqMid" | "eqHigh" | "lowpass" | "highpass";
  points: { beat: number; value: number }[];
};
type Transition = {
  id: string;
  recipe: "bassSwap" | "echoOut" | "filterSweep" | "hardCut" | "blend";
  fromClipIds: string[];
  toClipIds: string[];
  startBeat: number;
  lengthBars: 4 | 8 | 16 | 32;
};
```

- **Decided: timeline positions are in beats, source positions in seconds.**
  A tempo change moves everything correctly without touching clips.
- **Decided: a transition is a recipe that writes automation.** Applying a
  card generates `AutomationLane` points. Editing a curve edits those points.
  The recipe name is kept so the cue sheet can describe the move.
- **Decided: schema changes bump `schemaVersion` and ship a migration** with
  a test that loads the previous version's fixture.

Projects are saved to IndexedDB (`idb-keyval`, already a dependency) and can
be exported and imported as a `.djstudio.json` file.

## 3. Audio engine (browser)

1. **Load.** Stem files are fetched from the engine or the demo folder and
   decoded once per layer.
2. **Bake.** For each clip, the source range is stretched and pitch-shifted
   with Signalsmith Stretch (WASM) into a cached buffer keyed by
   `(contentHash, layer, srcStart, srcEnd, stretch, pitch)`. Baking runs in a
   Web Worker.
3. **Schedule.** Baked buffers are placed on a Web Audio graph:
   clip source, gain, three-band EQ, filter, master limiter. Automation
   points become `AudioParam` ramps.
4. **Render.** Export builds the same graph on an `OfflineAudioContext` and
   encodes the result.

- **Decided: stretch is baked, not live.** Preview and export then use
  identical samples, which is what the "preview equals export" metric
  requires. The cost is a short re-bake after a squeeze. Hypothesis: under
  300 ms for a 30-second clip. Measured in M4.
- **Decided: export formats** are WAV 44.1 kHz 16-bit and MP3 320 kbps.
  Both play on current club players from a FAT32 or exFAT stick.
- **Open (M5): MP3 encoder.** Candidates are a WASM LAME build in the
  browser or an engine endpoint that transcodes the rendered WAV.
- **Decided: master limiter** holds the peak at or below -1.0 dBFS.

## 4. Local engine (Python)

Reuses `backend/app/services/audio_analyzer.py` and its 118 tests. New code
goes in `backend/app/studio/`.

```
backend/app/studio/
  separator.py     Separator protocol + registry
  separators/      one adapter per model family
  cache.py         content-addressed store under backend/.cache/
  routes.py        /api/studio/analyze, /separate, /stems
```

```python
class Separator(Protocol):
    name: str
    layers: tuple[str, ...]
    def separate(self, src: Path, out_dir: Path) -> dict[str, Path]: ...
```

- **Decided: the separator is swappable** by a setting. No model name
  appears outside `separators/`.
- **Open (M1): default models.** Candidates and what is known:

| Role | Candidate | Why | Licence note |
|---|---|---|---|
| Vocals | Mel-Band or BS RoFormer checkpoint | Best published vocal quality | Many checkpoints are non-commercial |
| All four (default, decision 001) | htdemucs_ft via demucs-mlx 1.6.1 | 2.5 to 3.7 times faster than PyTorch on an M1 | Code MIT. Weights by Meta, licence still to be verified |
| Drums, bass, melody | SCNet | Smaller and faster on CPU | Code MIT, check weights |
| Kick, snare, hats | DrumSep community model | Only packaged option for drum parts | Unchecked |

  M1 records, per candidate: seconds per 4-minute song on an M1 Air, peak
  memory, and a 1 to 5 listening score per layer on 5 songs.
- **Decided: every model used gets a row in the licence table above** with
  its source URL and licence before it is merged as a default.
- **Decided: cache by content hash.** A song is analysed and separated once.
  Cache lives in `backend/.cache/`, which is git-ignored.
- **Open (M1): beat tracking.** Keep the current Essentia and librosa
  analyser, or move to beat_this. Decide on downbeat accuracy over the same
  5 songs, hand-checked at 8 points per song.

## 5. Interface

**Layout.** Top bar: project name, tempo, play, undo, redo, "What's wrong
here?", export. Left: song bin. Centre: timeline. Bottom: coach panel,
closed by default.

**Lanes.** Each song placed on the timeline shows one lane per layer, in a
fixed order and colour: vocals, melody, bass, drums (or kick, snare, hats).
Section boundaries are drawn as labelled blocks across all lanes of a song.

**Interactions.**

| Action | Gesture | Result |
|---|---|---|
| Add a song | Drop a file on the bin or timeline | Analyse, separate, show layers |
| Move a clip | Drag the body | Snaps to the nearest beat. Hold Alt for free placement |
| Take a part | Drag a section block from one layer | Creates a new clip of that section and layer |
| Trim | Drag the edge | Snaps to beats |
| Change speed | Drag the stretch handle at the clip corner | Clip shows new BPM and percent. Amber beyond 8%, stops at 20% |
| Bend set tempo | Drag a point on the tempo line | Clips after the point follow |
| Add a transition | Click the card between two songs | Pick a recipe, curves appear |
| Edit a curve | Drag a point | Updates automation |
| Solo or mute | Buttons on the lane header | |
| Undo, redo | Buttons, Cmd+Z, Shift+Cmd+Z | One step per user action |

- **Decided: every gesture has a keyboard path** (select, arrow keys to
  nudge by beat, bracket keys to stretch by 1%). This serves accessibility
  and makes end-to-end tests reliable.
- **Decided: no numeric entry is required for any core task.** Numbers are
  displayed, and can be typed, but nothing depends on typing them.
- **Decided: desktop first.** Minimum width 1100 px. Below that the page
  shows the demo player and a message.

**Key compatibility cue.** While dragging a tonal layer (vocals, melody,
bass) over another, the target shows green for Camelot distance 0 to 1,
amber for 2, red for 3 or more. On drop, a shift of 1 or 2 semitones is
applied automatically when it brings the distance to 0 or 1. Drum layers
show no cue.

**Loops and bridges (Open, M5).** A loop is a note pattern rendered once to
audio, then treated as an ordinary clip, so preview and export stay identical.
The working test lives on `spike/make-a-loop`. What it measured on 2026-12-27:
rendered kicks land within 3 ms of both songs' beats. On four real songs tempo
was consistent, but beat 1 of the bar was inconsistent in 5 of 8 checks. The
interface therefore needs a way to shift the beat grid by hand.

## 6. Coach rules (v1 set)

Each rule is a pure function `(project) => Finding[]` in
`src/studio/coach/rules/`, with its own test file and fixtures.

| Id | Fires when | Fix offered |
|---|---|---|
| `key-clash` | Two tonal layers overlap with Camelot distance of 3 or more | Shift the incoming clip, or mute its tonal layers through the overlap |
| `double-bass` | Two bass layers overlap for more than 2 bars | Cut the incoming bass until the outgoing one ends |
| `vocal-overlap` | Two vocal layers overlap for more than 1 bar | Mute one, user chooses which |
| `over-stretch` | A clip's stretch is beyond plus or minus 8% | Reset to 8%, or bend the set tempo toward it |
| `off-phrase` | A clip starts or a transition begins off a 4-bar boundary | Move to the nearest boundary |
| `energy-drop` | Mean energy falls by more than 40% across a join | Suggest a higher-energy section of the incoming song |
| `short-blend` | A tonal overlap is shorter than 4 bars | Lengthen to 8 bars, or switch to a hard cut |
| `gap` | Silence of more than 1 beat between clips on the main lanes | Close the gap |
| `hot-master` | Offline peak estimate exceeds -1 dBFS before the limiter by more than 3 dB | Lower the loudest clip |

```ts
type Finding = {
  ruleId: string;
  startBeat: number;
  endBeat: number;
  found: string;      // what was measured, with the number
  why: string;        // one sentence for a beginner
  fix?: { label: string; apply: (p: Project) => Project };
  dependsOn: ("key" | "tempo" | "sections")[];
};
```

## 7. Exports

- **Play it:** one WAV or MP3 of the whole set.
- **Perform it:** a folder with the original songs referenced by title, and
  `cue-sheet.md` listing each move in order: bar number, time, what to do,
  on which deck. Example line: `Bar 33 (1:04) Deck B: start "Song two" from
  its first chorus, bass down.`
- **Project file:** `.djstudio.json` for backup and sharing a set's plan
  without sharing audio.
- **Later:** rekordbox XML, which rekordbox imports and can write to a USB
  with cue points. A direct USB database writer is not planned.

## 8. Testing

| Layer | Tool | What it covers | Runs |
|---|---|---|---|
| Project logic | Vitest | Reducers, snapping, tempo map maths, migrations, coach rules | Every PR |
| Audio engine | Vitest in Node with fixtures | Bake cache keys, automation to ramp conversion, limiter | Every PR |
| Golden render | Vitest plus a headless browser | Fixture project renders to within 0.1 dB RMS and 1 ms length of the stored reference, peak at or below -1 dBFS | Every PR |
| Engine | Pytest | Separator registry with a fake separator, cache, routes | Every PR |
| Model timing | Script in `backend/tests/perf/` | Seconds per song per model | Manually, results committed to a decision record |
| End to end | Playwright | v1 smoke at `/`. Studio demo: load, move a clip by keyboard, apply a transition, export, check the file header | Every PR |

- **Fixtures:** `tests/fixtures/` holds short, openly licensed or
  synthesised audio only. No commercial music is committed, ever.
- **Coverage gate:** 80% lines on `src/studio/` logic and coach. No gate on
  components.
