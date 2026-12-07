#!/usr/bin/env bash
#
# verify.sh — syntax checks + unit tests, portable across macOS and CI.
#
# NODE may be overridden; otherwise it prefers the Node bundled with Ulanzi
# Studio on macOS and falls back to `node` from PATH.
#
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ -z "${NODE:-}" ]; then
  if [ -x "/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" ]; then
    NODE="/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node"
  else
    NODE="node"
  fi
fi

"$NODE" --version

for file in \
  plugin/app.js \
  plugin/lib/*.js \
  property-inspector/youtube/inspector.js
do
  "$NODE" --check "$file"
done

"$NODE" --test tests/
