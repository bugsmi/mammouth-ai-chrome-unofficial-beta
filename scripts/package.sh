#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="$ROOT/dist"
mkdir -p "$OUT"
rm -f "$OUT/mammouth-ai-chrome.zip"
cd "$ROOT"
zip -qr "$OUT/mammouth-ai-chrome.zip" extension README.md -x 'extension/**/*.map'
printf 'Archive créée : %s\n' "$OUT/mammouth-ai-chrome.zip"
