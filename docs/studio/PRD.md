# Personal DJ Studio: Product Requirements

A beginner's DJ studio. The user builds a set on a timeline before the gig,
with every song opened into its parts and an assistant that explains each
move. The set leaves as a file for a USB stick and as a cue sheet the user
can practise from on real decks.

## 1. Problem

A beginner cannot hear what a DJ is doing. Mixing software assumes the user
already thinks in decks, beat grids, EQ bands and automation lanes, so the
first hour is spent learning the interface instead of making a mix.

The tools a beginner actually reaches for are worse fits:

- **Audio editors** (Audacity and similar) have no beat grid, no key
  awareness and no stems. Lining two songs up is manual and unforgiving.
- **Automatic mixers** (Spotify Mix, Apple AutoMix) produce a transition but
  teach nothing, work only on the service's catalogue, and export nothing.
- **Timeline DJ editors** (DJ.Studio 5.0, released 2026-11-11) do most of the
  mechanics well, but present an expert's interface, stop at four stems, and
  do not explain why a move works.

The gap is a tool where the parts of a song are visible objects, the right
move is easy to try, and each suggestion doubles as a lesson.

## 2. Why now

- **Automatic two-song transitions are a commodity.** They shipped in the
  major streaming apps during 2025 and 2026. A product that only blends two
  songs no longer has a reason to exist. Personal DJ v1 and v2 are that
  product.
- **Stem separation got fast enough for an editing loop.** The same Demucs
  model that took about 10 minutes per song on CPU in this repo runs in
  seconds on Apple Silicon through MLX ports. Stronger models (RoFormer
  family, SCNet) and drum sub-stem models (kick, snare, hi-hat) are packaged
  behind one interface.
- **High-quality time-stretch runs in the browser** under a permissive
  licence (Signalsmith Stretch, MIT, WASM). Speed changes by direct
  manipulation are now a front-end feature.
- **Beat and downbeat tracking improved and simplified** (beat_this, MIT),
  which makes snapping reliable enough to be the default.

## 3. Users and jobs

**Primary: the first-set beginner.** Has songs as local files, has never
used DJ software, and wants a 15 to 30 minute set for a party, or wants to
learn what DJs do.

| Job | Today | With Studio |
|---|---|---|
| Hear two songs blend well | Trial and error in an editor | Drop one song after another, pick a transition card |
| Use only the vocals or drums of a song | Not possible without stem tools | Every song opens as layers |
| Change a song's speed | Hidden menus, numeric fields | Squeeze or pull the clip edge |
| Know whether a mix is good | Ask a friend | "What's wrong here?" lists problems and fixes |
| Play it at the party | Export, convert, hope | One file for a USB, or a cue sheet to perform it |

**Secondary: the portfolio visitor.** Opens the live site with no songs and
no backend. Must be able to try the timeline within 30 seconds.

## 4. Goals, non-goals, metrics

### Goals

1. A beginner makes a listenable two-song mix in under 10 minutes without
   instructions.
2. Every song is editable as layers: vocals, melody, bass, drums at minimum.
3. Speed and placement are changed by direct manipulation, never by typing
   numbers.
4. Every suggestion from the assistant states its reason in one sentence.
5. A finished set plays from a USB stick on club equipment.
6. The existing live app at `/` keeps working, unchanged, until a deliberate
   cutover.

### Non-goals

- Live performance with decks, controllers or real-time stems.
- Streaming-service libraries. Local files only.
- Generating audio with a model (AI vocals, full songs). Loops written as note
  patterns and a pick-from sound catalogue are in scope from M5.
- Hosting user audio on a server. Audio stays on the user's machine.
- Writing a native rekordbox or Engine DJ USB database in the first release.
- A paid in-app language model. The assistant is rule-based in v1.

### Metrics

| Metric | Target | How it is measured |
|---|---|---|
| Time to first mix | 3 of 3 first-time testers finish the two-song task unaided in 10 min or less | Scripted task, timed, in `docs/studio/decisions/` |
| Separation time | 60 s or less for a 4-minute song on an M1 MacBook Air, 4 stems | `backend/tests/perf/` timing script. Baseline in this repo is about 600 s |
| Layer quality | A layer type ships as draggable only if its median rating is 3 of 5 or higher across 5 test songs | Listening test in milestone M1 |
| Snap accuracy | A dropped clip starts within 20 ms of a grid beat in 100% of unit cases | Vitest |
| Stretch range | Clean within plus or minus 8%. A warning appears beyond that. Hard stop at plus or minus 20% | Listening test plus unit tests on the clamp |
| Preview equals export | Exported audio matches the preview render within 0.1 dB RMS on the fixture project | Golden-render test in CI |
| Export safety | Peak at or below -1.0 dBFS, no clipped samples | Golden-render test in CI |
| Coach coverage | 8 or more distinct checks, each with a fix action | Vitest, one test file per rule |
| v1 regression | The v1 uploader at `/` renders and reaches the "both tracks loaded" state | Playwright smoke test on every PR |

Separation math: a 15-minute set is about 5 songs. At 60 s each the wait is
5 minutes once, then cached. At the old 600 s it is 50 minutes, which no
beginner sits through.

## 5. Solution sketch

One screen with a timeline. Time runs left to right in bars and beats.

1. **Songs open as layers.** Dropping a file shows the song as stacked
   coloured strips, one per part, divided into labelled sections (intro,
   verse, chorus, drop, outro). Each layer has solo and mute.
2. **Drag anything onto anything.** Any section of any layer can be dragged
   to any point on the timeline. It snaps to the beat. Its tempo is matched
   to the set, and its key is shifted when the shift is small. A colour cue
   shows key compatibility before the drop.
3. **Squeeze to change speed.** Dragging a clip's edge with the stretch
   handle makes it faster or slower. The clip shows its new tempo while
   dragging. A tempo line across the whole set can be bent the same way.
4. **Transition cards.** Where two songs meet, a card offers named moves:
   bass swap, echo out, filter sweep, hard cut. Choosing one draws its
   curves on the layers. The curves can be dragged.
5. **Lesson with every suggestion.** Each card and each fix carries one
   sentence of reason, written for a beginner.
6. **"What's wrong here?"** One button lists problems in the set, each with
   a location, a reason and a one-click fix.
7. **Two exports.** "Play it" renders one audio file. "Perform it" exports
   the songs with a cue sheet of every move, in order, with bar numbers.

8. **Loops and sounds.** Tap a beat on pads or start from a preset, then drop
   the loop on the timeline as a clip. A catalogue holds synths, basses,
   effects and one-shot sounds, loaded only when picked. Loops can also be
   developed by Claude Code on the owner's machine, with no API key.
9. **Bridges.** Where two songs do not mix well, the app measures the tempo,
   key and loudness difference and offers a beat that connects them.

**Demo mode.** With no engine running, the site loads a bundled project made
from openly licensed audio with stems already separated, so every
interaction above works for a visitor.

## 6. Assistant behaviour contract

The assistant is a set of deterministic checks over the project data. It is
called "the coach" in the interface.

- **It never claims to hear.** Wording refers to what was measured: tempo,
  key, energy, overlap. Never "this sounds".
- **Every message has four parts:** where (bar range), what was found (with
  the number), why it matters (one beginner sentence), and a fix button.
- **Nothing is applied without a click.** Every fix is one undo step.
- **Confidence is shown.** A check that depends on key or section detection
  states the detected value so the user can overrule it. Overruling a
  detection silences the checks that depended on it.
- **No dead ends.** If no check fires, the coach says the set passes its
  checks and lists what it does not check (taste, song choice, crowd).
- **Tone:** plain, specific, never scolding. No scores or grades.
- **Cost ceiling:** zero marginal cost per user. No network calls.
- **Eval:** each rule has fixture projects that must trigger it and fixture
  projects that must not. False positives on the "clean" fixture fail CI.

A language-model assistant is deferred. If added, it receives the project
JSON and the coach's findings as text. It does not receive audio.

## 7. Risks and open questions

| Risk or question | Hypothesis | How it is settled |
|---|---|---|
| Stems sound rough when soloed, especially on dense productions | Vocals need a RoFormer model. Drums and bass are acceptable from Demucs or SCNet | M1 listening test on 5 songs, 3 of them dense Bollywood tracks |
| Kick, snare and hi-hat layers are too smeared to use | Kick and snare pass, hi-hat fails | M1. Layers that fail stay merged as "drums" |
| Separation is still too slow on an M1 Air | 4 stems in under 60 s with an MLX build | M1 timing. If over 120 s, show 4 stems progressively and defer drum parts |
| Model weights cannot be used commercially | True for the best checkpoints | Licence table in `DESIGN.md`. The product stays non-commercial until a clean set exists |
| Preview and export drift apart | One render path for both removes the risk | Golden-render test |
| Beginners do not find the stretch handle | A visible handle on hover plus a first-run hint is enough | Tester sessions in M4 |
| Users upload commercial music | Local-only processing keeps audio off any server | No upload endpoint is ever deployed publicly |
| The live site breaks during the rebuild | New work lives under `/studio` and v1 files are not edited | Playwright smoke on `/`, tagged release, frozen `release/v1` branch |

## 8. Rollout and evaluation

| Stage | What ships | Gate to pass |
|---|---|---|
| Foundations | Test and CI setup, `/studio` shell | CI green, v1 smoke test passing |
| Separation decision | Swappable separator, chosen default | Timing and listening results recorded |
| Walking skeleton | Load a song, see layers, play, export | Golden-render test passing |
| Editing | Drag, snap, overlay, squeeze | Snap and stretch tests passing, 1 tester session |
| Mixing | Transition cards, both exports | A 5-song, 15-minute set built end to end and played from a USB stick |
| Coach | 8 checks with fixes | Rule fixtures passing with zero false positives on the clean fixture |
| Public | Demo mode, landing section, cutover decision | 3 of 3 testers pass the two-song task |

Cutover of `/` from the v1 mixer to Studio is a separate decision taken after
the public stage. Until then v1 stays the default page.
