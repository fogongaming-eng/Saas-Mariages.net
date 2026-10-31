#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
MODE="${1:-once}"
AREA="${2:-page de connexion}"
INTERVAL="${3:-24}"
echo "Declenchement exploration UX (mode=$MODE, zone=$AREA)..."
npx tsx scripts/trigger-exploration.ts "$MODE" "$AREA" "$INTERVAL"
