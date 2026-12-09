#!/usr/bin/env bash
# =====================================================================
# Mini Evo & Mini Evo 2 — Local Wi-Fi Bridge for iPhone Safari & Firefox
# =====================================================================
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
echo "========================================================"
echo "  Mini Evo & Mini Evo 2 — Local Wi-Fi Bluetooth Bridge"
echo "========================================================"
echo "Open the displayed http://192.168.x.x:8766 URL in Firefox or iPhone Safari!"
exec python3 "$DIR/instax_evo.py" --serve --port 8766
