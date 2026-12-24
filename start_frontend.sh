#!/usr/bin/env bash
# Start the web app on port 5173. To open it from a phone on the same Wi-Fi: WEB_HOST=0.0.0.0 API_HOST=0.0.0.0 ./start_all.sh
cd "$(dirname "${BASH_SOURCE[0]}")" || exit 1
# With nvm, use the Node.js version in .nvmrc, whatever the computer's default is
if [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]; then
  . "${NVM_DIR:-$HOME/.nvm}/nvm.sh" --no-use
  nvm use >/dev/null 2>&1 || echo "Node.js $(cat .nvmrc) is not installed. Run 'nvm install' in this folder."
fi
set -euo pipefail
# Vite is started directly: npm would not pass on the stop signal and would leave it running
exec ./node_modules/.bin/vite --host "${WEB_HOST:-127.0.0.1}" --port 5173 --strictPort
