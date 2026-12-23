#!/usr/bin/env bash
# Start the web app on port 5173. To open it from a phone on the same Wi-Fi: WEB_HOST=0.0.0.0 API_HOST=0.0.0.0 ./start_all.sh
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
# Vite is started directly: npm would not pass on the stop signal and would leave it running
exec ./node_modules/.bin/vite --host "${WEB_HOST:-127.0.0.1}" --port 5173 --strictPort
