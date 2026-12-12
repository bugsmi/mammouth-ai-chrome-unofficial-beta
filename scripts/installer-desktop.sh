#!/usr/bin/env bash
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EXTENSION_DIR="$PROJECT_DIR/extension"
if [[ ! -f "$EXTENSION_DIR/manifest.json" ]]; then
  printf 'Manifest introuvable : %s\n' "$EXTENSION_DIR/manifest.json" >&2
  exit 1
fi
if ! command -v google-chrome >/dev/null 2>&1 && ! command -v google-chrome-stable >/dev/null 2>&1; then
  printf 'Google Chrome introuvable. Ouvrez Chrome manuellement puis visitez chrome://extensions.\n'
else
  google-chrome 'chrome://extensions' >/dev/null 2>&1 &
fi
if command -v xclip >/dev/null 2>&1; then
  printf '%s' "$EXTENSION_DIR" | xclip -selection clipboard
elif command -v wl-copy >/dev/null 2>&1; then
  printf '%s' "$EXTENSION_DIR" | wl-copy
fi
if command -v dolphin >/dev/null 2>&1; then
  dolphin "$PROJECT_DIR" >/dev/null 2>&1 &
fi
printf '\nDossier à charger dans Chrome :\n%s\n\nÉtapes : chrome://extensions → Mode développeur → Charger l’extension non empaquetée → choisir ce dossier : extension/.\n' "$EXTENSION_DIR"
printf 'Après chargement, ouvrez les options de l’extension pour saisir votre clé API Mammouth.\n'
