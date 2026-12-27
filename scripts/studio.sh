#!/bin/sh
# Start the engine and the web app together. Ctrl+C stops both.
cd "$(dirname "$0")/.." || exit 1
engine=backend/.venv312/bin/uvicorn
if [ ! -x "$engine" ]; then
  echo "The engine is not set up yet. See backend/README.md."
  exit 1
fi
(cd backend && exec .venv312/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000) &
trap 'kill $! 2>/dev/null' EXIT INT TERM
echo "Open http://localhost:3000/studio"
pnpm dev
