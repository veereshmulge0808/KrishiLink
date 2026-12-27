#!/usr/bin/env bash
# Starts everything inside the container of the Dockerfile. On your own computer use start_all.sh.
set -euo pipefail
APP="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PORT="${PORT:-10000}"

cd "$APP/services/api"
python -m app.seed_local

# The forecasts need the most work to start, so they wait until the website answers. If they stop, they start again
(
  cd "$APP/krishilink-ml"
  until python -c "import os, socket; socket.create_connection(('127.0.0.1', int(os.environ['PORT'])), 1)" 2>/dev/null; do sleep 2; done
  while true; do
    python -m uvicorn integration.api_server:app --host 127.0.0.1 --port 8001 || true
    sleep 5
  done
) &

exec python -m uvicorn app.main:app --host 0.0.0.0 --port "$PORT"
