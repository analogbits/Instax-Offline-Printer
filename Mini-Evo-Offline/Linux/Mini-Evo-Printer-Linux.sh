#!/usr/bin/env bash
# =====================================================================
# Mini Evo & Mini Evo 2 — Standalone Linux Desktop App Launcher
# (Zero-Install, 100% Offline, Native BlueZ Web Bluetooth Enabled)
# =====================================================================
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
APP_PATH="$(cd "$DIR/../www" && pwd)/index.html"
APP_URL="file://$APP_PATH"

BROWSERS=(
    "google-chrome"
    "google-chrome-stable"
    "chromium"
    "chromium-browser"
    "brave-browser"
    "microsoft-edge"
    "microsoft-edge-stable"
)

for b in "${BROWSERS[@]}"; do
    if command -v "$b" >/dev/null 2>&1; then
        echo "Launching Mini Evo Offline Studio via $b (BlueZ Web Bluetooth enabled)..."
        nohup "$b" --enable-features=WebBluetooth,WebBluetoothNewPermissionsBackend --app="$APP_URL" >/dev/null 2>&1 &
        exit 0
    fi
done

if command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$APP_URL"
    exit 0
fi

echo "[ERROR] No Chromium-based browser found (Google Chrome, Chromium, Brave, or Edge)."
echo "Install Chromium (e.g. sudo apt install chromium-browser) or run ./linux-run.sh for the Python Tkinter GUI."
exit 1
