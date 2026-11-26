#!/usr/bin/env bash
# Run the JS and Python test suites with the tools available on this host.
set -euo pipefail
cd "$(dirname "$0")"

if [ -z "${NODE:-}" ]; then
  if command -v node >/dev/null 2>&1; then
    NODE=node
  else
    NODE=/usr/lib/qwen-code/node/bin/node
  fi
fi

echo "== JS tests =="
"$NODE" --test test/*.test.js

if [ -x env/venv/bin/python ]; then
  echo
  echo "== Garmin sync tests =="
  env/venv/bin/python sync/test_garmin_sync.py
else
  echo
  echo "Skipping sync tests (run sync/setup_env.sh first)"
fi

echo
echo "== Local API tests (workouts, comparisons, activity cache) =="
python3 tools/test_serve.py
