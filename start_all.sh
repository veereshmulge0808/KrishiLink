#!/usr/bin/env bash
# Start the whole platform for local development. Press Ctrl+C to stop everything.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/scripts/env.sh"
[ -d "$ROOT/node_modules" ] || { echo "Run 'npm install' first."; exit 1; }

pids=()
stop() { trap - EXIT INT TERM; for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done; wait; }
trap stop EXIT INT TERM

(cd "$ROOT/krishilink-ml" && exec "$PYTHON" -m uvicorn integration.api_server:app --host 127.0.0.1 --port 8001) & pids+=($!)
"$ROOT/start_backend.sh" & pids+=($!)
"$ROOT/start_frontend.sh" & pids+=($!)

echo
echo "  App      http://localhost:5173"
echo "  API docs http://localhost:8000/docs"
echo "  Sample logins (password 123456): buyer 9876543201, farmer 9876543202, driver 9876543203"
echo "  Admin and hub staff logins are private to this computer: services/api/krishilink.staff-logins.txt"
echo
wait -n  # if one service stops, stop the rest so the problem is not missed
