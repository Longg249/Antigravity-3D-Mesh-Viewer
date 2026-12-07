#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLUGIN_DIR="$HOME/.gemini/config/plugins/mesh-viewer"

echo "=== Installing Antigravity 3D Mesh Viewer ==="

PLUGIN_ZIP="$(ls -t "$SCRIPT_DIR"/release/mesh-viewer-plugin-*.zip 2>/dev/null | head -n 1 || true)"
if [[ -n "$PLUGIN_ZIP" ]]; then
  echo "[1/2] Installing Antigravity Plugin to $PLUGIN_DIR ..."
  rm -rf "$PLUGIN_DIR"
  mkdir -p "$PLUGIN_DIR"
  unzip -qo "$PLUGIN_ZIP" -d "$PLUGIN_DIR"
  echo "      Plugin installed!"
fi

VSIX="$(ls -t "$SCRIPT_DIR"/release/*.vsix 2>/dev/null | head -n 1 || true)"
if [[ -n "$VSIX" ]] && command -v antigravity-ide >/dev/null 2>&1; then
  echo "[2/2] Installing Antigravity IDE extension ($(basename "$VSIX"))..."
  antigravity-ide --install-extension "$VSIX" --force
  echo "      IDE extension installed! Restart Antigravity IDE to activate."
else
  echo "Note: Install $VSIX manually via Extensions -> Install from VSIX if antigravity-ide CLI is not in PATH."
fi

echo "Done!"
