#!/usr/bin/env bash
# Show which services answer.
check() { if curl -fsS -m 4 -o /dev/null "$2" 2>/dev/null; then echo "running  $1"; else echo "stopped  $1"; fi; }
check "Web app (5173)" http://localhost:5173
check "API and database (8000)" http://localhost:8000/health
check "Forecasts and routing (8001)" http://localhost:8001/health
