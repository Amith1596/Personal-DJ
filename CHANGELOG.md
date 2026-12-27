# Changelog

Versions follow semantic versioning. Studio milestones are tagged
`v2.0.0-m0`, `v2.0.0-m1` and so on.

## Unreleased

- Studio at `/studio`: split songs into vocals, melody, bass and drums, drag
  parts onto a timeline, matched in tempo and key, and export a WAV. Runs on
  synthesised demo songs without the engine.
- Studio works on the live site with your own songs. They are analysed in the
  browser and never uploaded.
- Beat maker with six starting points, pads, recording, and copy and paste to
  and from Claude. A catalogue of 21 sounds with echo, reverb, tone and pitch.
- Four transitions with reasons: bass swap, drum bridge, echo out, breakdown.
- Volume, pitch, fades, filters and echo for each clip.
- `/` has a large area to choose or drop a song, and links to every page.
- `pnpm studio` starts the engine and the web app together.
- Unit, engine and browser tests in CI.
- Next.js 15.5.31, for critical security advisories.

## v1.1.0

- Optional transition point markers with beat snap and a timeline.
- Manual mode at `/manual` for chains of two to five songs, using the local
  engine.

## v1.0.0

- Browser-only two-track mixer with transition vibes and WAV export.
- Local Python engine with stem-aware mixing.
