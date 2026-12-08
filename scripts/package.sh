#!/usr/bin/env bash
#
# package.sh — build a clean, distributable YouTube Flow plugin.
#
# Output:
#   dist/com.ulanzi.YouTubeFlow.ulanziPlugin/
#   dist/com.ulanzi.YouTubeFlow.ulanziPlugin-<version>.zip
#
# Runtime data (database, blobs, API key, GUI token) is never included.
#
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="$ROOT_DIR/dist"
NAME="com.ulanzi.YouTubeFlow.ulanziPlugin"

if [ -z "${NODE:-}" ]; then
  if [ -x "/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" ]; then
    NODE="/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node"
  else
    NODE="node"
  fi
fi

cd "$ROOT_DIR"

[ -f manifest.json ] || { echo "manifest.json not found" >&2; exit 1; }

VERSION="$(python3 -c 'import json; print(json.load(open("manifest.json"))["Version"])')"
UUID="$(python3 -c 'import json; print(json.load(open("manifest.json"))["UUID"])')"

[ "$UUID" = "com.ulanzi.ulanzistudio.YouTubeFlow" ] || {
  echo "unexpected manifest UUID: $UUID" >&2
  exit 1
}

OUT_DIR="$DIST_DIR/$NAME"
ZIP_FILE="$DIST_DIR/$NAME-$VERSION.zip"

rm -rf "$OUT_DIR" "$ZIP_FILE"
mkdir -p "$OUT_DIR"

rsync -a \
  --exclude 'db.json' \
  --exclude 'db.backup.json' \
  --exclude 'global.json' \
  --exclude 'global.example.json' \
  --exclude 'cache/' \
  --exclude 'blobs/' \
  --exclude 'gui-token' \
  --exclude 'gui-url.txt' \
  --exclude '.DS_Store' \
  --exclude '.git/' \
  --exclude '.gitignore' \
  --exclude 'scripts/' \
  --exclude 'tests/' \
  --exclude 'dist/' \
  --exclude '.github/' \
  --exclude '.editorconfig' \
  --exclude '.prettierignore' \
  --exclude '.prettierrc.json' \
  --exclude 'eslint.config.js' \
  --exclude 'Makefile' \
  --exclude 'BACKLOG.md' \
  "$ROOT_DIR/" "$OUT_DIR/"

# The plugin must be self-contained: ws is required by the bundled SDK.
[ -f "$OUT_DIR/node_modules/ws/package.json" ] || {
  echo "error: node_modules/ws is missing from the package" >&2
  exit 1
}

# Never ship secrets or runtime state.
if grep -rIl 'AIzaSy' "$OUT_DIR" >/dev/null 2>&1; then
  echo "error: an API key was found in the package" >&2
  exit 1
fi

for runtime_file in db.json db.backup.json global.json gui-token gui-url.txt; do
  if [ -e "$OUT_DIR/$runtime_file" ]; then
    echo "error: runtime file leaked into the package: $runtime_file" >&2
    exit 1
  fi
done

# Static validation.
"$NODE" --check "$OUT_DIR/plugin/app.js"
"$NODE" --check "$OUT_DIR/plugin/lib/schedule.js"
"$NODE" --check "$OUT_DIR/plugin/lib/channels.js"
"$NODE" --check "$OUT_DIR/plugin/lib/text.js"
"$NODE" --check "$OUT_DIR/plugin/lib/watched.js"
"$NODE" --check "$OUT_DIR/plugin/lib/learning.js"
"$NODE" --check "$OUT_DIR/plugin/lib/platform.js"
"$NODE" --check "$OUT_DIR/plugin/lib/quality.js"
"$NODE" --check "$OUT_DIR/plugin/lib/browser-target.js"
"$NODE" --check "$OUT_DIR/plugin/lib/hub-nav.js"
"$NODE" --check "$OUT_DIR/plugin/lib/youtube.js"
"$NODE" --check "$OUT_DIR/plugin/lib/blobs.js"
"$NODE" --check "$OUT_DIR/plugin/lib/db-serialize.js"
"$NODE" --check "$OUT_DIR/plugin/lib/gui-server.js"
"$NODE" --check "$OUT_DIR/plugin/lib/render-text.js"
"$NODE" --check "$OUT_DIR/plugin/lib/hub-image.js"
"$NODE" --check "$OUT_DIR/plugin/lib/images.js"
"$NODE" --check "$OUT_DIR/plugin/lib/render.js"
"$NODE" --check "$OUT_DIR/plugin/lib/db-store.js"
"$NODE" --check "$OUT_DIR/plugin/lib/locales.js"
"$NODE" --check "$OUT_DIR/plugin/lib/video-filter.js"
"$NODE" --check "$OUT_DIR/plugin/lib/view-browse.js"
"$NODE" --check "$OUT_DIR/property-inspector/youtube/inspector.js"
"$NODE" --check "$OUT_DIR/property-inspector/youtube/pi-i18n.js"

for locale in en pt_PT pt_BR; do
  python3 -c 'import json,sys; json.load(open(sys.argv[1]))' \
    "$OUT_DIR/resources/locales/gui.$locale.json"
done

for locale in pt_PT pt_BR; do
  python3 -c 'import json,sys; json.load(open(sys.argv[1]))' \
    "$OUT_DIR/$locale.json"
done

(
  cd "$DIST_DIR"
  zip -qrX "$(basename "$ZIP_FILE")" "$NAME"
)

echo "package: $OUT_DIR"
echo "zip:     $ZIP_FILE"
du -sh "$OUT_DIR" "$ZIP_FILE"

if command -v shasum >/dev/null 2>&1; then
  shasum -a 256 "$ZIP_FILE"
else
  sha256sum "$ZIP_FILE"
fi
