# Contributing

How changes move from an idea to the live site, and how to get back to an
older version.

## Branches

| Branch | Meaning | Rule |
|---|---|---|
| `main` | What is live. Vercel deploys every commit on it to production | Changed only by merging a PR. Never committed to directly |
| `release/v1` | Frozen copy of the v1 app as of tag `v1.1.0` | Never rebased or deleted. Receives only v1 hotfixes |
| `feat/*`, `fix/*`, `docs/*`, `spike/*`, `chore/*` | Short-lived work | Branched from current `main`, merged by PR, deleted after merge |

Studio is built on `main` in small PRs, under the `/studio` route, without
editing v1 files. There is no long-lived Studio branch, so nothing drifts.
The v1 page at `/` stays the default until a separate cutover PR.

## Versions

- Tags follow semantic versioning. `v1.0.0` and `v1.1.0` are v1.
  Studio milestones are tagged `v2.0.0-m0`, `v2.0.0-m1` and so on. The
  public release is `v2.0.0`.
- Every tag gets a `CHANGELOG.md` entry in the PR that precedes it.
- Tags are annotated and pushed. A tag is never moved.

## Flow for every change

1. `git fetch && git switch -c feat/<name> origin/main`
2. Make the change with its tests.
3. Run locally: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`,
   and `cd backend && python -m pytest tests -q` if the engine changed.
4. Push and open a PR into `main`. Fill in the template.
5. CI must be green: `web`, `engine`, `e2e`.
6. Open the Vercel preview link on the PR. Check `/` still works and check
   the change itself.
7. The owner reviews and merges. Squash merge, conventional commit title.
8. After merge: confirm the production deploy, delete the branch, tick the
   item in `docs/studio/WORK_PLAN.md` if that was not already in the PR.

A PR is small enough to review in one sitting. If it touches more than
about 400 lines of non-test code, split it.

## Definition of done

- Tests exist for the new behaviour and pass in CI.
- The v1 smoke test passes.
- No audio file other than an openly licensed fixture is in the diff.
- New model or library: its licence is recorded in `docs/studio/DESIGN.md`.
- A decision that changes `PRD.md` or `DESIGN.md` has a record in
  `docs/studio/decisions/` and the document is updated in the same PR.
- The work plan checkbox is ticked.

## Going back to an older version

| Situation | Action |
|---|---|
| The live site is broken right now | In Vercel, promote the previous production deployment (Instant Rollback). No git change needed. Then fix forward |
| A merged PR was wrong | `git revert <merge commit>` on a branch, PR, merge |
| The v1 app is needed as it was | `git switch release/v1`, or check out tag `v1.1.0`. To serve it, deploy that branch as a Vercel preview or point production at it |
| A v1 bug needs fixing after Studio has moved on | Branch from `release/v1`, fix, PR into `release/v1`, tag `v1.1.x`. Port the fix to `main` in a second PR if it still applies |

History is never rewritten on `main` or `release/v1`. No force pushes.

## What never gets committed

- Commercial music, in any format. `backend/uploads/` and all audio
  extensions are git-ignored. Fixtures live in `tests/fixtures/` and must be
  openly licensed or synthesised, with the licence noted beside them.
- Model weights and separated stems.
- `.env` files, tokens, keys.

## Decision records

Anything measured or chosen goes in `docs/studio/decisions/NNN-title.md`:
the question, the options, the evidence with numbers and dates, the
decision, and what would reopen it.
