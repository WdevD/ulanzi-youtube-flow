#!/usr/bin/env bash
#
# package.sh — build the distributable YouTube Flow plugin in the
# Ulanzi Community Store layout.
#
# Output:
#   dist/com.ulanzi.YouTubeFlow.ulanziPlugin/
#   dist/com.ulanzi.YouTubeFlow.ulanziPlugin.zip
#   dist/com.ulanzi.YouTubeFlow.ulanziPlugin-<version>.zip
#
# Runtime data (database, blobs, API key, GUI token) is never included.
#
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
NAME="com.ulanzi.YouTubeFlow.ulanziPlugin"
PLUGIN_DIR="$ROOT_DIR/$NAME"
DIST_DIR="$ROOT_DIR/dist"

if [ -z "${NODE:-}" ]; then
  if [ -x "/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node" ]; then
    NODE="/Applications/Ulanzi Studio.app/Contents/MacOS/NodeJS/node"
  else
    NODE="node"
  fi
fi

cd "$ROOT_DIR"

[ -f "$PLUGIN_DIR/manifest.json" ] || {
  echo "manifest.json not found in $NAME/" >&2
  exit 1
}

VERSION="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["Version"])' "$PLUGIN_DIR/manifest.json")"
UUID="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["UUID"])' "$PLUGIN_DIR/manifest.json")"

[ "$UUID" = "com.ulanzi.ulanzistudio.YouTubeFlow" ] || {
  echo "unexpected manifest UUID: $UUID" >&2
  exit 1
}

OUT_DIR="$DIST_DIR/$NAME"
ZIP_FILE="$DIST_DIR/$NAME.zip"
VERSIONED_ZIP="$DIST_DIR/$NAME-$VERSION.zip"

rm -rf "$OUT_DIR" "$ZIP_FILE" "$VERSIONED_ZIP"
mkdir -p "$OUT_DIR"

# Copy the plugin folder only. Runtime files are removed defensively;
# they should never exist in the source tree.
cp -R "$PLUGIN_DIR/." "$OUT_DIR/"

rm -rf \
  "$OUT_DIR/db.json" \
  "$OUT_DIR/db.backup.json" \
  "$OUT_DIR/global.json" \
  "$OUT_DIR/cache" \
  "$OUT_DIR/blobs" \
  "$OUT_DIR/gui-token" \
  "$OUT_DIR/gui-url.txt"

find "$OUT_DIR" -name '.DS_Store' -delete

# The plugin must be self-contained: ws is required by the bundled SDK,
# and package.json marks the runtime as ESM.
[ -f "$OUT_DIR/node_modules/ws/package.json" ] || {
  echo "error: node_modules/ws is missing from the package" >&2
  exit 1
}

[ -f "$OUT_DIR/package.json" ] || {
  echo "error: package.json is missing from the package" >&2
  exit 1
}

python3 -c '
import json, sys
data = json.load(open(sys.argv[1]))
if data.get("type") != "module":
    raise SystemExit("package.json must contain \"type\": \"module\"")
' "$OUT_DIR/package.json"

# Manifest paths must exist inside the package.
python3 - "$OUT_DIR" <<'PY'
import json, os, sys

root = sys.argv[1]
with open(os.path.join(root, "manifest.json"), encoding="utf-8") as handle:
    manifest = json.load(handle)

paths = [manifest.get("CodePath")]
for action in manifest.get("Actions", []):
    paths.append(action.get("PropertyInspectorPath"))

for relative in [path for path in paths if path]:
    if not os.path.isfile(os.path.join(root, relative)):
        raise SystemExit(f"missing manifest path in package: {relative}")
PY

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

# Syntax-check every shipped JavaScript file.
while IFS= read -r -d '' file; do
  "$NODE" --check "$file"
done < <(find "$OUT_DIR/plugin" "$OUT_DIR/property-inspector" -name '*.js' -print0)

for locale in en pt_PT pt_BR; do
  python3 -c 'import json,sys; json.load(open(sys.argv[1]))' \
    "$OUT_DIR/resources/locales/gui.$locale.json"
done

for locale in pt_PT pt_BR; do
  python3 -c 'import json,sys; json.load(open(sys.argv[1]))' \
    "$OUT_DIR/$locale.json"
done

# Validate the Community Store listing metadata and its local images.
if [ -f "$ROOT_DIR/store.json" ]; then
  python3 - "$ROOT_DIR" <<'PY'
import json, os, sys

root = sys.argv[1]
with open(os.path.join(root, "store.json"), encoding="utf-8") as handle:
    store = json.load(handle)

images = [store.get("cover")] + list(store.get("screenshots") or [])
for relative in [item for item in images if item]:
    if not os.path.isfile(os.path.join(root, relative)):
        raise SystemExit(f"store.json references a missing image: {relative}")
PY
fi

(
  cd "$DIST_DIR"
  zip -qrX "$(basename "$ZIP_FILE")" "$NAME"
  zip -qrX "$(basename "$VERSIONED_ZIP")" "$NAME"
)

echo "package: $OUT_DIR"
echo "zip:     $ZIP_FILE"
echo "zip:     $VERSIONED_ZIP"
du -sh "$OUT_DIR" "$ZIP_FILE" "$VERSIONED_ZIP"

if command -v shasum >/dev/null 2>&1; then
  shasum -a 256 "$ZIP_FILE" "$VERSIONED_ZIP"
else
  sha256sum "$ZIP_FILE" "$VERSIONED_ZIP"
fi
