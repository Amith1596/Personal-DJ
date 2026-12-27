# Personal DJ

A beginner's DJ studio: build a set on a timeline before the gig, with every
song opened into its parts and a coach that explains each move.

The repo holds three things:

- **v1 (live at `/`):** browser-only two-track mixer. Next.js, Essentia.js,
  Web Audio. Entry point `src/components/TwoTrackUploader.tsx`. Frozen.
- **v2 engine (local):** Python and FastAPI in `backend/`. Analysis and stem
  separation. 118 tests. Being reused as the Studio's local engine.
- **Studio (in progress, at `/studio`):** the product described in
  `docs/studio/PRD.md`, designed in `docs/studio/DESIGN.md`, and scheduled
  in `docs/studio/WORK_PLAN.md`.

## Where things go

| Path | Contents |
|---|---|
| `src/app/studio/`, `src/studio/` | All Studio front-end code |
| `src/studio/coach/rules/` | One file and one test file per coach rule |
| `backend/app/studio/` | Separator registry, cache, Studio routes |
| `docs/studio/decisions/` | Numbered decision records with evidence |
| `tests/fixtures/` | Openly licensed or synthesised audio only |
| `src/app/page.tsx`, `src/components/`, `src/lib/` | v1. Do not edit |

## Decision rights

**Decide without asking**

- Anything inside the current milestone that `DESIGN.md` marks Decided.
- File layout, naming, test structure, refactors inside Studio folders.
- Adding dev dependencies for testing and linting.
- Opening PRs and pushing feature branches.

**Ask first**

- Merging any PR. The owner merges.
- Editing any v1 file, or anything that changes what `/` shows.
- Changing a Decided item in `DESIGN.md` or a goal, non-goal or metric in
  `PRD.md`.
- Adding a runtime dependency, a model, or model weights. State the licence.
- Anything that sends audio or user data off the machine.
- Anything that costs money or needs an API key.
- Deleting branches, tags or files outside the current change.
- Starting the next milestone.

## Working rules

- One milestone at a time, in order. Stop at its exit check and report.
- Tests come with the change, in the same PR. Coach rules and project
  reducers are written test-first.
- Small PRs. About 400 lines of non-test code is the ceiling.
- The project document in `DESIGN.md` section 2 is the contract between UI,
  audio engine and coach. Change the types there first, then the code.
- Measure before claiming. Timing, quality scores and re-bake times go in a
  decision record with the machine and the date.
- When a model, library or browser feature is involved, check its current
  documentation. Do not rely on memory for versions or licences.
- If a step is blocked, say exactly what is blocked and why, and continue
  with whatever does not depend on it.

## Anti-patterns

- Rebuilding automatic two-song mixing. That is v1 and it is done.
- A long-lived Studio branch.
- Real-time stretch in the playback graph. Stretch is baked per clip.
- Model names outside `backend/app/studio/separators/`.
- Coach wording that claims to hear ("this sounds muddy").
- Committing music, stems or weights.
- Adding a paid API or a hosted upload endpoint to make something easier.
- Marking a checkbox done because the code exists. Done means the exit
  check passed.

## Session protocol

**Start**

1. `git fetch --all --prune`, `git status`, confirm the tree is clean and
   `main` matches `origin/main`.
2. Read the Status table in `docs/studio/WORK_PLAN.md` and the open items
   of the current milestone.
3. Check for open PRs and their CI state.
4. State in three lines: current milestone, what is next, anything blocked.

**End**

1. Tick completed items in `WORK_PLAN.md`, in the PR that completed them.
2. Push the branch and open or update the PR. Never leave finished work
   only on the local machine.
3. Report: what was done, PR links, CI state, what the owner must review or
   decide, and the next item.

## Verification

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm build   # web
pnpm test:e2e                                            # Playwright
cd backend && python -m pytest tests -q                  # engine
```

CI runs the same three groups as jobs `web`, `engine` and `e2e`. A PR is
not ready for review until all three are green and the Vercel preview has
been opened to confirm `/` is unchanged.

The golden-render test compares the fixture project's output with
`tests/fixtures/golden/` within 0.1 dB RMS, 1 ms of length, and a peak at
or below -1.0 dBFS. Regenerating a golden file needs a decision record.

## Commands

```bash
pnpm dev                                   # web, http://localhost:3000
cd backend && source .venv312/bin/activate
uvicorn app.main:app --reload              # engine, http://localhost:8000
```

Backend needs Python 3.11 or later and `brew install ffmpeg rubberband`.

## Git

- `main` is live. Feature branches only, PR into `main`, squash merge.
- `release/v1` and tags `v1.0.0`, `v1.1.0` preserve the v1 app. Never
  rewrite, move or delete them.
- Conventional commit messages, written for an outside reader.
- Full workflow and rollback steps: `CONTRIBUTING.md`.
