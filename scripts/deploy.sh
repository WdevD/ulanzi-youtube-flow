#!/usr/bin/env bash
#
# deploy.sh — sync the YouTube Flow source tree into the Ulanzi Studio plugin folder.
#
# The installed plugin folder mixes code and runtime data. This script copies
# only code/assets and never touches db.json, db.backup.json, global.json or
# cache/ — those belong to the running plugin.
#
# Usage:
#   ./scripts/deploy.sh                 # sync (asks for confirmation)
#   ./scripts/deploy.sh --dry-run       # show what would change, copy nothing
#   ./scripts/deploy.sh --yes           # skip confirmation
#   ./scripts/deploy.sh --restart       # sync, then restart Ulanzi Studio
#   ./scripts/deploy.sh --watch         # re-sync whenever a source file changes
#   ./scripts/deploy.sh --no-delete     # do not remove stale files in target
#   ./scripts/deploy.sh --no-backup     # skip the pre-deploy backup
#
# Override the destination with:
#   YTFLOW_TARGET="/path/to/com.ulanzi.YouTubeFlow.ulanziPlugin" \
#     ./scripts/deploy.sh
#
set -euo pipefail

DEV_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC_DIR="$DEV_DIR/com.ulanzi.YouTubeFlow.ulanziPlugin"
DEFAULT_TARGET="$HOME/Library/Application Support/Ulanzi/UlanziDeck/Plugins/com.ulanzi.YouTubeFlow.ulanziPlugin"
LEGACY_TARGET="$HOME/Library/Application Support/Ulanzi/UlanziDeck/Plugins/com.ulanzi.YTFlow.ulanziPlugin"
TARGET_DIR="${YTFLOW_TARGET:-$DEFAULT_TARGET}"
EXPECTED_UUID="com.ulanzi.ulanzistudio.YouTubeFlow"
LEGACY_UUID="com.ulanzi.ulanzistudio.YTFlow"
BACKUP_ROOT="$HOME/Library/Application Support/YTFlowDeploy/backups"

DRY_RUN=0
ASSUME_YES=0
RESTART=0
WATCH=0
DELETE=1
BACKUP=1

usage() {
  sed -n '2,25p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

die() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

for arg in "$@"; do
  case "$arg" in
    --dry-run|-n) DRY_RUN=1 ;;
    --yes|-y)     ASSUME_YES=1 ;;
    --restart)    RESTART=1 ;;
    --watch)      WATCH=1; ASSUME_YES=1 ;;
    --no-delete)  DELETE=0 ;;
    --no-backup)  BACKUP=0 ;;
    -h|--help)    usage; exit 0 ;;
    *)            usage >&2; die "unknown option: $arg" ;;
  esac
done

# --- sanity checks -----------------------------------------------------------

[ -f "$SRC_DIR/manifest.json" ] || die "manifest.json not found in $SRC_DIR"
[ -f "$SRC_DIR/plugin/app.js" ] || die "plugin/app.js not found in $SRC_DIR"

# One-time migration: the plugin used to live in com.ulanzi.YTFlow.ulanziPlugin.
# Moving the whole folder preserves db.json, global.json and cache/.
if [ "$TARGET_DIR" = "$DEFAULT_TARGET" ] && [ ! -d "$TARGET_DIR" ] && [ -d "$LEGACY_TARGET" ]; then
  if [ "$DRY_RUN" -eq 1 ]; then
    printf 'dry-run: would migrate %s → %s\n' "$LEGACY_TARGET" "$TARGET_DIR"
    TARGET_DIR="$LEGACY_TARGET"
  else
    if pgrep -x UlanziDeck >/dev/null 2>&1; then
      die "Ulanzi Studio is running; quit it before migrating the folder to $(basename "$TARGET_DIR")"
    fi
    printf 'migrating install folder:\n  %s\n  → %s\n' "$LEGACY_TARGET" "$TARGET_DIR"
    mv "$LEGACY_TARGET" "$TARGET_DIR"
  fi
fi

[ -d "$TARGET_DIR" ] || die "target folder does not exist: $TARGET_DIR"
[ -f "$TARGET_DIR/manifest.json" ] || die "invalid target (no manifest.json): $TARGET_DIR"

if ! grep -q "\"UUID\"[[:space:]]*:[[:space:]]*\"$EXPECTED_UUID\"" "$TARGET_DIR/manifest.json" \
   && ! grep -q "\"UUID\"[[:space:]]*:[[:space:]]*\"$LEGACY_UUID\"" "$TARGET_DIR/manifest.json"; then
  die "target is not the YouTube Flow plugin (unexpected UUID): $TARGET_DIR"
fi

SRC_REAL="$(cd "$SRC_DIR" && pwd -P)"
TARGET_REAL="$(cd "$TARGET_DIR" && pwd -P)"
[ "$SRC_REAL" != "$TARGET_REAL" ] || die "source and target are the same folder"

# Runtime data that must survive a deploy.
SOURCE_EXCLUDES=(
  --exclude 'db.json'
  --exclude 'db.json.*'
  --exclude 'db.backup.json'
  --exclude 'global.json'
  --exclude 'global.json.*'
  --exclude 'defaults.json'
  --exclude 'defaults.json.*'
  --exclude 'gui-token'
  --exclude 'gui-url.txt'
  --exclude 'cache/'
  --exclude 'blobs/'
  --exclude '.DS_Store'
  --exclude '.git/'
  --exclude '.gitignore'
  --exclude 'scripts/'
  --exclude 'tests/'
  --exclude 'dist/'
  --exclude 'docs/'
  --exclude '.github/'
  --exclude '.editorconfig'
  --exclude '.prettierrc.json'
  --exclude 'Makefile'
  --exclude 'BACKLOG.md'
  --exclude 'README.md'
  --exclude 'LICENSE'
  --exclude 'global.example.json'
)

# Backups keep user presets but never the database, API key or GUI token.
BACKUP_EXCLUDES=(
  --exclude 'db.json'
  --exclude 'db.json.*'
  --exclude 'db.backup.json'
  --exclude 'global.json'
  --exclude 'global.json.*'
  --exclude 'gui-token'
  --exclude 'gui-url.txt'
  --exclude 'cache/'
  --exclude 'blobs/'
  --exclude '.DS_Store'
)

if [ ! -d "$SRC_DIR/node_modules/ws" ]; then
  printf 'warning: node_modules/ws is missing from the project.\n' >&2
  printf '         the plugin may fail on a clean install; see README (dependencies).\n' >&2
fi

# --- helpers -----------------------------------------------------------------

rsync_args() {
  RSYNC_ARGS=(-a -i)
  [ "$DELETE" -eq 1 ] && RSYNC_ARGS+=(--delete)
  RSYNC_ARGS+=("${SOURCE_EXCLUDES[@]}")
}

show_changes() {
  local output="$1"
  local visible=""

  if [ -n "$output" ]; then
    visible="$(printf '%s\n' "$output" | grep -v '^\.d' || true)"
  fi

  if [ -z "$visible" ]; then
    printf 'no changes — target is already up to date.\n'
    return
  fi

  printf '%s\n' "$visible"
}

backup_target() {
  local stamp dir
  stamp="$(date +%Y%m%d-%H%M%S)"
  dir="$BACKUP_ROOT/$stamp"
  mkdir -p "$dir"
  rsync -a "${BACKUP_EXCLUDES[@]}" "$TARGET_DIR/" "$dir/"
  # Keep the five most recent backups.
  ls -1dt "$BACKUP_ROOT"/*/ 2>/dev/null | tail -n +6 | while read -r old; do
    rm -rf "$old"
  done
  printf 'backup: %s\n' "$dir"
}

restart_studio() {
  printf 'restarting Ulanzi Studio...\n'
  osascript -e 'tell application "Ulanzi Studio" to quit' >/dev/null 2>&1 || true
  sleep 1
  open -a "Ulanzi Studio"
}

sync_once() {
  local output
  rsync_args
  output="$(rsync "${RSYNC_ARGS[@]}" "$SRC_DIR/" "$TARGET_DIR/")"
  show_changes "$output"
}

# --- main --------------------------------------------------------------------

rsync_args

if [ "$DRY_RUN" -eq 1 ]; then
  printf 'dry-run: %s → %s\n' "$SRC_DIR" "$TARGET_DIR"
  show_changes "$(rsync "${RSYNC_ARGS[@]}" --dry-run "$SRC_DIR/" "$TARGET_DIR/")"
  exit 0
fi

if [ "$ASSUME_YES" -eq 0 ]; then
  printf 'target: %s\n' "$TARGET_DIR"
  printf 'continue? [y/N] '
  read -r answer
  case "$answer" in
    s|S|y|Y) ;;
    *) printf 'cancelled.\n'; exit 0 ;;
  esac
fi

[ "$BACKUP" -eq 1 ] && backup_target

if [ "$WATCH" -eq 1 ]; then
  printf 'watching %s (Ctrl+C to exit)\n' "$SRC_DIR"
  STAMP="$(mktemp -t ytflow-deploy)"
  while true; do
    printf '[%s] sync\n' "$(date +%H:%M:%S)"
    sync_once || true
    touch "$STAMP"
    while true; do
      sleep 2
      changed="$(find "$SRC_DIR" -type f -newer "$STAMP" \
        ! -path "$SRC_DIR/.git/*" \
        ! -path "$SRC_DIR/cache/*" \
        ! -path "$SRC_DIR/node_modules/*" \
        ! -name 'db.json' \
        ! -name 'db.backup.json' \
        ! -name 'global.json' \
        ! -name '.DS_Store' \
        | head -n 1)"
      [ -n "$changed" ] && break
    done
  done
fi

sync_once || die "rsync failed"

if [ "$RESTART" -eq 1 ]; then
  restart_studio
else
  printf '\ndone. restart Ulanzi Studio (or use --restart) to reload the plugin.\n'
fi
