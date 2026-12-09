#!/usr/bin/env bash
#
# memory-watch.sh — print RSS of Ulanzi Studio and the YouTube Flow plugin
# every N seconds (default 60). Useful for long-running leak reports.
#
# Usage: ./scripts/memory-watch.sh [seconds]
#
set -euo pipefail

INTERVAL="${1:-60}"

printf 'timestamp\tulanzi_main_mb\tytflow_mb\tqtweb_total_mb\tstudio_total_mb\n'

while true; do
  ts="$(date '+%Y-%m-%d %H:%M:%S')"

  ps -axo rss,args | awk -v ts="$ts" '
    /Ulanzi Studio.app\/Contents\/MacOS\/UlanziDeck/ && !/--type=/ {
      main += $1
    }
    /YouTubeFlow.ulanziPlugin\/plugin\/app.js/ {
      yt += $1
    }
    /QtWebEngineProcess/ {
      qt += $1
    }
    /Ulanzi Studio.app\// {
      total += $1
    }
    END {
      printf "%s\t%.1f\t%.1f\t%.1f\t%.1f\n",
        ts, main / 1024, yt / 1024, qt / 1024, total / 1024
    }
  '

  sleep "$INTERVAL"
done
