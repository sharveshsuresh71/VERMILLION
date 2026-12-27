#!/usr/bin/env bash
# One-command rerun: installs, runs the worker test harness, then builds the web app.
set -euo pipefail
cd "$(dirname "$0")/.."
(cd worker && npm install --silent && npm test)
(cd web && npm install --silent && npx next build)
echo "All checks passed."
