#!/usr/bin/env bash
# Serve the app for browsers that block ES modules on file://.
set -euo pipefail
cd "$(dirname "$0")"
PORT="${1:-8000}"
echo "Overlay: http://127.0.0.1:${PORT}/"
exec python3 tools/serve.py "$PORT"
