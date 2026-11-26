#!/usr/bin/env bash
# Create the project-local Python environment for the Garmin sync CLI.
# Everything lands under env/: uv, Python 3.12, the venv and package caches.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

export UV_PYTHON_INSTALL_DIR="$ROOT/env/python"
export UV_CACHE_DIR="$ROOT/env/cache/uv"
export PIP_CACHE_DIR="$ROOT/env/cache/pip"
export TMPDIR="$ROOT/env/tmp"

mkdir -p "$ROOT/env/bin" "$ROOT/env/cache/uv" "$ROOT/env/cache/pip" "$ROOT/env/tmp"

if [ ! -x "$ROOT/env/bin/uv" ]; then
  echo "Downloading uv into env/bin ..."
  curl -LsSf https://astral.sh/uv/install.sh -o "$ROOT/env/tmp/uv-install.sh"
  UV_INSTALL_DIR="$ROOT/env/bin" UV_NO_MODIFY_PATH=1 sh "$ROOT/env/tmp/uv-install.sh"
fi

echo "uv: $("$ROOT/env/bin/uv" --version)"

echo "Installing Python 3.12 into env/python ..."
# --no-bin keeps uv from linking a python3.12 executable into ~/.local/bin.
"$ROOT/env/bin/uv" python install --no-bin 3.12

echo "Creating venv at env/venv ..."
"$ROOT/env/bin/uv" venv --clear --python 3.12 "$ROOT/env/venv"

echo "Installing garminconnect ..."
"$ROOT/env/bin/uv" pip install --python "$ROOT/env/venv/bin/python" "garminconnect==0.3.20"

"$ROOT/env/venv/bin/python" - <<'PY'
import sys
import garminconnect

print("Python:", sys.version.split()[0])
print("garminconnect:", getattr(garminconnect, "__version__", "unknown"))
PY
