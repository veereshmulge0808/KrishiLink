#!/usr/bin/env bash
# Start the API on port 8000. With the default local SQLite database, sample data is added first.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/scripts/env.sh"
cd "$ROOT/services/api"
if [ -z "${DATABASE_URL:-}" ] && ! grep -qs '^DATABASE_URL=' .env; then
  "$PYTHON" -m app.seed_local
fi
exec "$PYTHON" -m uvicorn app.main:app --host "${API_HOST:-127.0.0.1}" --port 8000 --reload
