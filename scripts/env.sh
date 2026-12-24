# Shared by the start scripts: finds the Python virtual environment and the project folder.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PYTHON="${PYTHON:-}"
if [ -z "$PYTHON" ]; then
  for candidate in "$ROOT/.venv/bin/python" "$ROOT/venv/bin/python"; do
    if [ -x "$candidate" ]; then PYTHON="$candidate"; break; fi
  done
fi
if [ -z "$PYTHON" ]; then
  echo "No Python environment found. Set one up first:"
  echo "  python3 -m venv .venv && .venv/bin/pip install -r services/api/requirements.txt -r krishilink-ml/requirements.txt"
  exit 1
fi
export ML_SERVICE_URL="${ML_SERVICE_URL:-http://127.0.0.1:8001}"
